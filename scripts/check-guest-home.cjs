/* Local browser tests. External OAuth redirects and RPCs are mocked. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const playwright = require(process.env.DISCO_PLAYWRIGHT_MODULE || 'playwright');
const origin = 'https://www.disco.games';
const root = path.resolve(__dirname, '..');
const mime = { '.js':'text/javascript', '.css':'text/css', '.svg':'image/svg+xml', '.png':'image/png' };
const screens = process.env.DISCO_GUEST_HOME_SCREENSHOTS;

async function test(browser, engine, width, theme) {
  const mobile = width === 320;
  const context = await browser.newContext({
    viewport:{width,height:mobile ? 840 : 960},isMobile:mobile,hasTouch:mobile,reducedMotion:'reduce',
    ...(mobile && engine === 'webkit' ? {userAgent:playwright.devices['iPhone 14'].userAgent} : {})
  });
  const errors = [];
  await context.addInitScript(theme => {
    localStorage.setItem('disco-games-theme',theme);
    const signedIn = {id:'registered-fixture',is_anonymous:false,identities:[{provider:'google'}],created_at:'2025-01-01T00:00:00Z'};
    const guest = {id:'guest-fixture',is_anonymous:true};
    const normal = {pos:1,profile_id:'d'.repeat(32),username:'Ari N.',score:204};
    const model = window.guestFixture = {
      calls:[], oauth:[], rows:[normal,{...normal,profile_id:'c'.repeat(32),username:'Jade M.'},
        {...normal,pos:3,score:159,profile_id:'b'.repeat(32),username:'A very long player name without overflow'}],
      status:'ok', backlog:[], waiting:true, paused:false, user:null, signedIn, guest, listener:null,
      setUser(user, event) {
        this.user = user;
        if (user) shellAuthStorage.setItem(authStorageKey,JSON.stringify(this.session(user)));
        else shellAuthStorage.removeItem(authStorageKey);
        this.listener?.(event,this.session(user));
      },
      session(user = this.user) {
        return user ? {user, access_token:'fixture-access', refresh_token:'fixture-refresh'} : null;
      },
      release() {
        this.paused = false;
        this.backlog.splice(0).forEach(resolve=>resolve());
      }
    };
    const fixtures = model;
    window.supabase = {createClient(url,key,config) {
      const bound = Boolean(config?.accessToken);
      const sandboxOAuth = typeof config?.auth?.storageKey === 'string' && config.auth.storageKey.endsWith('switch-v1');
      if (config?.auth?.storage && !sandboxOAuth) {
        if (new URL(location.href).searchParams.has('code')) {
          const attempt = sessionStorage.getItem('disco-google-attempt');
          if (attempt) sessionStorage.setItem('test-oauth-attempt',attempt);
        }
        const session = JSON.parse(config.auth.storage.getItem(config.auth.storageKey) || 'null');
        if (session?.user) {
          fixtures.user = session.user;
          fixtures.waiting = false;
        }
      }
      function redirect(type, opts) {
        sessionStorage.setItem('test-oauth-entry',JSON.stringify({type,opts,sandboxOAuth}));
        return {data:{url:'https://accounts.google.com/test-disco',flowId:'fixture-flow'}};
      }
      return {
        auth:{
          onAuthStateChange(fn) {
            fixtures.listener=fn;
            if (!fixtures.waiting) queueMicrotask(() => fn('INITIAL_SESSION',fixtures.session()));
          },
          async getSession(){return {data:{session:fixtures.session()}}},
          async getUser(){return {data:{user:fixtures.callbackUser ?? fixtures.user}}},
          async exchangeCodeForSession() {
            const user = JSON.parse(sessionStorage.getItem('test-oauth-user'));
            const session = fixtures.session(user);
            fixtures.callbackUser = user;
            if (!sandboxOAuth) {
              config.auth.storage.setItem(config.auth.storageKey,JSON.stringify(session));
              fixtures.user = user;
            }
            return {data:{session,user}};
          },
          async refreshSession(){return {data:{session:fixtures.session(fixtures.callbackUser)}}},
          async signOut(){fixtures.setUser(null,'SIGNED_OUT');return {error:null}},
          async stopAutoRefresh(){},
          async startAutoRefresh(){},
          async signInWithOAuth(opts){return redirect('oauth',opts)},
          async linkIdentity(opts){return redirect('link',opts)}
        },
        from() {return {select(){return this},eq(){return this},async maybeSingle(){return {data:{username:'Saved Player',country_code:'SE'}}}};},
        rpc(name,args,options) {
          if (options?.get !== true) throw new Error('Home may only read');
          fixtures.calls.push({name,args,bound});
          const account = fixtures.user;
          return {async abortSignal(){
            if (fixtures.paused) await new Promise(resolve=>fixtures.backlog.push(resolve));
            if (name==='disco_leaderboard_page' && args.p_game==='overall' && args.p_period==='week') {
              return fixtures.status==='error' ? {error:'offline'} : {data:{status:fixtures.status,entries:fixtures.rows,total:fixtures.rows.length}};
            }
            if (name==='disco_mumla_snapshot') {
              const crossing = fixtures.rollover === 1;
              if (crossing) fixtures.rollover++;
              return {data:{
              games:[],daily:{
                'queens-star-battle':{available:true,done:false,started:true,next_available:true,reset_at:'2026-12-29T00:00:00Z'},
                'queens-star-battle-hard':{available:true,done:false,started:false,next_available:true,reset_at:'2026-12-29T00:00:00Z'},
                tango:{available:true,done:false,started:false,next_available:true,reset_at:'2026-12-29T00:00:00Z'},
                'tango-hard':{available:true,done:false,started:false,next_available:true,reset_at:'2026-12-29T00:00:00Z'},
                mumla:{available:true,attempts:3,done:true,won:true},
                'mumla-eng':{available:true,attempts:2,done:false,won:false}
              },asserted_account:account?.id,
              weekly:{nonogram:{status:'play'},'nonogram-hard':{status:'play'},'killer-sudoku':{status:crossing?'continue':'play'},'killer-sudoku-hard':{status:crossing?'solved':'play'},'sudoku-hard':{status:crossing?'continue':'play'},sudoku:{week:crossing?'2026-12-21':'2026-12-28',status:crossing?'solved':'play'}},
              server_now:crossing?'2026-12-27T23:59:59.600Z':'2026-12-28T00:00:00Z'
            }};
            }
            if (name==='disco_profile_activity') return {data:{day_streak:7}};
            throw new Error('Unexpected game or modification');
          }};
        }
      };
    }};
  },theme);
  await context.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if (url.origin==='https://accounts.google.com') return route.fulfill({
      contentType:'text/html',
      body:'<!doctype html><meta http-equiv="refresh" content="0;url='+origin+'/?code=fixture-code&amp;sb_flow_id=fixture-flow">'
    });
    if (url.origin!==origin) return route.abort();
    if (route.request().method()!=='GET') throw new Error('Unexpected network modification');
    const pathname=url.pathname==='/'?'/index.html':url.pathname;
    const file=path.join(root,pathname);
    try {
      if ((await fs.stat(file)).isDirectory()) return route.fulfill({path:path.join(file,'index.html'),contentType:'text/html'});
      return route.fulfill({path:file,contentType:mime[path.extname(file)]||'text/html'});
    } catch (error) {
      if (error.code!=='ENOENT') throw error;
      return route.fulfill({status:404});
    }
  });
  const page=await context.newPage();
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin+'/');
  const app=page.locator('.guest-home');
  const shot=async label=>{
    if (!screens || engine!=='chromium') return;
    const viewport=page.viewportSize();
    const height=await page.evaluate(()=>document.documentElement.scrollHeight);
    await page.setViewportSize({width,height});
    await page.screenshot({path:path.join(screens,`${label}-${width}-${theme}.png`)});
    await page.setViewportSize(viewport);
  };
  await page.getByText('Loading Disco Games…').waitFor();
  assert.equal(await page.locator('.guest-home,.home-returning').count(),0);
  await page.evaluate(()=>window.guestFixture.setUser(null,'INITIAL_SESSION'));
  await app.getByRole('heading',{name:'29 free quiz games.'}).waitFor();
  await app.getByText('Ari N.',{exact:true}).waitFor();
  assert.deepEqual(await app.locator('.guest-home-leaders li').evaluateAll(rows=>rows.map(row=>row.value)),[1,1,3]);
  assert.equal(await app.getByRole('link',{name:'Ari N.'}).getAttribute('href'),'#player/'+'d'.repeat(32));
  assert.equal(await page.evaluate(()=>window.guestFixture.calls.some(c=>c.name==='disco_mumla_snapshot' && c.bound)),false);
  assert.equal(await page.getByRole('navigation',{name:'Main navigation'}).count(),1);
  assert.equal(await app.locator('footer a').count(),6);
  assert.equal(await app.locator('.guest-home-category').count(),7);
  assert.match(await app.locator('.guest-home-category[href="#games/words"]').innerText(),/3 games/);
  assert.match(await app.locator('.guest-home-category[href="#games/logic"]').innerText(),/5 games/);
  const featured = app.locator('.home-featured');
  assert.equal(await featured.count(),1);
  const spotlight = await page.evaluate(()=>featuredGames.find(g=>g.id===homeFeaturedGame.id) ?? featuredGames[0]);
  assert.equal(await featured.getAttribute('href'),spotlight.url);
  assert.equal(await featured.getAttribute('data-featured-game'),spotlight.id);
  assert.equal(await featured.locator('h2').innerText(),spotlight.name);
  assert.equal(await app.locator('.guest-home-quick').count(),0);
  assert.equal(await app.getByText('Quick start',{exact:true}).count(),0);
  assert.deepEqual(await app.locator('.guest-home-language').evaluateAll(links=>links.map(a=>a.pathname)),['/play/queens-star-battle','/play/tango','/play/mumla']);

  assert.equal(await app.locator('[data-home-done],[data-library-done],[data-library-weekly-done]').count(),0);
  // Daily cards stay on one row, and both carousel controls move the strip.
  {
    const carousel = app.locator('.guest-home-daily .daily-carousel');
    const track = carousel.locator('.daily-carousel-track');
    assert.ok(await track.evaluate(el => {
      const cards = [...el.children];
      const firstTop = cards[0].getBoundingClientRect().top;
      return cards.length === 8 && cards.every(card => Math.abs(card.getBoundingClientRect().top - firstTop) < 1)
        && el.scrollWidth > el.clientWidth && getComputedStyle(el).overflowX === 'auto'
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
    assert.equal(await track.evaluate(el=>Math.abs(el.scrollLeft)<=1), true);
  }
  const randomTargets=await page.evaluate(()=>{
    const previous=Math.random;
    try {
      return Array.from({length:29},(_,i)=>{
        Math.random=()=> (i+0.5)/29;
        return guestRandomGame()?.url;
      });
    } finally {Math.random=previous;}
  });
  assert.equal(new Set(randomTargets).size,29);
  for (const url of randomTargets) {
    const localPath=path.join(root,url);
    const candidates=[path.join(localPath,'index.html'),path.join(root,'play/shared/playoffs/pages',url.split('/').pop().split('-')[0]+'.html')];
    assert.ok((await Promise.all(candidates.map(file=>fs.stat(file).then(stat=>stat.isFile()).catch(()=>false)))).some(Boolean),url);
  }
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.ok(await featured.evaluate(el=>{
    const rect=el.getBoundingClientRect();
    const hero=el.previousElementSibling.getBoundingClientRect();
    const daily=el.nextElementSibling.getBoundingClientRect();
    return Math.abs(rect.left-hero.left)<1 && Math.abs(rect.right-hero.right)<1
      && rect.top>=hero.bottom && daily.top>=rect.bottom
      && getComputedStyle(el).borderTopWidth==='2px';
  }), 'Featured card matches the content column between hero and Daily');
  await shot('signed-out');
  const weeklySudoku = app.locator('.library-weekly-box a[href="/play/sudoku"] small');
  const weeklyKiller = app.locator('.library-weekly-box a[href="/play/killer-sudoku"] small');
  await page.evaluate(()=>{
    window.guestFixture.rollover=1;
    readGuestHome(guestHomeState);
  });
  await weeklyKiller.getByText('Continue',{exact:true}).waitFor();
  await weeklySudoku.getByText('Continue',{exact:true}).waitFor();
  await page.waitForFunction(()=>window.guestFixture.rollover === 2);
  assert.equal(await page.evaluate(()=>weeklyBoxStatus('solved','solved',false)),'Solved');
  const play = app.getByRole('link',{name:'Play a game',exact:true});
  assert.equal(await play.getAttribute('href'),'#games');
  assert.equal(await app.getByRole('button',{name:"Today's Mumla"}).count(),0);
  assert.equal(await app.getByRole('button',{name:'Play a random game'}).count(),0);
  assert.ok(await play.evaluate(el=>getComputedStyle(el).backgroundColor==='rgb(255, 255, 255)'));
  assert.ok(await app.locator('.guest-home-hero-heading').evaluate(el=>{
    const title=el.querySelector('h1').getBoundingClientRect();
    const art=el.querySelector('.guest-home-hero-art').getBoundingClientRect();
    return Math.abs(title.top-art.top)<2 && title.right<=art.left && el.scrollWidth<=el.clientWidth+1;
  }), 'Heading and artwork share the top row');
  await app.getByRole('link',{name:'See all'}).click();
  assert.equal(new URL(page.url()).hash,'#rankings/overall/week');
  await page.getByRole('heading',{name:'Leaderboard',exact:true}).waitFor();
  await page.goBack();
  await app.getByRole('heading',{name:'29 free quiz games.'}).waitFor();

  for (const [status,text] of [['unavailable','Weekly ranking unavailable'],['error','Could not load'],['ok','No scores']]) {
    await page.evaluate(status=>{
      const f=window.guestFixture;
      f.status=status;
      if (status==='ok') f.rows=[];
      readGuestHome(guestHomeState);
    },status);
    await app.getByText(text,{exact:false}).waitFor();
    assert.equal(await app.locator('.guest-home-leaders').count(),0);
  }
  await page.evaluate(()=>{
    const f=window.guestFixture;
    f.rows=[{pos:1,profile_id:'d'.repeat(32),username:'Ari N.',score:204}];
    readGuestHome(guestHomeState);
  });
  await app.getByText('Ari N.',{exact:true}).waitFor();
  assert.equal(await app.locator('.guest-home-leaders li').count(),1);

  await page.evaluate(()=>{
    const f=window.guestFixture;
    f.setUser(f.guest,'SIGNED_IN');
  });
  await app.locator('[data-guest-daily-status="mumla"]').getByText('Continue').waitFor();
  assert.equal(await page.locator('.masthead').getByRole('button',{name:'Sign in',exact:true}).count(),1);
  assert.equal(await page.locator('.masthead .disco-guest-google:visible').count(),0);
  assert.equal(await page.evaluate(()=>storedAccountId()),'guest-fixture');
  await shot('returning-guest');

  await page.evaluate(()=>{
    const f=window.guestFixture;
    f.paused=true;
    readGuestHome(guestHomeState);
    f.paused=false;
    f.setUser(f.signedIn,'SIGNED_IN');
    f.release();
  });
  await page.getByRole('heading',{name:/^Good (morning|afternoon|evening)$/}).waitFor();
  const personal=page.locator('.home-returning');
  await personal.locator('[data-home-day-cards] a[href="/play/mumla"]').getByText('Continue',{exact:true}).waitFor();
  assert.equal(await app.count(),0);
  assert.equal(await personal.getByText('Solved in 3/6',{exact:true}).count(),0);
  await shot('registered');
  await page.evaluate(()=>signOutShellAccount());
  await app.getByRole('heading',{name:'29 free quiz games.'}).waitFor();
  assert.equal(await page.evaluate(()=>storedAccountId()),null);
  assert.equal(await app.locator('[data-guest-daily-status]:visible').count(),0);

  // The fake provider redirects back through the normal authorization callback.
  await page.evaluate(()=>sessionStorage.setItem('test-oauth-user',JSON.stringify(window.guestFixture.signedIn)));
  await page.locator('.masthead').getByRole('button',{name:'Sign in',exact:true}).click();
  await page.getByRole('heading',{name:/^Good (morning|afternoon|evening)$/}).waitFor();
  assert.equal(await page.evaluate(()=>JSON.parse(sessionStorage.getItem('test-oauth-entry')).type),'oauth');
  assert.equal(await page.evaluate(()=>JSON.parse(sessionStorage.getItem('test-oauth-attempt')).returnToHome),true);
  assert.equal(new URL(page.url()).hash,'');
  await page.evaluate(()=>signOutShellAccount());
  await app.getByRole('heading',{name:'29 free quiz games.'}).waitFor();
  await page.evaluate(()=>{
    const f=window.guestFixture;
    f.setUser(f.guest,'SIGNED_IN');
    sessionStorage.setItem('test-oauth-user',JSON.stringify({...f.signedIn,id:f.guest.id}));
  });
  await app.locator('[data-guest-daily-status="mumla"]').getByText('Continue').waitFor();
  await app.getByRole('button',{name:'Sign in with Google',exact:true}).click();
  await page.getByRole('heading',{name:/^Good (morning|afternoon|evening)$/}).waitFor();
  const entry=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('test-oauth-entry')));
  assert.equal(entry.type,'link');
  assert.equal(entry.sandboxOAuth,true);
  const attempt=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('test-oauth-attempt')));
  assert.equal(attempt.linkGuestId,'guest-fixture');
  assert.equal(attempt.returnToGame,'/');
  assert.equal(await page.evaluate(()=>storedAccountId()),'guest-fixture');
  assert.equal(new URL(page.url()).hash,'');
  await personal.locator('[data-home-day-cards] a[href="/play/mumla"]').getByText('Continue',{exact:true}).waitFor();
  assert.deepEqual(errors,[]);
  await page.evaluate(()=>signOutShellAccount());
  await app.getByRole('heading',{name:'29 free quiz games.'}).waitFor();
  await app.getByRole('link',{name:'Play a game',exact:true}).click();
  await page.locator('.games-library').getByRole('heading',{name:'Games',exact:true}).waitFor();
  assert.equal(new URL(page.url()).hash,'#games');
  assert.equal(await page.locator('[data-nav="games"]').getAttribute('aria-current'),'page');
  for (const slug of ['tango','queens-star-battle',theme==='dark'?'killer-sudoku':'sudoku']) {
    await page.route(origin+'/play/'+slug,route=>route.fulfill({contentType:'text/html',body:'<h1>Sudoku</h1>'}));
    await page.goto(origin+'/?'+slug+'-sign-in=1#profile');
    await page.evaluate(()=>{
      window.guestFixture.setUser(null,'INITIAL_SESSION');
      sessionStorage.setItem('test-oauth-user',JSON.stringify(window.guestFixture.signedIn));
    });
    await page.locator('[data-profile-action="google"]').click();
    await page.waitForURL(origin+'/play/'+slug);
    assert.equal(await page.evaluate(key=>JSON.parse(sessionStorage.getItem('test-oauth-attempt'))[key],slug==='tango'?'returnToTango':slug==='queens-star-battle'?'returnToQueens':slug==='sudoku'?'returnToSudoku':'returnToKiller'),true);
    assert.ok(await page.evaluate(id=>Number(sessionStorage.getItem('disco-'+id+'-google-return'))>0,slug));
  }
  assert.deepEqual(errors,[]);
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
})().catch(error=>{console.error(error);process.exitCode=1;});
