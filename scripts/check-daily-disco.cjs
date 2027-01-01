/* Isolated Home fixture. Every endpoint is synthetic and requests are read-only. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const playwright = require(process.env.DISCO_PLAYWRIGHT_MODULE || 'playwright');
const origin = 'https://www.disco.games';
const root = path.resolve(__dirname, '..');
const mime = { '.js':'text/javascript', '.css':'text/css', '.svg':'image/svg+xml', '.png':'image/png' };
const screens = process.env.DISCO_HOME_SCREENSHOTS;
const savedRounds = process.env.DISCO_TEST_ROUNDS && require(path.resolve(process.env.DISCO_TEST_ROUNDS));

async function test(browser, engine, width, theme) {
  const mobile = width < 500;
  const context = await browser.newContext({
    viewport: { width, height: mobile ? 860 : 1000 }, isMobile: mobile, hasTouch: mobile,
    timezoneId: mobile ? 'Europe/Stockholm' : 'Pacific/Honolulu', reducedMotion: 'reduce',
    ...(mobile && engine === 'webkit' ? { userAgent: playwright.devices['iPhone 14'].userAgent } : {})
  });
  await context.addInitScript(theme => {
    localStorage.setItem('disco-games-theme',theme);
    localStorage.setItem('disco-analytics-choice-v1',JSON.stringify({value:'no',expires:Date.now()+3600000}));
  }, theme);
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin || route.request().method() !== 'GET') return route.abort();
    const file = path.join(root, url.pathname === '/' ? 'index.html' : /^\/play\/[a-z-]+$/.test(url.pathname) ? url.pathname+'/index.html' : url.pathname);
    try {
      if (!(await fs.stat(file)).isFile()) return route.fulfill({ status:404 });
      return route.fulfill({ path:file, contentType:mime[path.extname(file)] || 'text/html' });
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      return route.fulfill({ status:404 });
    }
  });
  const page = await context.newPage();
  const exceptions = [];
  page.on("pageerror",error=>exceptions.push(error.message));
  page.setDefaultTimeout(10000);
  await page.goto(origin+'/');
  const panel = page.locator('[data-home-daily-panel]');
  const checkSet = async ids => {
    assert.equal(await panel.locator('.home-daily-square').count(),7);
    assert.deepEqual(await panel.locator('[data-home-daily-game]').evaluateAll(nodes=>nodes.map(n=>n.dataset.homeDailyGame)),ids);
    assert.deepEqual(await panel.locator('[data-home-daily-game]').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('href'))),ids.map(id=>'/play/'+id+'?from=home#daily-normal'));
    assert.ok(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1 && document.documentElement.scrollWidth<=innerWidth));
  };
  const ids = ['tango','zip','minesweeper','queens-star-battle','hashi','skyscrapers','akari'];
  await checkSet(ids);
  assert.equal(await panel.locator('.disco-next a').getAttribute('href'),'/play/tango?from=home#daily-normal');
  const capture = async name => {
    if (!screens || engine!=='chromium' || width===320) return;
    await fs.mkdir(screens,{recursive:true});
    await panel.evaluate(el=>el.scrollIntoView({block:'center'}));
    await page.screenshot({path:path.join(screens,`${width}-${theme}-${name}.png`)});
  };
  await page.evaluate(()=>{
    const round = window.round = {active:true,locked:false,day:'2026-12-31',games:dailyDefaults,next:dailyDefaults,
      normal:[],hard:[],stats:{normals:4,hards:2,perfects:1,current:2,best:3,perfectCurrent:0,perfectBest:1,points:6}};
    const client = {
      rpc(name,args,options) {
        if (name==='disco_daily_customize') {
          round.next=args.p_games;
          if (!round.locked) round.games=round.next;
          return Promise.resolve({data:structuredClone(round)});
        }
        if (!options?.get) throw Error('Unexpected request');
        return {async abortSignal(){
          if(name==='disco_mumla_snapshot') return {data:{games:[],daily_disco:structuredClone(round),
            server_now:new Date().toISOString(),daily:round.finished ? {} : {akari:{started:true},'minesweeper-hard':{done:true,won:false}},weekly:{sudoku:{status:'play'}}}};
          return {data:null};
        }};
      }
    };
    window.login = anon=>{
      Object.assign(shellAuth,{enabled:true,loading:false,user:{id:'test',is_anonymous:anon},privateClient:client,profile:{username:'Disco'}});
      authClient=client;
      render();
    };
    login(true);
  });
  await panel.getByText('7 Normal · 7 Hard left').waitFor();
  assert.equal(await panel.locator('details').count(),0);
  assert.equal(await panel.getByText('Daily Disco stats',{exact:false}).count(),0);
  assert.equal(await panel.getByText('Last 28 rounds',{exact:false}).count(),0);
  await panel.locator('button').click();
  const picker = page.locator('.disco-picker');
  await picker.locator('[value=tango]').uncheck();
  assert.ok(await picker.getByText('Save',{exact:true}).isDisabled());
  await picker.locator('[value=sudoku-daily]').check();
  await picker.getByText('Save',{exact:true}).click();
  await panel.locator('[data-home-daily-game="sudoku-daily"]').waitFor();
  await checkSet([...ids.slice(1),'sudoku-daily']);
  await panel.locator('[data-customize-disco]').click();
  await picker.getByText('Reset to defaults').click();
  await picker.getByText('Save',{exact:true}).click();
  await panel.locator('[data-home-daily-game="tango"]').waitFor();
  await page.evaluate(()=>{
    Object.assign(round,{locked:true,normal:dailyDefaults.slice(0,4),hard:['tango','hashi']});
    login(false);
  });
  await panel.getByText('4/7 Normal').waitFor();
  assert.equal(await panel.locator('details').count(),0);
  await checkSet(ids);
  assert.equal(await panel.locator('[data-state=both]').count(),1);
  assert.equal(await panel.locator('[data-state=hard]').count(),1);
  assert.equal(await panel.locator('[data-mode-state=lost]').count(),1);
  assert.equal(await panel.locator('.disco-next a').getAttribute('href'),'/play/akari?from=home#daily-normal');
  await capture('progress');
  await panel.locator('[data-customize-disco]').click();
  await picker.getByText(/Today is locked/).waitFor();
  await capture('picker');
  await picker.locator('[value=zip]').uncheck();
  await picker.locator('[value=killer-sudoku-daily]').check();
  await picker.getByText('Save',{exact:true}).click();
  await checkSet(ids);
  for (const [kind,label] of [['normal','Normal complete'],['hard','Hard complete'],['perfect','Perfect Daily Disco']]) {
    await page.evaluate(({kind,saved})=>{
      Object.assign(round,{finished:true,normal:kind==='hard'?[]:dailyDefaults,hard:kind==='normal'?[]:dailyDefaults});
      round.stats.points=kind==='perfect'?8:7;
      if (saved) Object.assign(round,saved);
      refreshHome(homeState);
    },{kind,saved:savedRounds?.[kind]});
    await panel.getByText(label,{exact:false}).waitFor();
    if (kind!=='perfect') assert.equal(await panel.locator('.disco-next a').getAttribute('href'),'/play/tango?from=home#daily-'+(kind==='normal'?'hard':'normal'));
    await capture(kind);
  }
  await panel.getByText('Explore all daily games').click();
  await page.locator('[data-library-daily-filter][aria-pressed=true]').waitFor();
  assert.equal(await page.locator('.games-library a[href="/play/mumla"]:visible').count(),1);
  assert.equal(await page.locator('.games-library a[href="/play/sudoku-daily"]:visible').count(),1);
  await page.evaluate(()=>location.hash='rankings/daily-disco');
  await page.getByText('View Daily Disco').waitFor();
  assert.equal(await page.locator('.boards-play').getAttribute('href'),'#home');
  if (width===390 && theme==='light') {
    for (const id of [...ids,'sudoku-daily','killer-sudoku-daily']) {
      for (const level of ['hard','normal']) {
        await page.goto(origin+'/');
        await page.goto(origin+'/play/'+id+'?from=home#daily-'+level);
        await page.locator('#flip[aria-pressed="'+(level==='hard')+'"]').waitFor({state:'attached'});
        assert.equal(new URL(page.url()).hash,'');
        assert.equal(new URL(page.url()).search,'?from=home');
        await page.locator('a.back[href="/"]').waitFor();
        assert.equal(await page.locator('a.back').getAttribute('aria-label'),'Home');
        if (level==='hard') {
          // A real click from Home must override the just-selected Hard mode.
          await page.locator('a.back').click();
          await page.waitForURL(origin+'/');
          const tile=page.locator('[data-home-daily-game="'+id+'"]');
          if (await tile.count()) {
            await tile.click();
            await page.locator('#flip[aria-pressed="false"]').waitFor({state:'attached'});
            assert.equal(new URL(page.url()).pathname,'/play/'+id);
            await page.locator('a.back[href="/"]').click();
            await page.waitForURL(origin+'/');
          }
        }
        await page.goto(origin+'/play/'+id);
        await page.locator('a.back[href="/#games"]').waitFor();
      }
    }
  }
  assert.deepEqual(exceptions,[]);
  await context.close();
  console.log('Daily Disco PASS',width);
}
(async()=>{
  const engine=process.argv[2]||"chromium";
  const browser=await playwright[engine].launch({executablePath:process.env.DISCO_BROWSER_PATH});
  try { for (const width of [320,390,1280]) for (const theme of ['light','dark']) await test(browser,engine,width,theme); }
  finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
