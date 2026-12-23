/* Isolated Home fixture. Every endpoint is synthetic and requests are read-only. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const playwright = require(process.env.DISCO_PLAYWRIGHT_MODULE || 'playwright');
const origin = 'https://www.disco.games';
const root = path.resolve(__dirname, '..');
const mime = { '.js':'text/javascript', '.css':'text/css', '.svg':'image/svg+xml', '.png':'image/png' };
const screens = process.env.DISCO_HOME_SCREENSHOTS;

async function test(browser, engine, width, theme) {
  const mobile = width === 320;
  const context = await browser.newContext({
    viewport: { width, height: mobile ? 860 : 1000 }, isMobile: mobile, hasTouch: mobile,
    timezoneId: mobile ? 'Europe/Stockholm' : 'Pacific/Honolulu', reducedMotion: 'reduce',
    ...(mobile && engine === 'webkit' ? { userAgent: playwright.devices['iPhone 14'].userAgent } : {})
  });
  await context.addInitScript(theme => localStorage.setItem('disco-games-theme', theme), theme);
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin || route.request().method() !== 'GET') return route.abort();
    const file = path.join(root, url.pathname === '/' ? 'index.html' : url.pathname);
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
  page.on('pageerror', error => exceptions.push(error.message));
  await page.goto(origin+'/');
  await page.evaluate(() => {
    const profileId = 'c'.repeat(32);
    const mine = { profile_id: profileId, username:'Jamie Rivera', country_code:'SE', pos:4, score:141 };
    const board = { status:'ok', total:38, entries:[mine], leader:{...mine,pos:1,score:210}, me:mine, above:{...mine,username:'Nora C.',pos:3,score:158}, has_more:false };
    const fixture = window.homeFixture = {
      account:'returning', readCalls:[], sw:{ available:true, next_available:true, attempts:0, done:false, won:false, keep_streak:true },
      en:{ available:true, next_available:true, attempts:3, done:true, won:true },
      board, streak:8, separate:false, delay:true, resolves:[],
      snapshotGames:[
        {game:'football-play-offs',tried:true,score:5,total:145,active_run:true},
        {game:'flag',tried:true,score:236,total:320},
        {game:'what',tried:true,score:27,total:500},
        {game:'airport',tried:false,score:0,history_complete:true},
        {game:'countries',tried:false,score:0,history_complete:true},
        {game:'artist',tried:false,score:0,history_complete:true},
        {game:'war',tried:false,score:0,history_complete:true},{game:'elements',tried:false,score:0,history_complete:true}
      ],
      selectAccount(kind) {
        this.account=kind;
        const user = kind === 'signed-out' ? null : { id:kind, is_anonymous:kind === 'guest' };
        const profile = kind === 'returning' ? { username:'Jamie Rivera', country_code:'SE' }
          : kind === 'new' ? { username:'Disco Nova', country_code:'SE' } : null;
        Object.assign(shellAuth, { user, privateClient:user ? client : null, profile, loading:false });
        render();
      }
    };
    const client = {
      rpc(name,args,options) {
        if (options?.get !== true) throw new Error('Home must use a read-only request');
        const account = fixture.account;
        fixture.readCalls.push({ name,args,account });
        return { async abortSignal() {
          const now = Date.now();
          if (fixture.fail) return { error:'offline' };
          if (name==='disco_mumla_snapshot') {
            if (fixture.delay) await new Promise(resolve => fixture.resolves.push(resolve));
            const timer = new Date(now + 7260000).toISOString();
            const daily = account === 'returning' || account === 'guest' ? [fixture.sw,fixture.en] : [
              { available:true,next_available:true,attempts:0,done:false,won:false },
              { available:true,next_available:true,attempts:0,done:false,won:false }
            ];
            return { data:{
              server_now:new Date(now).toISOString(),
              games:account==='returning' ? fixture.snapshotGames : [],
              weekly:{sudoku:{status:fixture.sudokuStatus ?? (account==='returning'?'continue':'play')},nonogram:{status:'play'},'nonogram-hard':{status:'play'}},
              daily:{
                'queens-star-battle':{available:true,done:false,started:true,next_available:true,reset_at:timer},
                'queens-star-battle-hard':{available:true,done:false,started:false,next_available:true,reset_at:timer},
                tango:{available:true,done:false,started:false,next_available:true,reset_at:timer},
                'tango-hard':{available:true,done:false,started:false,next_available:true,reset_at:timer},
                mumla:{...daily[0],reset_at:timer},
                'mumla-eng':{...daily[1],reset_at:fixture.separate ? new Date(now+10860000).toISOString() : timer}
              }
            }};
          }
          if (name==='gw_my_progress') return {data:{total:180,completed:28}};
          if (name==='disco_profile_activity') return {data:{day_streak:account==='returning' ? fixture.streak : null}};
          if (name==='disco_leaderboard_page' && args.p_game==='flag')
            return {data:{ ...board,me:{...mine,score:236},leader:{...mine,score:302} }};
          if (name==='disco_leaderboard_page' && args.p_game==='overall' && args.p_period==='week')
            return {data:account==='returning' ? fixture.board : {status:'unavailable'}};
          if (name==='disco_leaderboard_page' && args.p_game!=='overall') return {data:{status:'ok',me:{...mine,pos:3,score:27}}};
          throw new Error('Unexpected game or write request');
        }};
      }
    };
    window.homeFixture.client=client;
    authClient=client;
    Object.assign(shellAuth,{ enabled:true });
    fixture.selectAccount('returning');
  });

  const home = page.locator('.home-returning');
  const sw = home.locator('[data-home-day-cards] a[href="/play/mumla"]');
  const set = fields => page.evaluate(fields => { Object.assign(window.homeFixture, fields); refreshHome(homeState); },fields);
  const empty = home.locator('[data-home-discover]');
  const checkWidth = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  const shot = async (label) => {
    if (screens && engine === 'chromium') {
      const viewport = page.viewportSize();
      const height = await page.evaluate(() => document.documentElement.scrollHeight);
      await page.setViewportSize({ width, height });
      await page.screenshot({path:path.join(screens,`${label}-${width}-${theme}.png`)});
      await page.setViewportSize(viewport);
    }
  };
  await home.locator('.library-daily-box:not(.library-weekly-box) .library-daily-link.is-loading').first().waitFor();
  assert.equal(await home.locator('.library-daily-box:not(.library-weekly-box) .library-daily-link.is-loading').count(),3);
  assert.equal(await home.locator('.library-daily-box:not(.library-weekly-box) .library-daily-link').getByText('Open game',{exact:true}).count(),0);
  assert.deepEqual(await home.locator('.library-daily-box:not(.library-weekly-box) .library-daily-link small').allTextContents(),['Loading…','Loading…','Loading…']);
  await page.evaluate(() => {
    const f=window.homeFixture;
    f.delay=false;
    f.resolves.splice(0).forEach(resolve=>resolve());
  });
  await sw.getByText('Continue', {exact:true}).waitFor();
  await home.locator('.library-weekly-box a[href="/play/sudoku"]').getByText('Continue',{exact:true}).waitFor();
  assert.ok(await sw.evaluate(card => {
    const icon = card.querySelector('svg').getBoundingClientRect();
    const status = card.querySelector('small').getBoundingClientRect();
    const name = card.querySelector('strong').getBoundingClientRect();
    const bounds = card.getBoundingClientRect();
    return name.left >= icon.right && status.left >= icon.right &&
      status.top >= name.bottom && status.right <= bounds.right && bounds.height < 100;
  }), 'Daily card uses the compact Games layout');
  assert.deepEqual(await page.evaluate(()=>{
    const fresh={available:true,done:false,started:false,attempts:0};
    const solved={...fresh,done:true};
    const daily={mumla:solved,'mumla-eng':solved,'queens-star-battle':fresh,[queensHard]:fresh,tango:solved,[tangoHard]:solved};
    const label=()=>homeDailyStatus(queensDaily(daily),false,'queens-star-battle').label;
    const checks=[label()];
    daily[queensHard]={...fresh,started:true}; checks.push(label());
    daily[queensHard]=solved; checks.push(label());
    daily['queens-star-battle']=solved; checks.push(label());
    delete daily[queensHard]; checks.push(label());
    return checks;
  }),['Play','Continue','Continue','Solved','Continue']);
  assert.equal(await home.locator('[data-home-done],[data-library-weekly-done]').count(),0);
  assert.equal(await home.locator('.library-daily-box:not(.library-weekly-box)').evaluate(el=>getComputedStyle(el).backgroundColor),
    await home.evaluate(el=>{const sample=document.createElement('span');sample.style.backgroundColor='var(--yellow)';el.append(sample);const color=getComputedStyle(sample).backgroundColor;sample.remove();return color;}));
  assert.ok(await checkWidth());

  // Daily cards stay on one row, and both carousel controls move the strip.
  {
    const carousel = home.locator('.library-daily-box:not(.library-weekly-box) .daily-carousel');
    const track = carousel.locator('.daily-carousel-track');
    assert.deepEqual(await track.locator('a').evaluateAll(links => links.map(a => a.pathname)), ['/play/queens-star-battle','/play/tango','/play/mumla']);
    assert.ok(await track.evaluate(el => {
      const cards = [...el.children];
      const firstTop = cards[0].getBoundingClientRect().top;
      return cards.length === 3 && cards.every(card => Math.abs(card.getBoundingClientRect().top - firstTop) < 1)
        && el.scrollWidth > el.clientWidth && getComputedStyle(el).overflowX === 'auto'
        && (getComputedStyle(el).scrollbarWidth === 'none' || getComputedStyle(el, '::-webkit-scrollbar').display === 'none');
    }), 'Daily carousel must be one row with hidden scrollbar');
    const original = ['/play/queens-star-battle','/play/tango','/play/mumla'];
    const order = () => track.locator('a').evaluateAll(links => links.map(a => a.pathname));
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
    assert.equal(await track.evaluate(el=>Math.abs(el.scrollLeft)<=1), true);
  }
  await home.getByText('66 flags to match the leader').waitFor();
  assert.equal(await home.locator('.home-continue progress').first().getAttribute('max'),'145');
  assert.match(await home.locator('[data-home-week]').innerText(),/#4 of 38.*141 pts/);
  assert.match(await home.locator('[data-home-intro]').innerText(),/17 pts behind Nora C/);
  assert.match(await home.locator('#home-greeting').innerText(),/^Good (morning|afternoon|evening)$/);
  await page.locator('[aria-label="Day streak: 8"]').waitFor();
  assert.match(await home.locator('[data-home-clock]').innerText(),/New puzzles in 2 h 01 min/);
  assert.equal(await home.locator('.home-featured').count(),1);
  assert.equal(await home.locator('.home-featured').getAttribute('href'),'/play/cities');
  assert.equal(await home.locator('.home-featured').getAttribute('data-featured-game'),'cities');
  assert.equal(await home.locator('.home-featured.home-geography').count(),1);
  assert.equal(await home.locator('.home-featured h2').innerText(),'Cities');
  assert.equal(await home.getByText('Featured game',{exact:true}).count(),1);
  assert.equal(await home.locator('#home-discover').innerText(),'Discover games');
  assert.equal(await empty.locator('a').count(),4);
  const discoverIds = () => empty.locator('a').evaluateAll(cards => cards.map(card => card.dataset.homeGame));
  const assertDiscover = async () => {
    const cards = await empty.locator('a').evaluateAll(items => items.map(card => ({
      id:card.dataset.homeGame, href:card.getAttribute('href'),
      art:card.querySelector('.home-discover-art use')?.getAttribute('href')?.split('#').at(-1)
    })));
    const catalog = await page.evaluate(() => games);
    assert.equal(cards.length,4);
    assert.equal(new Set(cards.map(card=>catalog.find(game=>game.id===card.id).category)).size,4);
    for (const card of cards) {
      const game = catalog.find(game=>game.id===card.id);
      assert.equal(card.href,game.url);
      assert.equal(card.art,game.art);
      assert.ok(!['flag','mumla','mumla-eng','sudoku','killer-sudoku','nonogram'].includes(card.id));
      assert.notEqual(game.category,'geography');
    }
    const layout = await empty.locator('a').evaluateAll(items => items.every(card => {
      const tile = card.querySelector('.home-discover-tile').getBoundingClientRect();
      const art = card.querySelector('.home-discover-art').getBoundingClientRect();
      const play = card.querySelector('.home-play-icon').getBoundingClientRect();
      const desc = card.querySelector('.home-discover-description');
      return Math.abs(tile.width-64)<1 && Math.abs(tile.height-64)<1 && art.width>=54 &&
        play.width>=30 && desc.textContent.trim().split(/\s+/).length<=8 &&
        card.scrollWidth<=card.clientWidth+1;
    }));
    assert.ok(layout, 'Discover cards have equal tiles, concise text and play controls');
    assert.ok(await empty.evaluate(track=>track.scrollWidth>track.clientWidth));
    assert.ok(await empty.evaluate(track=>{
      const section=track.closest('.home-discover-section').getBoundingClientRect();
      const featured=track.closest('.home-returning').querySelector('.home-featured').getBoundingClientRect();
      const bounds=track.getBoundingClientRect();
      return Math.abs(section.left-featured.left)<1 && Math.abs(section.right-featured.right)<1 &&
        bounds.left>=section.left-1 && bounds.right<=section.right+1 &&
        document.documentElement.scrollWidth<=innerWidth;
    }), 'Discover stays within the same content column as Featured game at every viewport');
  };
  await assertDiscover();
  const firstDiscover = await discoverIds();
  await home.getByRole('button',{name:'Shuffle games'}).click();
  await assertDiscover();
  const shuffledDiscover = await discoverIds();
  assert.notDeepEqual([...shuffledDiscover].sort(), [...firstDiscover].sort());
  assert.ok(await checkWidth());
  assert.ok(await page.evaluate(() => {const calls=window.homeFixture.readCalls;return calls.length>=4 && calls.length<=8 && calls.filter(call=>call.name==='disco_mumla_snapshot').length===1;}));
  await shot('returning');

  await home.getByRole('link',{name:/Your week/}).click();
  await page.getByRole('heading',{name:'Leaderboard',exact:true}).waitFor();
  await page.getByRole('heading',{name:'This week'}).waitFor();
  await page.goBack();
  await home.getByText('Play · keep streak').waitFor();
  await empty.locator('a').last().waitFor();
  await assertDiscover();
  const secondDiscover = await discoverIds();
  assert.notDeepEqual([...secondDiscover].sort(), [...shuffledDiscover].sort());
  // A background/statistics refresh and an auth repaint are not new visits.
  await page.evaluate(() => { refreshHome(homeState); });
  await home.getByText('66 flags to match the leader').waitFor();
  assert.deepEqual(await discoverIds(),secondDiscover);
  await page.evaluate(() => updateHome());
  await home.getByText('66 flags to match the leader').waitFor();
  assert.deepEqual(await discoverIds(),secondDiscover);

  const gameCount = await page.evaluate(() => games.length);
  assert.equal(gameCount,29);
  assert.ok(await page.evaluate(()=>{
    const game = games.find(g=>g.id==='team-colors');
    const [row] = teamRows(Object.entries({nba:15,nfl:6,nhl:20,mlb:20})
      .map(([l,score])=>({game:l+'-team-colors',score,tried:true})), 'game');
    const discoveryRows = new Map([[game.id,row]]);
    return homeProgressCard(game,row).includes('61 / 124 teams') &&
      homeDiscoveryCard(game,{discoveryRows}).includes('61 / 124 teams');
  }));
  assert.equal(await page.evaluate(count => guestHomeMarkup().includes(count+' free quiz games.'), gameCount),true);
  const search = home.getByRole('searchbox',{name:'All '+gameCount+' games'});
  await search.fill('EL');
  assert.deepEqual(await home.locator('[data-home-search-results] .game-copy strong').allTextContents(),['Elements','US Elections']);
  await search.fill('chemistry');
  await home.locator('[data-home-search-results]').getByRole('link',{name:/Elements/}).waitFor();
  await search.fill('zzzz');
  await home.getByText('No games match your search.').waitFor();
  await search.fill('geography');
  await home.locator('[data-home-search-results]').getByRole('link',{name:/Airports/}).waitFor();
  await search.fill('cast');
  assert.equal(await home.locator('[data-home-search-results]').getByRole('link').count(),1);
  await search.fill('');
  assert.equal(await home.locator('.home-categories a').count(),7);
  await home.locator('a[href="#games/logic"]').getByText('5').waitFor();
  assert.equal(await home.locator('a[href="#games/words"] span').textContent(),'3');
  assert.equal(await home.locator('.profile-policy-links a').count(),6);
  assert.equal(await page.getByRole('navigation',{name:'Main navigation'}).count(),1);
  assert.equal(await page.evaluate(() => homeGreeting(9,'DiscoPanda8D63B288BBB9')),'Good morning');
  assert.equal(await page.evaluate(() => homeGreeting(15,'Jamie Rivera')),'Good afternoon');
  assert.equal(await page.evaluate(() => homeGreeting(19,'Jamie Rivera')),'Good evening');

  await set({
    separate:true,
    sw:{available:true,next_available:true,attempts:2,done:false,won:false},
    en:{available:true,next_available:true,attempts:6,done:true,won:false}
  });
  await sw.getByText('Continue',{exact:true}).waitFor();
  assert.match(await home.locator('[data-home-clock]').innerText(),/Swe in 2 h 01 min · Eng in 3 h 01 min/);
  await set({
    sw:{available:true,next_available:true,attempts:6,done:true,won:false},
    en:{available:true,next_available:true,attempts:2,done:false,won:false}
  });
  await sw.getByText('Continue',{exact:true}).waitFor();
  await set({
    sw:{available:true,next_available:true,attempts:3,done:true,won:true},
    en:{available:true,next_available:true,attempts:0,done:false,won:false,keep_streak:true}
  });
  await sw.getByText('Continue',{exact:true}).waitFor();
  await page.evaluate(() => {
    window.homeFixture.sw = {available:true,next_available:true,attempts:0,done:false,won:false};
    homeState.snapshot.daily.mumla.reset_at = new Date(Date.now() - 60000).toISOString();
    homeTick(homeState);
  });
  await sw.getByText('Play · keep streak',{exact:true}).waitFor();

  await page.evaluate(() => {
    window.homeFixture.sudokuStatus = 'play';
    homeState.utcDay = '2026-12-27';
    homeState.clockOffset = Date.parse('2026-12-28T00:00:00Z') - Date.now();
    homeTick(homeState);
  });
  await home.locator('.library-weekly-box a[href="/play/sudoku"]').getByText('Continue',{exact:true}).waitFor();

  await page.evaluate(() => {
    window.homeFixture.board={status:'unavailable'};
    refreshHome(homeState);
  });
  await home.locator('.home-week').waitFor({state:'hidden'});
  assert.doesNotMatch(await home.locator('[data-home-intro]').innerText(),/#\d/);
  await page.evaluate(() => {
    const f = window.homeFixture;
    f.board={status:'ok',me:{ pos:1,score:24,profile_id:'c'.repeat(32) },total:3,entries:[]};
    refreshHome(homeState);
  });
  await home.getByText('You’re in the lead this week!',{exact:false}).waitFor();

  await page.evaluate(() => {
    const f=window.homeFixture;
    f.delay=true;
    refreshHome(homeState);
    f.delay=false;
    f.selectAccount('new');
    f.resolves.splice(0).forEach(resolve=>resolve());
  });
  await home.getByText(/^Good (morning|afternoon|evening)$/).waitFor();
  await sw.getByText('Play',{exact:true}).waitFor();
  assert.equal(await home.locator('#home-discover').innerText(),'Discover games');
  await assertDiscover();
  assert.equal(await home.getByText('5 / 145 perfect play-offs').count(),0);
  assert.equal(await page.locator('.home-streak').count(),0);
  assert.ok(await checkWidth());
  await shot('new');

  await page.evaluate(() => {
    window.homeFixture.fail=true;
    window.homeFixture.selectAccount('returning');
  });
  await home.locator('.home-week').waitFor({state:'hidden'});
  await page.waitForFunction(()=>[...document.querySelectorAll('.home-returning [data-home-day-cards] .library-daily-link small')]
    .filter(x=>x.textContent==='Open game').length===homeDailyGames.length);
  assert.equal(await home.locator('.library-daily-box:not(.library-weekly-box) .library-daily-link.is-loading').count(),0);
  assert.equal(await home.locator('.home-featured a').count(),0);
  assert.deepEqual(exceptions,[]);
  await context.close();
  console.log(engine,width,theme,'PASS');
}

(async () => {
  const engine=process.argv[2]||'chromium';
  const launch=process.env.DISCO_BROWSER_PATH ? {executablePath:process.env.DISCO_BROWSER_PATH} : {};
  if (screens) await fs.mkdir(screens,{recursive:true});
  const browser=await playwright[engine].launch(launch);
  try {
    for (const width of [320,1280]) for (const theme of ['light','dark']) await test(browser,engine,width,theme);
  } finally { await browser.close(); }
})().catch(error=>{ console.error(error); process.exitCode=1; });
