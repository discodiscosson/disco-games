/* Browser fixture with intercepted auth, Turnstile and Sudoku endpoints. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const playwright = require(process.env.DISCO_PLAYWRIGHT_MODULE || 'playwright');
const origin = 'https://www.disco.games';
const root = path.resolve(__dirname, '..');
const screens = process.env.DISCO_SUDOKU_SCREENSHOTS;
const mime = { '.js':'text/javascript', '.css':'text/css', '.svg':'image/svg+xml' };
// Synthetic example, unrelated to the provisioned schedule.
const killer=process.argv.includes('--killer');
const examples=killer?require('./killer-examples.json'):null;
const slug=killer?'killer-sudoku':'sudoku';
const rpcName=killer?'disco_killer':'disco_sudoku';
const givens = killer?'0'.repeat(81): '530070000600195000098000060800060003400803001700020006060000280000419005000080079';
const answer = killer?examples[0].solution: '534678912672195348198342567859761423426853791713924856961537284287419635345286179';
const hardGivens = killer?givens: '800000000003600000070090200050007000000045700000100030001000068008500010090000400';
const hardAnswer = killer?examples[1].solution: '812753649943682175675491283154237896369845721287169534521974368438526917796318452';
const hardDraft = hardGivens.slice(0,2)+'6'+hardGivens.slice(3);
const week = '2026-12-21';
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
  let requests = 0;
  let points = 0;
  let nextWeek = false;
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
      const hard=rpc.startsWith(rpcName+'_hard_');
      const key=(hard?auth+':hard':auth)+(nextWeek?':next':'');
      const row=rows.get(key);
      requests++;
      if (rpc===rpcName+'_state'||rpc===rpcName+'_hard_state') {
        assert.equal(route.request().method(),'GET');
        return route.fulfill({json:{week:nextWeek?'2026-12-28':week,...(killer?{cages:examples[Number(hard)].cages}:{givens:hard?hardGivens:givens}),board:row?.board ?? null,notes:row?.notes ?? null,revision:row?.revision ?? 0,
          status:row?.solved ? 'solved' : row ? 'continue' : 'play',reset_at:nextWeek?'2027-01-04T00:00:00Z':'2026-12-28T00:00:00Z',server_now:nextWeek?'2026-12-28T00:00:00Z':'2026-12-22T00:00:00Z'}});
      }
      assert.equal(rpc,hard?rpcName+'_hard_write':rpcName+'_write');
      const body=route.request().postDataJSON();
      assert.equal(body.p_week,week);
      if (row?.solved) return route.fulfill({json:{status:'solved',revision:row.revision}});
      if ((row?.revision ?? 0)!==body.p_revision) return route.fulfill({json:{status:'conflict',...row}});
      const solved=body.p_submit && body.p_board===(hard?hardAnswer:answer);
      const updated={board:body.p_board,notes:body.p_notes,revision:body.p_revision+1,solved};
      rows.set(key,updated);
      if (hard && !body.p_submit) await new Promise(resolve=>setTimeout(resolve,300));
      if (solved) points++;
      return route.fulfill({json:{status:solved?'solved':body.p_submit?'incorrect':'saved',revision:updated.revision}});
    }
    if (url.origin!==origin) return route.abort();
    const file=path.join(root,url.pathname==='/play/'+slug?'/play/'+slug+'/index.html':url.pathname);
    try { return await route.fulfill({path:file,contentType:mime[path.extname(file)]||'text/html'}); }
    catch (error) { if (error.code!=='ENOENT') throw error; return route.fulfill({status:404}); }
  });
  const page=await context.newPage();
  const exceptions=[];
  page.on('pageerror',error=>exceptions.push(error.message));
  const board=page.getByRole('grid',{name:killer?'Killer Sudoku board':'Sudoku board'});
  const cell=i=>board.locator('button').nth(i);
  const digit=n=>page.locator('#digits').getByRole('button',{name:String(n),exact:true});
  const submit=page.getByRole('button',{name:'Submit'});
  await page.goto(origin+'/play/'+slug);
  await board.waitFor();
  assert.equal(await board.getByRole('row').count(),9);
  assert.equal(await board.getByRole('gridcell').count(),81);
  assert.equal(await submit.isDisabled(),true);
  if(killer){
    assert.equal(await board.locator('[data-sum]').count(),examples[0].cages.length);
    assert.equal(await board.locator('[data-given]').count(),0);
    assert.equal(await board.locator('[data-edges]').count(),81);
    assert.equal(await board.locator('[data-edges]').allTextContents().then(x=>x.join('')),'');
  }
  const back=page.getByRole('link',{name:'Games',exact:true});
  const leaderboard=page.getByRole('link',{name:'Leaderboard',exact:true});
  const settings=page.getByRole('button',{name:'Settings',exact:true});
  assert.equal(await back.getAttribute('href'),'/#games');
  assert.equal(await back.innerText(),'');
  assert.equal(await leaderboard.getAttribute('href'),'/#rankings/'+slug);
  const boxes=await Promise.all([back,page.locator('#flip'),leaderboard,settings].map(el=>el.boundingBox()));
  assert.ok(boxes.every(box=>box && Math.abs(box.y-boxes[0].y)<1 && box.x>=0 && box.x+box.width<=width+1));
  assert.ok(Math.abs(boxes[0].width-boxes[0].height)<1 && Math.abs(boxes[3].width-boxes[3].height)<1);
  const modal=page.getByRole('dialog',{name:'Settings'});
  await settings.click();
  await modal.waitFor();
  const darkMode=modal.getByRole('switch',{name:/Dark mode/});
  assert.equal(await darkMode.isChecked(),theme==='dark');
  await darkMode.setChecked(theme!=='dark');
  await modal.getByRole('button',{name:'Cancel'}).click();
  assert.equal(await page.locator('html').getAttribute('data-theme'),theme);
  await settings.click();
  await darkMode.setChecked(theme!=='dark');
  await modal.getByRole('button',{name:'Apply'}).click();
  assert.equal(await page.locator('html').getAttribute('data-theme'),theme==='dark'?'light':'dark');
  await settings.click();
  await darkMode.setChecked(theme==='dark');
  await modal.getByRole('button',{name:'Apply'}).click();
  assert.equal(await page.locator('html').getAttribute('data-theme'),theme);
  await cell(0).click();
  assert.equal(await digit(1).isDisabled(),!killer);
  if (killer && width===320) {
    const notesButton=page.getByRole('button',{name:'Notes',exact:true});
    await notesButton.click();
    for(let i=1;i<=9;i++) await digit(i).click();
    assert.equal(await cell(0).locator('.sudoku-mini').textContent(),'123456789');
    if(screens && engine==='chromium') await page.screenshot({path:path.join(screens,'notes-320-'+theme+'.png')});
    for(let i=1;i<=9;i++) await page.getByRole('button',{name:'Undo',exact:true}).click();
    await notesButton.click();
  }
  await cell(2).click();
  await page.getByRole('button',{name:'Notes',exact:true}).click();
  await digit(2).click();
  await digit(4).click();
  assert.match(await cell(2).getAttribute('aria-label'),/Notes 2, 4/);
  assert.equal(await submit.isDisabled(),true);
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  assert.match(await cell(2).getAttribute('aria-label'),/Notes 2$/);
  await page.getByRole('button',{name:'Notes',exact:true}).click();
  await cell(3).click();
  await page.keyboard.press('5');
  assert.match(await cell(3).getAttribute('aria-label'),/: 5$/);
  assert.equal(await page.locator('#feedback').innerText(),'');
  await page.reload();
  await cell(3).getAttribute('aria-label');
  assert.match(await cell(3).getAttribute('aria-label'),/: 5$/);
  assert.match(await cell(2).getAttribute('aria-label'),/Notes 2$/);
  await cell(3).click();
  await page.keyboard.press('ArrowRight');
  assert.equal(await cell(4).getAttribute('aria-current'),'true');
  await cell(3).click();
  await page.getByRole('button',{name:'Erase',exact:true}).click();
  assert.match(await cell(3).getAttribute('aria-label'),/Empty/);
  assert.equal(requests,2);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.ok(await submit.evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight));
  if (screens && engine==='chromium' && (width===390 || width===1280)) {
    await page.screenshot({path:path.join(screens,`sudoku-${width}-${theme}.png`)});
  }

  const toggle=async hard=>{
    await page.locator('#flip').click();
    await page.locator('#flip[aria-pressed="'+hard+'"]:enabled').waitFor();
    await board.waitFor();
  };
  await toggle(true);
  if(killer){
    assert.equal(await board.locator('[data-sum]').count(),examples[1].cages.length);
    assert.equal(await page.locator('h1').innerText(),'Killer Sudoku Hard');
  }
  await settings.click();
  await modal.waitFor();
  await page.keyboard.press('Escape');
  await modal.waitFor({state:'hidden'});
  assert.equal(await page.locator('#flip').getAttribute('aria-pressed'),'true');
  assert.match(await cell(2).getAttribute('aria-label'), /Empty/);
  await cell(2).click();
  await page.keyboard.press('8');
  await page.reload();
  await board.waitFor();
  assert.equal(await page.locator('#flip').getAttribute('aria-pressed'),'true');
  assert.match(await cell(2).getAttribute('aria-label'), /: 8$/);
  await page.locator('#undo').click();
  assert.match(await cell(2).getAttribute('aria-label'), /Empty/);
  await page.keyboard.press('6');
  if (screens && engine==='chromium' && (width===390 || width===1280)) {
    await page.screenshot({path:path.join(screens,`hard-${width}-${theme}.png`)});
  }
  await toggle(false);
  assert.match(await cell(2).getAttribute('aria-label'), /Notes 2$/);
  const setAccount=async session=>{
    await context.clearCookies({name:cookie});
    await context.addCookies([{name:cookie,value:encodeURIComponent(JSON.stringify(session)),domain:'.disco.games',path:'/',secure:true}]);
  };
  // The actual OAuth callback is exercised by the shell suite.
  // Simulate a successful Google return and verify draft handling at the game.
  const googleReturn = async () => {
    await page.evaluate(slug => sessionStorage.setItem('disco-'+slug+'-google-return', String(Date.now())),slug);
    await setAccount(registered);
    await page.reload();
    await board.waitFor();
  };
  assert.equal(await page.locator('#profile').getAttribute('href'), '/?'+slug+'-sign-in=1#profile');
  await googleReturn();
  assert.match(await cell(2).getAttribute('aria-label'), /Notes 2$/);
  for (let i=0;i<60 && !rows.get(registered.user.id);i++) await new Promise(resolve=>setTimeout(resolve,25));
  assert.equal(rows.get(registered.user.id).notes[2], 2);
  assert.equal(await page.evaluate(slug=>sessionStorage.getItem('disco-'+slug+'-google-return'),slug), null);
  await toggle(true);
  assert.match(await cell(2).getAttribute('aria-label'), /: 6$/);
  for (let i=0;i<60 && !rows.get(registered.user.id+':hard');i++) await new Promise(resolve=>setTimeout(resolve,25));
  assert.equal(rows.get(registered.user.id+':hard').board,hardDraft);
  await cell(2).click();
  await page.keyboard.press('9');
  await toggle(false);
  assert.equal(rows.get(registered.user.id+':hard').board[2],'9');
  const existing = {board:givens.slice(0,2)+'7'+givens.slice(3),notes:Array(81).fill(0),revision:8,solved:false};
  rows.set(registered.user.id,existing);
  await googleReturn();
  await page.getByText('Your saved account board is shown.',{exact:false}).waitFor();
  assert.match(await cell(2).getAttribute('aria-label'), /: 7$/);
  assert.strictEqual(rows.get(registered.user.id),existing);
  assert.equal(await page.evaluate(slug=>JSON.parse(localStorage.getItem('disco-'+slug+'-v1:local:2026-12-21')).notes[2],slug),2);

  await context.clearCookies({name:cookie});
  await page.reload();
  await board.waitFor();
  // Exercise the opposite direction with Hard active at guest verification.
  await toggle(true);
  await page.getByRole('button',{name:'Play as guest',exact:true}).click();
  await page.getByRole('button',{name:'Play as guest',exact:true}).waitFor({state:'hidden'});
  await board.waitFor();
  await page.waitForFunction(slug=>localStorage.getItem('disco-'+slug+'-hard-v1:guest-fixture:2026-12-21')!==null,slug);
  await toggle(false);
  assert.equal(rows.get(guest.user.id+':hard').board,hardDraft);
  assert.match(await cell(2).getAttribute('aria-label'), /Notes 2$/);
  await page.waitForFunction(slug=>localStorage.getItem('disco-'+slug+'-v1:guest-fixture:2026-12-21')!==null,slug);
  for (let i=0;i<60 && !rows.get(guest.user.id);i++) await new Promise(resolve=>setTimeout(resolve,25));
  assert.equal(rows.get(guest.user.id).notes[2],2);
  const fill=async (values,grid=givens)=>page.evaluate(({givens,values})=>{
    const cells=[...document.querySelectorAll('.sudoku-cell')];
    const digits=[...document.querySelectorAll('#digits button')];
    for (let i=0;i<81;i++) if (givens[i]==='0') {
      cells[i].click();
      digits[Number(values[i])-1].click();
    }
  },{givens:grid,values});
  const wrong=killer?hardAnswer:answer.slice(0,2)+'5'+answer.slice(3);
  await fill(wrong);
  await submit.click();
  await page.getByText('Keep going',{exact:true}).waitFor();
  assert.deepEqual(rows.get(guest.user.id).board,wrong);
  assert.equal(points,0);
  await fill(answer);
  await submit.click();
  await page.getByText('Solved!',{exact:true}).waitFor();
  assert.equal(await board.getAttribute('data-solved'),'');
  assert.match(await page.locator('#feedback').innerText(),new RegExp("New "+(killer?"Killer ":"")+"Sudoku on Monday"));
  assert.equal(await submit.isDisabled(),true);
  assert.equal(points,1);
  await page.reload();
  await page.getByText('Solved!',{exact:true}).waitFor();
  assert.equal(points,1);
  if (screens && engine==='chromium' && width===390 && theme==='dark') {
    await page.screenshot({path:path.join(screens,'sudoku-solved-390-dark.png')});
  }

  await toggle(true);
  assert.match(await cell(2).getAttribute('aria-label'), /: 6$/);
  await fill(killer?answer:hardAnswer.slice(0,2)+'5'+hardAnswer.slice(3),hardGivens);
  await submit.click();
  await page.getByText('Keep going',{exact:true}).waitFor();
  assert.equal(points,1);
  await fill(hardAnswer,hardGivens);
  await submit.click();
  await page.getByText('Solved!',{exact:true}).waitFor();
  assert.equal(await board.getAttribute('data-solved'),'');
  assert.equal(points,2);
  if (screens && engine==='chromium' && width===390 && theme==='dark') {
    await page.screenshot({path:path.join(screens,'hard-solved-390-dark.png')});
  }
  await toggle(false);
  await page.getByText('Solved!',{exact:true}).waitFor();
  await setAccount(registered);
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await cell(2).getByText('7',{exact:true}).waitFor();
  assert.match(await cell(2).getAttribute('aria-label'),/: 7$/);
  assert.equal(await board.getAttribute('data-solved'),null);
  const saved=rows.get(registered.user.id);
  rows.set(registered.user.id,{...saved,board:saved.board.slice(0,2)+'8'+saved.board.slice(3),revision:saved.revision+1});
  await cell(2).click();
  await digit(9).click();
  await page.locator('#use-saved').click();
  await cell(2).getByText('8',{exact:true}).waitFor();
  users.set(guest.user.id,{...guest.user,is_anonymous:false});
  await setAccount({...guest,user:users.get(guest.user.id)});
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await page.getByText('Solved!',{exact:true}).waitFor();
  assert.equal(points,2);
  await toggle(true);
  nextWeek=true;
  await page.evaluate(()=>{
    const now=Date.now();
    Date.now=()=>now+7*86400000;
    window.dispatchEvent(new Event('focus'));
  });
  await page.getByText('Week of Dec 28',{exact:true}).waitFor();
  assert.equal(await board.getAttribute('data-solved'),null);
  await toggle(false);
  assert.match(await cell(2).getAttribute('aria-label'), /Empty/);
  assert.equal(points,2);
  assert.deepEqual(exceptions,[]);
  await context.close();
  console.log(engine,width,theme,'PASS');
}

(async ()=>{
  const engine=process.argv[2]||'chromium';
  if (screens) await fs.mkdir(screens,{recursive:true});
  const browser=await playwright[engine].launch(process.env.DISCO_BROWSER_PATH?{executablePath:process.env.DISCO_BROWSER_PATH}:{});
  try { for (const width of [320,390,1280]) for (const theme of ['light','dark']) await test(browser,engine,width,theme); }
  finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
