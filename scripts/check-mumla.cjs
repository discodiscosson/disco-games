// Isolated auth and RPC fixtures. No outbound traffic or real puzzle data.
const {serve, session, origin, contrast} = require('./check-dark-rounds.cjs');
const assert = require('node:assert/strict');
const pw = require(process.env.DISCO_PLAYWRIGHT_MODULE || 'playwright');
const day = new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Stockholm'}).format(new Date());
const blank = () => ({guesses:[],results:[],done:false,won:false});

async function run(browser,width,height,theme,loss) {
  const ctx = await browser.newContext({viewport:{width,height},reducedMotion:'reduce',isMobile:width<500});
  const user = {...session.user,is_anonymous:loss};
  await ctx.addCookies([{name:'sb-hnsldcynysirhrwahaif-auth-token.0',value:encodeURIComponent(JSON.stringify({...session,user})),domain:'.disco.games',path:'/',secure:true}]);
  await require('./fixture-analytics.cjs')(ctx);
  await ctx.addInitScript(mode=>{
    localStorage.setItem('disco-games-theme',mode);
    Object.defineProperty(navigator,'share',{value:async obj=>window.shared=obj.text});
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>window.copied=text}});
  },theme);
  const plays = [blank(),blank()];
  let calls=0, details=0, early=false, fail=true;
  await ctx.route('**/*',route=>serve(route,(url,args)=>{
    const key=url.pathname.split('/').pop();
    if (key==='user') return user;
    const en=Number(key.startsWith('mumla_eng_'));
    const p=plays[en];
    if(key.endsWith('_puzzle_day')) return {day,available:true,number:en?24:80};
    if(key.endsWith('_my_play')) return p.guesses.length || en ? p : null;
    if(key.endsWith('_my_stats')) return {wins:1,played:2,streak:0,best:1,...(!en && {dist:[0,0,0,0,0,1]})};
    if(key.endsWith('_word_details')) {
      if(!p.done) early=true;
      details++;
      if(fail){fail=false;return null;}
      return en ? {word:'voice',definition:'Sound',word_class:'noun'} : {word:'grupp',forklaring_sv:'En samling',forms:['grupp','gruppen'],word_class:'n-en',gloss_en:'group'};
    }
    if(key.endsWith('_check_guess')){
      calls++;
      if(p.done) return {status:'closed'};
      if(args.p_guess==='zzzzz') return {status:'invalid_word'};
      p.won=args.p_guess===(en?'voice':'grupp');
      const result=p.won?Array(5).fill('hit'):['near','hit','miss','miss','miss'];
      p.guesses.push(args.p_guess);
      p.results.push(result);
      p.done=p.won||p.guesses.length===6;
      return {status:'ok',solved:p.won,done:p.done,result};
    }
  }));
  const page=await ctx.newPage();
  page.setDefaultTimeout(4500);
  page.on('pageerror',err=>{throw err;});
  const wait=selector=>page.locator(selector).first().waitFor();
  async function send(word) {
    for (const ch of word) {
      if (ch==='å') await page.getByText('Å',{exact:true}).and(page.locator('button')).click();
      else await page.keyboard.press(ch);
    }
    await page.keyboard.press('Enter');
    await wait('#flip:enabled');
  }
  await page.goto(origin+'/play/mumla');
  await wait('.active');
  assert.equal(await page.locator('.tile').count(),30);
  assert.equal(await page.locator('#keyboard button').count(),31);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight && document.documentElement.scrollWidth<=innerWidth));
  await send('zzzzz');
  await wait('#feedback.invalid');
  assert.equal(await page.locator('.active').allTextContents().then(a=>a.join('')),'ZZZZZ');
  for(let i=0;i<5;i++) await page.keyboard.press('Backspace');
  await send('grått');
  await wait('.tile[data-score="near"]');
  assert.equal(details,0);
  await page.click('#flip');
  await wait('#flip span:first-child[data-state="1"]');
  await send('voice');
  await wait('#panel-content div button');
  await page.locator('#panel-content div button').first().click();
  await wait('.word-explanation');
  await contrast(page.locator('.word-explanation'));
  assert.match(await page.innerText('#panel-title'),/1\/6/);
  await page.getByText('Play Swe',{exact:true}).click();
  await wait('#flip span:last-child[data-state="2"]');
  await page.reload();
  await wait('.tile[data-score="hit"]');
  for(let i=0;i<4;i++) await send('grått');
  await send(loss?'grått':'grupp');
  await wait('.word-gloss');
  await wait('.distribution');
  assert.equal(await page.locator('header span').filter({hasText:'+1 poäng'}).count(),Number(!loss));
  await page.getByText('Dela',{exact:true}).click();
  await page.getByText('Kopiera',{exact:true}).click();
  const [share,copy]=await page.evaluate(()=>[window.shared,window.copied]);
  assert.equal(share,copy);
  assert.ok(share.startsWith('Mumla SWE #80 '+(loss?'X':'6')+'/6'));
  assert.doesNotMatch(share,/grupp|grått/i);
  assert.equal(share.match(/[🟦🟨⬜]/gu).length,30);
  await page.keyboard.press('Escape');
  await page.keyboard.type('grupp');
  await page.keyboard.press('Enter');
  assert.equal(calls,8);
  assert.equal(early,false);
  await page.click('#word-details');
  await wait('#panel[open] .word-gloss');
  await page.reload();
  await wait('#panel[open] .word-gloss');
  assert.equal(await page.locator('#keyboard').isVisible(),false);
  assert.equal(await page.locator('#panel header span').count(),0);
  assert.equal(calls,8);
  await ctx.close();
  console.log(width,theme,loss?'loss':'win','PASS');
}
(async()=>{
  for(const name of ['chromium','webkit']){
    console.log(name);
    const browser=await pw[name].launch(name==='chromium'&&process.env.DISCO_BROWSER_PATH?{executablePath:process.env.DISCO_BROWSER_PATH}:{});
    try{
      for(const [w,h] of [[320,568],[1280,920]]) for(const mode of ['light','dark']) await run(browser,w,h,mode,mode==='dark');
    }finally{await browser.close();}
  }
})().catch(err=>{console.error(err);process.exitCode=1;});
