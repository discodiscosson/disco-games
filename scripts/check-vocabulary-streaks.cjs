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
  what: { word:'Translucent', labels:['Words found','in a row','Best run'],
    options:['Lets light through diffusely','Creates its own heat','Absorbs moisture','Changes shape rapidly','Blocks all sound'] },
  va: { word:'Dråplig', labels:['Ord hittade','i rad','Bästa svit'],
    options:['Oväntat komisk','Farligt hal','Yr och trött','Klar och genomskinlig','Tillfälligt stängd'] }
};

async function run(browser, engine, game, width, theme) {
  const guest = width < 500;
  const context = await browser.newContext({ viewport:{width,height:width===320?568:844},isMobile:guest,hasTouch:guest,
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
    return { ...rest, total:50,done:false,word:width===320?'ABCDEFGHIJKLMNOPQ':copy[game].word,part:'a',example:game==='va'?'Svensk testmening.':'English test sentence.',
      options:copy[game].options.map((opt,i)=>width===320&&i===4?opt+' '+opt+' '+opt:opt),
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
      if (url.pathname.endsWith('/vocab_answer_v2')) {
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
        return route.fulfill({json:{status,next:snapshot(),correct_index:0,earned:status==="correct",picked_word:game==='va'?'Testord':'Fixture'}});
      }
      if (url.pathname.endsWith('/disco_mumla_player_card')) return route.fulfill({json:{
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
  const [,streakLabel,bestLabel]=copy[game].labels;
  const expectStats=async (words,current,best)=>{
    await page.getByText(current+' '+streakLabel,{exact:true}).waitFor();
    assert.deepEqual(await items.allTextContents(),[words+' / 50',current+' '+streakLabel,bestLabel+' '+best]);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  };
  await page.goto(origin+'/play/'+game);
  if (guest) await page.locator('#guest').click();
  await expectStats(6,0,0);
  const correct=page.locator('#answers button').first();
  const next=async()=>{await page.locator('#next').click();await page.locator('#skip:enabled').waitFor()};
  const expectResult=async text=>{
    await page.locator('#result[open]').waitFor();
    assert.equal(await page.locator('#outcome').textContent(),text);
    await page.locator("#result").evaluate(el=>Promise.all(el.getAnimations().map(anim=>anim.finished)));
    const rect=await page.locator('#next').boundingBox();
    assert.ok(rect.y+rect.height<=page.viewportSize().height+1);
  };
  const sv=game==='va';
  assert.equal(await page.locator('.game-leaderboard').textContent(),sv?'Topplista':'Leaderboard');
  const screenshot=async tag=>{
    if(process.env.DISCO_VOCAB_SCREENSHOTS)await page.screenshot({path:process.env.DISCO_VOCAB_SCREENSHOTS+'/'+engine+'-'+game+'-'+width+'-'+theme+'-'+tag+'.png',fullPage:true});
  };
  assert.ok(await page.evaluate(()=>[...document.querySelectorAll('.choice')].every(b=>b.offsetHeight>=44)));
  await screenshot('play');
  await page.locator('#hint').click();
  assert.ok(await page.locator('#example').isVisible());
  assert.equal(submissions,0);
  await correct.evaluate(button=>{button.click();button.click();});
  await expectStats(7,1,1);
  await expectResult(sv?'Helt rätt!':'Spot on!');
  assert.equal(submissions,1);
  assert.ok(await page.locator('#earned').isVisible());
  await page.locator('#close').click();
  assert.ok(await correct.isDisabled());
  await correct.evaluate(el=>el.click());
  await page.keyboard.press('2');
  assert.equal(submissions,1);
  await page.locator('#review').click();
  await next();
  await page.keyboard.press('A');
  await expectStats(8,2,2);
  await next();
  await page.reload();
  await expectStats(8,2,2);
  await page.keyboard.press('2');
  await expectStats(8,0,2);
  await expectResult(sv?'Inte riktigt':'Not quite');
  assert.ok(await page.locator('#solution').isVisible());
  assert.ok((await page.locator('#picked').textContent()).includes(copy[game].options[1]));
  assert.equal(await page.locator('[data-result=correct]').count(),1);
  assert.ok((await page.locator('#picked').textContent()).includes(sv?'Testord':'Fixture'));
  await screenshot('wrong');
  await next();
  await correct.click();
  await expectStats(9,1,2);
  await next();
  await page.locator('#open-settings').click();
  await page.locator('#quiz-show-answers').uncheck();
  await page.locator('#close-settings').click();
  await page.reload();
  await expectStats(9,1,2);
  await page.locator('#skip').click();
  await expectStats(9,0,2);
  await expectResult(sv?'Här är svaret':'Here’s the answer');
  assert.equal(await page.locator('[data-result=correct]').count(),0);
  assert.ok(!await page.locator('#solution').isVisible());
  await page.locator('#reveal').click();
  assert.ok(await page.locator('#solution').isVisible());
  await next();
  await page.keyboard.press('E');
  await page.locator('#result[open]').waitFor();
  assert.ok(!await page.locator('#solution').isVisible());
  assert.equal(await page.locator('[data-result=correct]').count(),0);
  await next();
  lostResponse=true;
  await correct.click();
  await page.locator('#retry').click();
  await expectStats(10,1,2);
  assert.equal(submissions,7);

  if (guest) {
    user.is_anonymous=false; // Linking retains the same verified account ID.
    await page.reload();
    await expectStats(10,1,2);
  }
  legacy=true;
  await page.reload();
  await items.first().waitFor();
  assert.deepEqual(await items.allTextContents(),['10 / 50']);
  await page.goto(origin+'/#player/'+opaque);
  await page.getByRole('heading',{name:'Test Player',exact:true}).waitFor();
  assert.deepEqual((await page.locator('.public-player-best').allTextContents()).filter(Boolean).sort().reverse(),['Best run 3','Best run 2']);
  await context.close();
  console.log(engine,game,width,theme,guest?'guest':'registered','PASS');
}

(async()=>{
  const engine=process.argv[2]||'chromium';
  const launch=process.env.DISCO_BROWSER_PATH?{executablePath:process.env.DISCO_BROWSER_PATH}:{};
  const browser=await playwright[engine].launch(launch);
  try{
    for(const game of ['what','va']) for(const width of [320,390,1280])
      for(const theme of ['light','dark']) await run(browser,engine,game,width,theme);
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
