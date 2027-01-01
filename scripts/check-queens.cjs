/* Browser fixture with intercepted auth, Turnstile and Queens endpoints. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const playwright = require(process.env.DISCO_PLAYWRIGHT_MODULE || 'playwright');
const origin = 'https://www.disco.games';
const root = path.resolve(__dirname, '..');
const screens = process.env.DISCO_QUEENS_SCREENSHOTS;
const mime = { '.js':'text/javascript', '.css':'text/css', '.svg':'image/svg+xml' };
// Synthetic example, unrelated to the provisioned schedule.
const slug='queens-star-battle';
const cookie = 'sb-hnsldcynysirhrwahaif-auth-token.0';
const account = (id, guest) => ({
  user:{id,is_anonymous:guest},access_token:id,refresh_token:'fixture-refresh',expires_at:4102444800
});

async function test(browser, engine, width, theme) {
  const mobile = width < 500;
  const context = await browser.newContext({
    viewport:{width,height:mobile ? 650 : 850},isMobile:mobile,hasTouch:mobile,reducedMotion:'reduce',
    ...(mobile && engine==='webkit' ? {userAgent:playwright.devices['iPhone 14'].userAgent} : {})
  });
  const guest = account('guest-fixture',true);
  const registered = account('other-fixture',false);
  let users = new Map([[guest.user.id,guest.user],[registered.user.id,registered.user]]);
  const rows = new Map();
  let nextDay=false, fail=false, points=0;
  const nine = [0,11,22,33,44,46,57,68,79];
  const solution = [0,9,18,27,29,38,47];
  // Hand-drawn UI fixture. Real uniqueness and rule checks run in the private suite.
  const regions = ['0001111','0011111','0022222','3333333','4433333','4445555','6666666'].join('');
  await require('./fixture-analytics.cjs')(context);
  await context.addInitScript(theme=>{
    localStorage.setItem('disco-games-theme',theme);
    window.turnstile={render(widget,options){queueMicrotask(()=>options.callback('fixture-captcha'));return 1;}, remove(){}};
  },theme);
  await context.route('**/*',async route=>{
    const url=new URL(route.request().url());
    const auth=route.request().headers().authorization?.replace('Bearer ','');
    if (url.hostname.endsWith('supabase.co')) {
      if (url.pathname==='/auth/v1/user') return route.fulfill({json:users.get(auth)});
      if (url.pathname==='/auth/v1/signup') {
        assert.equal(route.request().postDataJSON().gotrue_meta_security.captcha_token,'fixture-captcha');
        return route.fulfill({json:guest});
      }

      const rpc=url.pathname.split('/').at(-1);
      const day=nextDay?'2027-01-02':'2027-01-01';
      const hard=rpc.includes('_hard_');
      const key=auth+day+(hard?':hard':'');
      const snapshot=()=>({available:true,number:nextDay?2:1,day,regions:hard?'012345678'.split('').map(v=>v.repeat(9)).join(''):regions,
        reset_at:nextDay?'2027-01-03T23:00Z':'2027-01-02T23:00Z',server_now:day+'T23:00Z',
        board:null,history:[],revision:0,done:false,...rows.get(key)});
      if (rpc===(hard?'disco_queens_hard_state':'disco_queens_state')) return route.fulfill({json:snapshot()});
      assert.equal(rpc,hard?'disco_queens_hard_write':'disco_queens_write');
      assert.ok(users.has(auth));
      if (fail) {fail=false;return route.fulfill({status:503});}
      const b=route.request().postDataJSON();
      if(b.p_day!==day)return route.fulfill({json:{status:'expired'}});
      if(b.p_revision!==snapshot().revision)return route.fulfill({json:{...snapshot(),status:'conflict'}});
      assert.equal(b.p_board.length,hard?81:49);
      const done=b.p_submit && (hard?nine:solution).every(i=>b.p_board[i]==='B');
      if(done)points++;
      rows.set(key,{board:b.p_board,history:b.p_history,revision:b.p_revision+1,done});
      return route.fulfill({json:{status:done?'won':b.p_submit?'invalid':'saved',revision:b.p_revision+1}});
    }
    if (url.origin!==origin) return route.abort();
    const file=path.join(root,url.pathname==='/play/'+slug?'/play/'+slug+'/index.html':url.pathname);
    try { return await route.fulfill({path:file,contentType:mime[path.extname(file)]||'text/html'}); }
    catch (error) { if (error.code!=='ENOENT') throw error; return route.fulfill({status:404}); }
  });
  const page=await context.newPage();
  const exceptions=[];
  page.on('pageerror',error=>exceptions.push(error.message));
  page.setDefaultTimeout(5000);
  const el=id=>page.locator('#'+id);
  const cell=i=>page.locator('#board button').nth(i);
  const press=k=>page.keyboard.press(k);
  const tap=target=>mobile?target.tap():target.click();
  const shot=async label=>{if(screens)await page.screenshot({path:path.join(screens,[engine,width,theme,label].join('-')+'.png'),fullPage:true});};
  const open=async()=>{await page.goto(origin+'/play/'+slug);await cell(0).waitFor();};
  await open();
  assert.equal(await page.locator('#board button').count(),49);
  assert.equal(await el('submit').isDisabled(),true);
  const expectSolved = async solved => {
    assert.equal(await page.locator('#board[data-solved]').count(),Number(solved));
    assert.equal(await el('solved-status').isVisible(),solved);
    for (const id of ['undo','clear','submit']) assert.equal(await el(id).isVisible(),!solved);
    if (solved) {
      assert.equal(await el('board').evaluate(b=>getComputedStyle(b).borderTopColor),theme==='dark'?'rgb(114, 214, 154)':'rgb(35, 131, 77)');
      assert.equal(await page.locator('#board [data-ball]').count(),await page.locator('#board button').count()===81?9:7);
      assert.equal(await cell(0).evaluate(c=>getComputedStyle(c).animationName),'none');
    }
  };
  await expectSolved(false);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth && document.querySelector('#board').getBoundingClientRect().width<=476));
  await tap(cell(0));assert.equal(await cell(0).innerText(),'×');
  await tap(cell(0));await tap(cell(0));assert.equal(await cell(0).innerText(),'');
  await cell(0).focus();await press('ArrowRight');await press('x');
  await el('how').focus();await press('Enter');
  await el('help').waitFor();
  assert.equal(await page.locator('#help .demo [data-ball]').count(),4);
  assert.equal(await page.locator('#help .examples .tiles').count(),4);
  await press('b');await press('Delete');await press('ArrowDown');
  await shot('help');
  await press('Escape');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'how');
  assert.equal(await cell(1).innerText(),'×');
  await tap(el('open-settings'));
  assert.equal(await page.locator('#sudoku-settings[open]').count(),1);
  assert.equal(await page.locator('#sudoku-settings .quiz-settings-content').innerText(),'');
  assert.equal(await page.locator('#sudoku-settings input, #sudoku-settings #help-link').count(),0);
  await tap(el('cancel-settings'));
  assert.equal(await page.locator('#sudoku-settings[open]').count(),0);
  await open();assert.equal(await cell(1).innerText(),'×');
  await tap(el('undo'));assert.equal(await cell(1).innerText(),'');
  await tap(cell(2));await tap(el('clear'));await tap(el('cancel-clear'));
  assert.equal(await cell(2).innerText(),'×');
  await tap(el('clear'));await tap(el('confirm-clear'));
  await tap(cell(4));
  async function switchTo(size){
    await tap(el('flip'));
    await page.waitForFunction(n=>document.querySelectorAll('#board button').length===n,size);
  }
  await switchTo(81);
  assert.equal(await cell(4).innerText(),'');
  await cell(71).focus();await press('ArrowDown');await press('x');
  assert.equal(await cell(80).innerText(),'×');
  await tap(cell(5));await tap(el('undo'));
  await open();
  assert.equal(await cell(80).innerText(),'×');
  assert.equal(await cell(5).innerText(),'');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await shot('hard');
  if(theme==='dark'){
    await tap(el('guest'));
  }else{
    await context.addCookies([{name:cookie,value:encodeURIComponent(JSON.stringify(registered)),domain:'.disco.games',path:'/',secure:true}]);
    await page.evaluate(()=>sessionStorage.setItem('disco-queens-star-battle-google-return',String(Date.now())));
    await open();
  }
  await el('guest').waitFor({state:'hidden'});
  const accountKey=(theme==='dark'?guest:registered).user.id+'2027-01-01';
  async function until(fn){for(let i=0;i<100&&!fn();i++)await page.waitForTimeout(50);assert.ok(fn());}
  await until(()=>rows.has(accountKey+':hard'));
  await switchTo(49);
  assert.equal(await cell(4).innerText(),'×');
  await until(()=>rows.has(accountKey));
  await open();assert.equal(await cell(4).innerText(),'×');
  await cell(4).focus();await press('Delete');
  const fill=async indices=>{for(const i of indices){await cell(i).focus();await press('b');}};
  await fill([0,1,2,3,4,5,6]);
  await tap(el('submit'));await page.getByText('Not quite. Keep going.').waitFor();
  await tap(el('clear'));await tap(el('confirm-clear'));
  fail=true;
  await el('retry').waitFor();
  await tap(el('retry'));
  await until(()=>rows.get(accountKey).board==='.'.repeat(49));
  rows.get(accountKey).revision++;
  await tap(cell(8));await el('keep-board').waitFor();await tap(el('keep-board'));
  await until(()=>rows.get(accountKey).board[8]==='X');
  await fill(solution);await page.locator('#submit:enabled').waitFor();await shot('play');
  await tap(el('submit'));await page.getByText('Solved! +1 point',{exact:true}).waitFor();await expectSolved(true);
  assert.ok(await cell(0).isDisabled());assert.equal(await el('clear').isDisabled(),true);
  await open();await page.getByText('New puzzle tomorrow').waitFor();await expectSolved(true);
  assert.equal(points,1);
  await switchTo(81);
  await expectSolved(false);
  assert.equal(await cell(80).innerText(),'×');
  await fill(nine);await page.locator('#submit:enabled').waitFor();
  await tap(el('submit'));await page.getByText('Solved! +1 point',{exact:true}).waitFor();await expectSolved(true);
  assert.equal(points,2);
  await switchTo(49);assert.ok(await cell(0).isDisabled());await expectSolved(true);
  nextDay=true;await open();assert.equal(await el('week').innerText(),"Today's puzzle #2");await expectSolved(false);
  assert.equal(await page.locator('#board [data-ball]').count(),0);
  // The same guest UID survives linking. An unsigned draft cannot replace saved account data.
  if(theme==='dark')users.set(guest.user.id,{id:guest.user.id,is_anonymous:false});
  const tomorrow=accountKey.replace('01-01','01-02');
  rows.set(tomorrow,{revision:2,board:'X'+'.'.repeat(48),history:[]});
  await page.evaluate(regions=>{
    localStorage.setItem('disco-queens-star-battle:unsigned:2027-01-02:'+regions,
      JSON.stringify({board:'B'+'.'.repeat(48),history:[],revision:0,dirty:true}));
    sessionStorage.setItem('disco-queens-star-battle-google-return',String(Date.now()));
  },regions);
  await open();assert.equal(await cell(0).innerText(),'×');
  rows.delete(tomorrow);
  await page.evaluate(regions=>{
    const key='disco-queens-star-battle:unsigned:2027-01-02:';
    localStorage.setItem(key+'different',localStorage.getItem(key+regions));
    localStorage.removeItem(key+regions);
    sessionStorage.setItem('disco-queens-star-battle-google-return',String(Date.now()));
  },regions);
  await open();assert.equal(await el('count').innerText(),'0 / 7 balls');
  assert.deepEqual(exceptions,[]);
  console.log(engine,width,theme,'PASS');
  await context.close();
}
(async ()=>{
  const engine=process.argv[2]||'chromium';
  if (screens) await fs.mkdir(screens,{recursive:true});
  const browser=await playwright[engine].launch(engine==='chromium' && process.env.DISCO_BROWSER_PATH?{executablePath:process.env.DISCO_BROWSER_PATH}:{});
  try { for (const width of [320,390,1280]) for (const theme of ['light','dark']) await test(browser,engine,width,theme); }
  finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
