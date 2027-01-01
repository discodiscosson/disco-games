/* Local catalogue and read-only account snapshot tests. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const playwright = require(process.env.DISCO_PLAYWRIGHT_MODULE || 'playwright');
const origin = 'https://www.disco.games';
const root = path.resolve(__dirname, '..');
const mime = { '.js':'text/javascript', '.css':'text/css', '.svg':'image/svg+xml', '.png':'image/png' };
const screens = process.env.DISCO_LIBRARY_SCREENSHOTS;

async function test(browser, engine, width, theme) {
  const mobile = width < 500;
  const context = await browser.newContext({
    serviceWorkers: 'block',
    viewport:{width,height:mobile ? 840 : 960},isMobile:mobile,hasTouch:mobile,reducedMotion:'reduce',
    ...(mobile && engine==='webkit' ? {userAgent:playwright.devices['iPhone 14'].userAgent} : {})
  });
  await context.addInitScript(theme=>localStorage.setItem('disco-games-theme',theme),theme);
  await context.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if (url.origin!==origin) return route.abort();
    assert.equal(route.request().method(),'GET');
    const file=path.join(root,url.pathname==='/'?'/index.html':url.pathname);
    try {
      if (!(await fs.stat(file)).isFile()) return route.fulfill({status:404});
      return route.fulfill({path:file,contentType:mime[path.extname(file)]||'text/html'});
    } catch (error) {
      if (error.code!=='ENOENT') throw error;
      return route.fulfill({status:404});
    }
  });
  await require('./fixture-analytics.cjs')(context);
  const page=await context.newPage();

  const exceptions=[];
  page.on('pageerror',error=>exceptions.push(error.message));
  await page.goto(origin+'/#games');
  await page.evaluate(()=>{
    const f=window.libraryFixture={
      mode:'signed-out', pending:true, callbacks:[], calls:[], fail:false, separate:true,
      sw:{available:true,attempts:2,done:false,won:false,next_available:true},
      en:{available:true,attempts:4,done:true,won:true,next_available:true},
      select(mode) {
        this.mode=mode;
        const user=mode==='signed-out' ? null : {id:mode,is_anonymous:mode==='guest'};
        updateShellAuth({loading:false,user,privateClient:user?client:null,profile:user?{username:'Fixture Player',country_code:'SE'}:null});
      },
      release() {
        this.pending=false;
        this.callbacks.splice(0).forEach(resolve=>resolve());
      }
    };
    const client={
      rpc(name,args,options) {
        assertReadOnly(options);
        f.calls.push({name,account:f.mode});
        const mode=f.mode;
        const now=Date.now();
        const completed={game:'us-states',score:50,tried:true,history_complete:true};
        const progress=[
          ...Object.entries({nba:15,nfl:6,nhl:20,mlb:20}).map(([l,score])=>({game:l+'-team-colors',score,tried:true,history_complete:true})),
          {game:'football-play-offs',score:5,total:145,tried:true,history_complete:true},
          {game:'football-stadiums',score:0,tried:true,history_complete:true},
          {game:'basketball-play-offs',score:0,tried:false,history_complete:true},
          {game:'hockey-play-offs',score:0,tried:false,history_complete:false},
          {game:'countries',score:71,tried:true,history_complete:true},
          {game:'what',score:90,total:500,tried:true,history_complete:true},
          {game:'va',score:3,total:417,tried:true,history_complete:true},
          {game:'flag',score:45,total:320,tried:true,history_complete:true}, completed
        ];
        return {async abortSignal(){
          if (f.pending) await new Promise(resolve=>f.callbacks.push(resolve));
          if (f.fail) return {error:'offline'};
          if (name==='disco_leaderboard_page' && ['mumla','mumla-eng'].includes(args.p_game)) {
            if (args.p_period!=='all') throw new Error('Expected all-time word count');
            return {data:{status:'ok',me:mode==='returning'?{score:args.p_game==='mumla'?12:8}:null}};
          }
          if (name==='gw_my_progress') return {data:{total:180,completed:28}};
          if (name==='disco_profile_activity') return {data:{games_tried:mode==='returning' ? 12 : null}};
          if (name!=='disco_mumla_snapshot') throw new Error('Unexpected game or account request');
          const noAttempts={available:true,attempts:0,done:false,won:false,next_available:true};
          return {data:{server_now:new Date(now).toISOString(),
            daily:{
                'queens-star-battle':{available:true,done:false,started:true,next_available:true,reset_at:new Date(Date.now()+7200000).toISOString()},
                'queens-star-battle-hard':{available:true,done:false,started:false,next_available:true,reset_at:new Date(Date.now()+7200000).toISOString()},
                tango:{available:true,done:false,started:false,next_available:true,reset_at:new Date(Date.now()+7200000).toISOString()},
                'tango-hard':{available:true,done:false,started:false,next_available:true,reset_at:new Date(Date.now()+7200000).toISOString()},
              mumla:{...(mode==='guest'||mode==='returning'?f.sw:noAttempts),reset_at:new Date(now+7200000).toISOString()},
              'mumla-eng':{...(mode==='guest'||mode==='returning'?f.en:noAttempts),reset_at:new Date(now+(f.separate?10800000:7200000)).toISOString()}
            },
            games:mode==='signed-out'?[]:[...(mode==='returning'?progress:mode==='guest'?[{game:'flag',score:3,total:320,tried:true}]:[]),{game:'mumla',score:mode==='returning'?12:0,tried:mode==='returning',counted_attempt:mode==='returning'},{game:'mumla-eng',score:mode==='returning'?8:0,tried:mode==='returning',counted_attempt:mode==='returning'}]
          }};
        }};
      }
    };
    function assertReadOnly(options) {
      if (options?.get!==true) throw new Error('The games library must use a read-only request');
    }
    authClient=client;
    shellAuth.enabled=true;
    f.select('signed-out');
    updateLibraryAccount();
  });

  const library=page.locator('.games-library');
  const results=library.locator('[data-library-results]');
  const search=library.getByRole('searchbox',{name:'Search games'});
  const sort=library.getByRole('combobox',{name:'Sort games'});
  const dailyBox=library.locator('[aria-labelledby=library-daily-title]');
  const weeklyBox=library.locator('.library-weekly-box');
  const sw=dailyBox.locator('a[href="/play/mumla"]');
  const card=id=>results.locator(`[data-library-game="${id}"]`);
  // Keep the synthetic account on the same document. SEO browser tests cover
  // full navigation. Check canonical targets and legacy hash routing here.
  const category = async id=>{
    const link=library.locator('[data-library-category="'+id+'"]');
    assert.equal(await link.getAttribute('href'),id?'/games/'+id:'/games');
    await page.evaluate(id=>{location.hash=id?'games/'+id:'games'},id);
    await page.waitForFunction(id=>document.querySelector('[data-library-category][aria-current]')?.dataset.libraryCategory===id,id);
  };
  const assertNoProgress = async ()=>{
    assert.equal(await library.locator('.library-progress').count(),0);
    const badges = await library.locator('.library-badge').evaluateAll(nodes=>nodes.map(n=>n.textContent.trim()));
    assert.ok(badges.every(text=>text==='New'));
  };
  const assertLogicPreview = async ()=>{
    assert.deepEqual(await results.locator('#library-grid-logic a').evaluateAll(nodes=>nodes.map(n=>n.dataset.libraryGame)),
      await page.evaluate(()=>games.filter(g=>g.category==='logic').slice(0,4).map(g=>g.id)));
    assert.equal(await weeklyBox.locator('a[href="/play/sudoku"]').count(),1);
  };
  const selectAccount=mode=>page.evaluate(mode=>window.libraryFixture.select(mode),mode);
  const shot=async label=>{
    if (!screens || engine!=='chromium' || width===320) return;
    const viewport=page.viewportSize();
    const height=await page.evaluate(()=>document.documentElement.scrollHeight);
    await page.setViewportSize({width,height:Math.min(height,1480)});
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    await page.screenshot({path:path.join(screens,`${label}-${width}-${theme}.png`)});
    await page.setViewportSize(viewport);
  };

  assert.equal(await dailyBox.getByText('Loading…',{exact:true}).count(),9);
  assert.equal(await weeklyBox.getByText('Loading…',{exact:true}).count(),7);
  assert.equal(await library.getByText('Open game',{exact:true}).count(),0);
  assert.equal(await library.locator('.library-grid#library-grid-sport a').count(),4);
  assert.equal(await library.locator('.library-grid#library-grid-geography a').count(),4);
  assert.equal(await library.locator('.library-category-row').count(),4);
  assert.equal(await library.locator('.library-category-row[href="/games/logic"]').count(),0);
  assert.equal(await library.locator('#library-grid-logic a').count(),4);
  await assertLogicPreview();
  assert.equal(await library.locator('#library-heading-logic').count(),1);
  assert.equal(await library.locator('.library-categories a').count(),8);
  const assertHiddenScrollbar = async selector => {
    assert.ok(await library.locator(selector).evaluate(el => {
      const css = getComputedStyle(el);
      const old = el.scrollLeft;
      el.scrollLeft = el.scrollWidth;
      const canScroll = el.scrollWidth <= el.clientWidth || el.scrollLeft > 0;
      el.scrollLeft = old;
      return css.overflowX === 'auto' && canScroll &&
        (css.scrollbarWidth === 'none' || getComputedStyle(el, '::-webkit-scrollbar').display === 'none');
    }), 'Horizontal strip must remain scrollable without a visible scrollbar');
  };
  await assertHiddenScrollbar('.library-categories');

  // Daily cards stay on one row, and both carousel controls move the strip.
  {
    const carousel = dailyBox.locator('.daily-carousel');
    const track = carousel.locator('.daily-carousel-track');
    assert.ok(await track.evaluate(el => {
      const cards = [...el.children];
      const firstTop = cards[0].getBoundingClientRect().top;
      return cards.length === 9 && cards.every(card => Math.abs(card.getBoundingClientRect().top - firstTop) < 1)
        && el.scrollWidth > el.clientWidth && getComputedStyle(el).overflowX === 'hidden' && getComputedStyle(el).touchAction === 'pan-y'
        && (getComputedStyle(el).scrollbarWidth === 'none' || getComputedStyle(el, '::-webkit-scrollbar').display === 'none');
    }), 'Daily carousel must be one row with hidden scrollbar');
    const order = () => track.locator('a').evaluateAll(links => links.map(a => a.pathname));
    const original = await order();
    assert.deepEqual([...original].sort(), (await page.evaluate(() => homeCarouselGames.map(id => games.find(g => g.id === id).url))).sort());
    const previous = carousel.getByRole('button', {name:'Previous daily games'});
    const next = carousel.getByRole('button', {name:'Next daily games'});
    // First click left goes directly to the last card, not to the start.
    await previous.click();
    await page.waitForFunction(() => !document.querySelector('.daily-carousel-track[data-sliding]'));
    assert.deepEqual(await order(), [original.at(-1), ...original.slice(0,-1)]);
    await next.click();
    await page.waitForFunction(() => !document.querySelector('.daily-carousel-track[data-sliding]'));
    assert.deepEqual(await order(), original);
    for (let i=1; i<=original.length; i++) {
      await next.click();
      await page.waitForFunction(() => !document.querySelector('.daily-carousel-track[data-sliding]'));
      const n = i % original.length;
      assert.deepEqual(await order(), [...original.slice(n), ...original.slice(0,n)]);
    }
    for (let i=1; i<=original.length; i++) {
      await previous.click();
      await page.waitForFunction(() => !document.querySelector('.daily-carousel-track[data-sliding]'));
      const n = (original.length-i) % original.length;
      assert.deepEqual(await order(), [...original.slice(n), ...original.slice(0,n)]);
    }
    // The track now wraps by rotating cards on pointer input, not native scrolling.
    for (const dx of [-60,60]) {
      await track.dispatchEvent('pointerdown',{pointerType:'touch',pointerId:5,clientX:100,clientY:20});
      await track.dispatchEvent('pointerup',{pointerType:'touch',pointerId:5,clientX:100+dx,clientY:20});
      await page.waitForFunction(() => !document.querySelector('.daily-carousel-track[data-sliding]'));
      assert.deepEqual(await order(),dx<0?[...original.slice(1),original[0]]:original);
    }
    assert.equal(await track.evaluate(el=>Math.abs(el.scrollLeft)<=1), true);
  }
  assert.equal(await library.locator('.library-categories [aria-current]').textContent().then(s=>s.trim().replace(/\s+/g,' ')),'All 41');
  assert.equal(await page.getByRole('navigation',{name:'Main navigation'}).getByRole('link',{name:'Games'}).getAttribute('aria-current'),'page');
  assert.equal(await page.getByRole('navigation',{name:'Main navigation'}).count(),1);
  assert.equal(await page.locator('.dock .dock-icon-active:visible').count(),1);
  assert.equal(await page.locator('.dock [data-nav="games"] .dock-icon-active').isVisible(),true);
  assert.equal(await page.locator('.dock .dock-icon-outline:visible').count(),3);
  assert.equal(await page.locator('.dock [data-nav="games"]').evaluate(el=>getComputedStyle(el,'::after').content),'none');
  assert.equal(await library.getByText(/Coming soon|Diplomat Exam|Under 3 min|Popular/).count(),0);
  await page.evaluate(()=>window.libraryFixture.release());
  await sw.getByText('Play',{exact:true}).waitFor();
  assert.equal(await dailyBox.isVisible(),true);
  assert.equal(await library.locator('[data-library-done],[data-library-weekly-done]').count(),0);
  assert.equal(await sort.getByText('Progress',{exact:true}).count(),0);
  await assertNoProgress();
  await shot('signed-out');
  for (const [id,total] of [['sport',9],['geography',8],['logic',16]]) {
    await library.getByRole('button',{name:`Show ${total-4} more ${id} games`}).click();
    assert.equal(await library.locator(`#library-grid-${id} a`).count(),total);
    for (const other of ['sport','geography','logic'].filter(c=>c!==id)) {
      assert.equal(await library.locator(`#library-grid-${other} a`).count(),4);
    }
    await library.getByRole('button',{name:`Show fewer ${id} games`}).click();
    assert.equal(await library.locator(`#library-grid-${id} a`).count(),4);
  }

  await sort.selectOption('alphabetical');
  assert.equal(await library.locator('a[href="/play/queens-star-battle"]:visible').count(),1);
  assert.equal(await results.locator('[data-library-game]').count(),41);
  const catalogue=await page.evaluate(()=>games.map(game=>({id:game.id,url:game.url,art:game.art,name:game.name})));
  const rendered=await results.locator('[data-library-game]').evaluateAll(rows=>rows.map(row=>({
    id:row.dataset.libraryGame,url:row.getAttribute('href'),art:row.querySelector('use').getAttribute('href').split('#').at(-1),
    name:row.querySelector('h3').textContent
  })));
  assert.deepEqual(rendered,catalogue.sort((a,b)=>a.name.localeCompare(b.name,'en')));
  for (const id of rendered) {
    const file=path.join(root,id.url,'index.html');
    const shared=path.join(root,'play/shared/playoffs/pages',id.id.split('-')[0]+'.html');
    assert.ok((await Promise.all([file,shared].map(file=>fs.stat(file).then(stat=>stat.isFile()).catch(()=>false)))).some(Boolean),id.url);
  }
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await sort.selectOption('default');
  await search.fill('EL');
  assert.deepEqual(await results.locator('[data-library-game]').evaluateAll(rows=>rows.map(row=>row.dataset.libraryGame)),['elements','elections']);
  for (const league of ['NBA','NFL','MLB','NHL']) {
    await search.fill(league);
    await card('team-colors').waitFor();
    assert.equal(await card('team-colors').count(),1);
  }
  assert.equal(await dailyBox.isVisible(),false);
  await category('geography');
  await library.getByRole('heading',{name:'No games match'}).waitFor();
  await library.getByRole('button',{name:'Clear filters'}).click();
  await library.locator('#library-grid-sport a').first().waitFor();
  assert.equal(await search.inputValue(),'');
  assert.equal(await dailyBox.isVisible(),true);
  await search.fill('Sudoku');
  await card('sudoku').waitFor();
  await card('killer-sudoku').waitFor();
  assert.equal(await results.locator('[data-library-game]').count(),4);
  await search.fill('movies');
  await card('movie').waitFor();
  await search.fill('Swedish Mumla');
  await card('mumla').waitFor();
  assert.equal(await card('mumla-eng').count(),0);
  await search.fill('');

  await library.getByRole('button',{name:'Daily',exact:true}).click();
  assert.deepEqual(await results.locator('[data-library-game]').evaluateAll(rows=>rows.map(row=>row.dataset.libraryGame)),await page.evaluate(()=>games.filter(g=>homeDailyGames.includes(g.id)).map(g=>g.id)));
  assert.equal(await dailyBox.isVisible(),false);
  await library.getByRole('button',{name:'Daily',exact:true}).click();
  assert.equal(await dailyBox.isVisible(),true);
  assert.equal(await sw.getAttribute('href'),'/play/mumla');
  await category('logic');
  await page.waitForURL('**/#games/logic');
  await dailyBox.waitFor({state:'hidden'});
  await card('sudoku').waitFor();
  assert.equal(await card('killer-sudoku').count(),1);
  assert.equal(await card('queens-star-battle').count(),1);
  assert.equal(await card('tango').count(),1);
  await page.goBack();
  await library.getByRole('heading',{name:'More categories'}).waitFor();
  await assertLogicPreview();
  await page.evaluate(()=>{location.hash='sport/football'});
  await page.waitForURL('**/#games/sport/football');
  assert.equal(await card('football-play-offs').count(),1);
  assert.equal(await card('basketball-play-offs').count(),0);
  assert.equal(await dailyBox.isVisible(),false);
  await library.getByRole('link',{name:'Ice hockey',exact:true}).click();
  await page.waitForURL('**/#games/sport/ice-hockey');
  await card('hockey-play-offs').waitFor();
  await page.goBack();
  await page.waitForURL('**/#games/sport/football');
  await page.evaluate(()=>{location.hash='categories'});
  await page.waitForURL('**/#games');
  assert.equal(await dailyBox.isVisible(),true);

  await selectAccount('guest');
  await card('flag').getByText('3 / 320 flags').waitFor();
  assert.equal(await library.locator('[data-library-untried]').innerText(),'');
  await sw.getByText('Continue',{exact:true}).waitFor();
  assert.equal(await library.locator('[data-library-clock],[data-library-weekly-clock]').count(),0);
  assert.equal(await library.locator('[data-library-done],[data-library-weekly-done]').count(),0);
  await page.evaluate(()=>{
    const f=window.libraryFixture;
    f.sw={available:true,attempts:0,done:false,won:false,next_available:true};
    libraryState.daily.mumla.reset_at=new Date(Date.now()-1000).toISOString();
    libraryTick(libraryState);
  });
  await sw.getByText('Continue',{exact:true}).waitFor();
  await page.evaluate(()=>{
    const f=window.libraryFixture;
    f.sw={available:false,attempts:0,done:false,won:false,next_available:false};
    f.en={available:true,attempts:6,done:true,won:false,next_available:true};
    readLibrary(libraryState,true);
  });
  await sw.getByText('Open game',{exact:true}).waitFor();
  assert.equal(await library.locator('[data-library-done],[data-library-weekly-done]').count(),0);

  await selectAccount('new');
  await sw.getByText('Play',{exact:true}).waitFor();
  await assertNoProgress();
  await page.evaluate(()=>{
    const f=window.libraryFixture;
    f.sw={available:true,attempts:2,done:false,won:false,next_available:true};
    f.en={available:true,attempts:4,done:true,won:true,next_available:true};
  });
  await selectAccount('returning');
  await library.locator('[data-library-more=geography]').click();
  await library.locator('[data-library-more=sport]').click();
  await card('countries').getByText('71 / 197 countries').waitFor();
  assert.equal(await card('countries').locator('progress').getAttribute('max'),'197');
  assert.equal(await card('us-states').getByText('Complete',{exact:true}).count(),1);
  assert.equal(await card('football-stadiums').getByText('Played',{exact:true}).count(),1);
  assert.equal(await card('hockey-play-offs').locator('.library-badge').count(),0);
  // 41 games minus 12 attempts plus three duplicate leagues and one duplicate language.
  assert.match(await library.locator('[data-library-untried]').innerText(),/33 you haven't tried/);
  await shot('registered');
  if (screens && engine==='chromium' && width===390 && theme==='light') {
    await library.getByRole('heading',{name:'More categories'}).scrollIntoViewIfNeeded();
    await page.screenshot({path:path.join(screens,'categories-390-light.png')});
  }
  await library.getByRole('button',{name:'Not played',exact:true}).click();
  assert.equal(await results.locator('[data-library-game]').count(),1);
  await card('basketball-play-offs').waitFor();
  assert.equal(await dailyBox.isVisible(),false);
  await library.getByRole('button',{name:'Not played',exact:true}).click();
  assert.equal(await dailyBox.isVisible(),true);
  await sort.selectOption('progress');
  assert.equal(await results.locator('[data-library-game]').first().getAttribute('data-library-game'),'us-states');
  await card('team-colors').getByText('61 / 124 teams').waitFor();
  await card('va').getByText('3 / 417 words').waitFor();
  await card('va').getByText('Match uncommon Swedish words to their meanings.').waitFor();
  await sort.selectOption('default');
  await category('words');
  await card('mumla').getByText('20 words',{exact:true}).waitFor();
  assert.equal(await card('mumla').locator('progress').count(),0);
  await category('');

  await page.evaluate(()=>{
    const f=window.libraryFixture;
    f.pending=true;
    readLibrary(libraryState);
    f.select('signed-out');
    f.release();
  });
  await sw.getByText('Play',{exact:true}).waitFor();
  await assertNoProgress();
  assert.equal(await library.locator('[data-library-untried]').innerText(),'');
  assert.equal(await library.getByRole('button',{name:'Not played',exact:true}).count(),0);

  await page.evaluate(()=>{
    window.libraryFixture.fail=true;
    updateLibraryAccount();
  });
  await library.getByText('Open game',{exact:true}).first().waitFor();
  assert.equal(await library.locator('[data-library-done],[data-library-weekly-done]').count(),0);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.getByRole('navigation',{name:'Main navigation'}).getByRole('link',{name:'Home'}).click();
  await library.waitFor({state:'detached'});
  assert.deepEqual(exceptions,[]);
  await context.close();
  console.log(engine,width,theme,'PASS');
}

(async ()=>{
  const engine=process.argv[2]||'chromium';
  const launch=process.env.DISCO_BROWSER_PATH?{executablePath:process.env.DISCO_BROWSER_PATH}:{};
  if (screens) await fs.mkdir(screens,{recursive:true});
  const browser=await playwright[engine].launch(launch);
  try {
    for (const width of [320,390,1280]) for (const theme of ['light','dark']) await test(browser,engine,width,theme);
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
