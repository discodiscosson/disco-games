/* Browser fixture. All requests are intercepted. No real accounts or question banks. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const playwright = require(process.env.DISCO_PLAYWRIGHT_MODULE || 'playwright');
const origin = 'https://www.disco.games';
const root = path.resolve(__dirname, '..');
const mime = { '.js':'text/javascript', '.css':'text/css', '.svg':'image/svg+xml', '.png':'image/png', '.ico':'image/x-icon' };
const opaque = '1'.repeat(32);
const uid = '00000000-0000-4000-8000-000000000001';
const copy = {
  what: { word:'Translucent', labels:['Words found','Streak','Best run'],
    options:['Lets light through diffusely','Creates its own heat','Absorbs moisture','Changes shape rapidly','Blocks all sound'] },
  va: { word:'Dråplig', labels:['Ord hittade','Svit','Bästa svit'],
    options:['Oväntat komisk','Farligt hal','Yr och trött','Klar och genomskinlig','Tillfälligt stängd'] }
};

async function run(browser, engine, game, width, theme) {
  const guest = width < 500;
  const context = await browser.newContext({ viewport:{width,height:844},isMobile:guest,hasTouch:guest,
    ...(guest&&engine==='webkit'?{userAgent:playwright.devices['iPhone 14'].userAgent}:{}) });
  const user = { id:uid,is_anonymous:guest };
  const session = { user, access_token:'fixture', refresh_token:'fixture', expires_at:4102444800 };
  const state = { completed:6,current_streak:0,best_streak:0,round_id:'round-1' };
  let round = 1;
  let submissions = 0;
  let lostResponse = false;
  let legacy = false;
  const snapshot = () => {
    const { current_streak, best_streak, ...rest } = state;
    return { ...rest, total:50,done:false,word:copy[game].word,options:copy[game].options,
      ...(legacy?{}:{current_streak,best_streak}) };
  };
  await context.addInitScript(theme=>localStorage.setItem('disco-games-theme',theme),theme);
  if (!guest) await context.addCookies([{
    name:'sb-hnsldcynysirhrwahaif-auth-token.0',value:encodeURIComponent(JSON.stringify(session)),domain:'.disco.games',path:'/',secure:true
  }]);
  await context.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if (url.hostname.endsWith('.supabase.co')) {
      if (url.pathname==='/auth/v1/user') return route.fulfill({json:user});
      if (url.pathname==='/auth/v1/signup') return route.fulfill({json:session});
      if (url.pathname.endsWith('/vocab_start')) return route.fulfill({json:snapshot()});
      if (url.pathname.endsWith('/vocab_advance')) {
        const {p_game,p_round_id,p_choice}=route.request().postDataJSON();
        assert.equal(p_game,game);
        submissions++;
        if (p_round_id!==state.round_id) return route.fulfill({json:{status:'stale',next:snapshot()}});
        const status=p_choice===0?'correct':p_choice===null?'skip':'wrong';
        state.round_id='round-'+ ++round;
        state.current_streak=status==='correct'?state.current_streak+1:0;
        state.best_streak=Math.max(state.current_streak,state.best_streak);
        if (status==='correct') state.completed++;
        if (lostResponse) { lostResponse=false; return route.abort('failed'); }
        return route.fulfill({json:{status,next:snapshot()}});
      }
      if (url.pathname.endsWith('/disco_public_player_card')) return route.fulfill({json:{
        profile_id:opaque,username:'Test Player',games:[
          {game_id:'what',completed:7,best_streak:2},{game_id:'va',completed:9,best_streak:3}]
      }});
      return route.fulfill({status:501});
    }
    if (url.origin!==origin) return route.abort();
    if (url.pathname==='/play/flag-quiz/turnstile.js') return route.fulfill({
      contentType:'text/javascript',body:'export const guestChallenge = async () => "synthetic-token";'
    });
    const relative=url.pathname==='/'?'/index.html':url.pathname==='/play/'+game?'/play/'+game+'/index.html':url.pathname;
    const file=path.join(root,relative);
    try {
      if (!(await fs.stat(file)).isFile()) return route.fulfill({status:404});
      return route.fulfill({path:file,contentType:mime[path.extname(file)]||'text/html'});
    } catch (error) {
      if (error.code!=='ENOENT') throw error;
      return route.fulfill({status:404});
    }
  });
  const page=await context.newPage();
  page.setDefaultTimeout(5000);
  const items=page.locator('#metrics span');
  const [wordsLabel,streakLabel,bestLabel]=copy[game].labels;
  const expectStats=async (words,current,best)=>{
    await page.getByText(streakLabel+' '+current,{exact:true}).waitFor();
    assert.deepEqual(await items.allTextContents(),[wordsLabel+' '+words+' / 50',streakLabel+' '+current,bestLabel+' '+best]);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  };
  await page.goto(origin+'/play/'+game);
  if (guest) await page.locator('#guest').click();
  await expectStats(6,0,0);
  const correct=page.locator('#answers button').first();
  await correct.evaluate(button=>{button.click();button.click();});
  await expectStats(7,1,1);
  assert.equal(submissions,1);
  await correct.click();
  await expectStats(8,2,2);
  if (engine==='chromium' && process.env.DISCO_VOCAB_SCREENSHOTS &&
      ((game==='what')===(theme===(guest?'light':'dark')))) {
    await page.screenshot({path:process.env.DISCO_VOCAB_SCREENSHOTS+'/'+game+'-'+width+'-'+theme+'.png',fullPage:true});
  }
  await page.reload();
  await expectStats(8,2,2);
  await page.locator('#answers button').nth(1).click();
  await expectStats(8,0,2);
  await correct.click();
  await expectStats(9,1,2);
  await page.locator('#skip').click();
  await expectStats(9,0,2);
  lostResponse=true;
  await correct.click();
  await page.locator('#retry').click();
  await expectStats(10,1,2);
  assert.equal(submissions,6);

  if (guest) {
    user.is_anonymous=false; // Linking retains the same verified account ID.
    await page.reload();
    await expectStats(10,1,2);
  }
  legacy=true;
  await page.reload();
  await items.first().waitFor();
  assert.deepEqual(await items.allTextContents(),[wordsLabel+' 10 / 50']);
  await page.goto(origin+'/#player/'+opaque);
  await page.getByRole('heading',{name:'Test Player',exact:true}).waitFor();
  assert.deepEqual(await page.locator('.public-player-best').allTextContents(),['Best run 3','Best run 2']);
  await context.close();
  console.log(engine,game,width,theme,guest?'guest':'registered','PASS');
}

(async()=>{
  const engine=process.argv[2]||'chromium';
  const launch=process.env.DISCO_BROWSER_PATH?{executablePath:process.env.DISCO_BROWSER_PATH}:{};
  const browser=await playwright[engine].launch(launch);
  try{
    for(const game of ['what','va']) for(const width of [390,1280])
      for(const theme of ['light','dark']) await run(browser,engine,game,width,theme);
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
