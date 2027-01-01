/* Browser fixture. Playwright intercepts every request and uses synthetic accounts and scores. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const playwright = require(process.env.DISCO_PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '..');
const origin = 'https://www.disco.games';
const api = 'https://hnsldcynysirhrwahaif.supabase.co';
const opaque = '1'.repeat(32);
const gameIds = ['basketball-play-offs','hockey-play-offs','football-play-offs','football-stadiums','football-kits',
  'artist','movie','what','va','mumla','mumla-eng','career','flag','capitals','airport','war','elections','f1',
  'countries','us-states','nhl-team-colors','nba-team-colors','nfl-team-colors','mlb-team-colors','elements','mlb-ballparks','sudoku','car-plates','killer-sudoku','cities','queens-star-battle'];
const mime = { '.js':'text/javascript', '.css':'text/css', '.svg':'image/svg+xml', '.png':'image/png', '.ico':'image/x-icon' };
const scores = gameIds.map((game_id, i) => ({game_id, completed: game_id.endsWith('-team-colors') ? 6 : game_id === 'killer-sudoku' ? 2 : game_id === 'sudoku' ? 3 : game_id === 'car-plates' ? 4 : (i+1)*2, best_streak: 7, rank: i%4+1}));
const summaryGames = ({flag: 147, countries: 52, capitals: 33, 'us-states': 27, 'football-kits': 51,
  'football-stadiums': 44, elements: 33, what: 19, va: 14, mumla: 24, movie: 11});
const rankedGames = new Set(['capitals','countries','football-stadiums','what','va',
  'football-play-offs','hockey-play-offs','basketball-play-offs']);
const sample = scores.map(row => ({...row, completed: summaryGames[row.game_id] ?? 0,
  best_streak: row.game_id === 'flag' ? 8 : null, rank: rankedGames.has(row.game_id) ? row.rank : null}));
const mine = sample.map(row => ({...row, completed: ({flag: 144, countries: 58, capitals: 33, f1: 9})[row.game_id] ?? 0}));

function scenario(pair) {
  return {
    profile_id: opaque, username: 'River Quinn', country_code: 'SE', overall_rank: 2, mumla_swe_streak: 8, best_day_points: 47, best_day_complete_from: '2026-12-19',
    games: pair ? sample : scores,
    activity: { today:'2026-12-22', known_from:'2026-12-19', active_dates:['2026-12-19','2026-12-22'], daily_points:{'2026-12-19':12,'2026-12-22':4} },
    viewer: pair ? { state:'ready', games:mine } : { state:'signed_out' }
  };
}

async function setup(context, theme) {
  const requests = [];
  let mode = 'all';
  await context.addInitScript(theme => localStorage.setItem('disco-games-theme', theme), theme);
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin === api) {
      if (url.pathname === '/rest/v1/rpc/disco_profile_styles') {
        assert.equal(url.searchParams.get('p_ids'), opaque);
        assert.equal(route.request().method(), 'GET');
        assert.ok(!route.request().headers().authorization);
        return route.fulfill({json:{}});
      }
      requests.push({ path: url.pathname, id: url.searchParams.get('p_profile_id'), auth: !route.request().headers().authorization ? undefined : route.request().headers().authorization === 'Bearer fixture' ? 'fixture' : 'unexpected' });
      if (mode === 'gone') return route.fulfill({ json: null });
      if (mode === 'unavailable') return route.fulfill({ status: 503 });

      return route.fulfill({ json: mode === 'legacy'
        ? {profile_id:opaque,username:'Legacy name',games:[{game_id:'flag',completed:1,best_streak:1}]}
        : scenario(Boolean(route.request().headers().authorization)) });
    }
    if (url.origin !== origin) return route.abort();
    const file = path.join(root, url.pathname === '/' ? '/index.html' : url.pathname);
    try {
      if (!(await fs.stat(file)).isFile()) return route.fulfill({status:404});
      return route.fulfill({ path:file, contentType:mime[path.extname(file)] || 'text/html' });
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      return route.fulfill({status:404});
    }
  });
  return { requests, setMode(value) { mode = value; } };
}

async function contrast(locator) {
  return locator.evaluate(element => {
    const nums = color => color.match(/[\d.]+/g).map(Number);
    const luminance = color => nums(color).slice(0,3).map(n=>n/255)
      .map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4)
      .reduce((sum,n,i)=>sum+n*[.2126,.7152,.0722][i],0);
    const foreground = getComputedStyle(element).color;
    let background;
    for (let node = element; node; node = node.parentElement) {
      const color = getComputedStyle(node).backgroundColor;
      if (nums(color).length === 3 || nums(color)[3] === 1) { background = color; break; }
    }
    const [dark, light] = [foreground, background].map(luminance).sort((a,b)=>a-b);
    return (light+.05)/(dark+.05);
  });
}

async function test(page, width, theme, snapshots, requests, setMode) {
  await page.goto(origin+'/#player/'+opaque);
  await page.getByRole('heading', {name:'River Quinn',exact:true}).waitFor();
  const rows = page.locator('.public-player-games li');
  const visibleRows = page.locator('.public-player-games li:visible');
  // Independent of displayRows: the API reports four leagues and two languages.
  const totals = new Map();
  for (const {game_id,completed} of scores) {
    const id = game_id.endsWith('-team-colors') ? 'team-colors' : game_id === 'mumla-eng' ? 'mumla' : game_id;
    totals.set(id, (totals.get(id) || 0) + completed);
  }
  assert.equal(new Set(gameIds).size, gameIds.length);
  assert.equal(totals.size, scores.length - 3 - 1);
  const names = await page.evaluate(()=>Object.fromEntries(games.map(g=>[g.id,g.name])));
  const expected = [...totals].map(([id,n])=>[names[id],n]).sort();
  const actual = await rows.evaluateAll(items=>items.map(li=>[
    li.querySelector('strong').textContent, Number(li.querySelector('.public-player-points').textContent)
  ]));
  assert.deepEqual(actual.sort(),expected);
  assert.equal(await visibleRows.count(),10);
  const expand = page.locator('[data-public-player-expand]');
  assert.equal(await expand.getAttribute('aria-expanded'),'false');
  await expand.click();
  assert.equal(await visibleRows.count(),expected.length);
  assert.equal(await expand.getAttribute('aria-expanded'),'true');
  await expand.click();
  assert.equal(await visibleRows.count(),10);
  assert.equal(await expand.getAttribute('aria-expanded'),'false');
  assert.equal(await page.locator('.profile-calendar-cell').count(),28);
  assert.equal(await page.locator('.profile-calendar-cell[data-state="perfect"]').count(),1);
  assert.equal(await page.locator('.profile-calendar-cell[data-state="played"]').count(),1);
  assert.equal(await page.locator('.profile-calendar-cell[data-state="idle"]').count(),2);
  assert.equal(await page.locator('.profile-calendar-cell[data-state="unknown"]').count(),24);
  assert.equal(await page.locator('.profile-calendar-cell').last().textContent(),'4');
  assert.equal(await page.locator('.profile-calendar + .public-player-categories').count(),1);
  assert.equal(await page.locator('.public-player-comparison,[data-public-player-compare]').count(),0);
  assert.equal(await page.evaluate(()=>{
    const games = Object.entries(teamLimits).map(([l,completed])=>({game_id:l.toLowerCase()+'-team-colors', completed}));
    const combined = teamRows([...games, ...teamRows(games)]);
    return combined.length===1 && combined[0].completed===124 &&
      completedAwardGames({games},knownCompletionTotals()).join(',')==='team-colors';
  }),true);
  assert.equal(await page.locator('.public-player-games li').first().locator('strong').innerText(),'Queens Star Battle');
  assert.equal(await page.locator('.public-player-card h1').count(),1);
  assert.equal(await page.locator('.public-player-avatar').innerText(),'RQ');
  assert.equal(await page.getByText('Trophy shelf',{exact:true}).count(),0);
  assert.equal(await page.getByText('8 days',{exact:true}).count(),0);
  assert.equal(await page.locator('.public-player-specialist').count(),0);
  const bestDay = page.locator('.public-player-summary dd[aria-describedby="public-player-best-day-help"]');
  assert.equal(await bestDay.innerText(),'47 pts');
  assert.match(await page.locator('#public-player-best-day-help').textContent(),/Dec 19, 2026.*including today/);
  assert.equal(await page.locator('#public-player-best-day-help').isVisible(),false);
  assert.deepEqual(requests,[{path:'/rest/v1/rpc/disco_mumla_player_card',id:opaque,auth:undefined}]);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth), true);

  const full = scenario(true);
  const metric = page.locator('.public-player-summary div').filter({hasText:'Games scored'}).locator('dd');
  // Partial API coverage is a lower bound. Include every catalog entry for the exact-count case.
  assert.equal(await metric.textContent(), '≥' + expected.length);
  const missing = Object.keys(names).filter(id=>!totals.has(id));
  assert.ok(missing.includes('daily-flags'));
  full.games = [...full.games, ...missing.map(game_id=>({game_id,completed:0}))];
  await page.evaluate(full => {
    const panel = document.querySelector('#public-player');
    shellAuth.user = {id:'fixture',is_anonymous:true};
    renderPublicPlayer(panel,{...full,viewer:{state:'signed_out'}},false);
  }, full);
  assert.equal(await page.locator('.public-player-comparison,[data-public-player-compare]').count(),0);

  await page.evaluate(full => {
    shellAuth.user = {id:'fixture',is_anonymous:false};
    shellAuth.privateClient = { rpc(name, args) {
      if (name !== 'disco_mumla_player_card' || args.p_profile_id !== full.profile_id) throw new Error('Unexpected request');
      return { abortSignal: async signal => {
        const response = await readOnlyShellFetch(productionAuthOrigin+'/rest/v1/rpc/'+name, {
          method:'POST', headers:{authorization:'Bearer fixture','content-type':'application/json'},
          credentials:'omit', body:JSON.stringify(args), signal
        });
        return {data:await response.json(),error:null};
      } };
    } };
    return loadPublicPlayer();
  }, full);
  assert.deepEqual(requests.at(-1),{path:'/rest/v1/rpc/disco_mumla_player_card',id:opaque,auth:'fixture'});
  assert.equal(requests.length,2);
  assert.equal(await page.locator('.public-player-comparison,[data-public-player-compare]').count(),0);
  assert.equal(await page.locator('.profile-calendar-cell').last().textContent(),'4');
  assert.equal(await page.getByText('Geography specialist',{exact:true}).count(),0);
  assert.equal(await page.locator('.public-player-avatar').innerText(),'RQ');
  assert.equal(await page.locator('.public-player-country').innerText(),'Sweden');
  assert.equal(await page.getByText('Games scored',{exact:true}).count(),1);
  assert.equal(await page.locator('.public-player-categories meter').count(),0);
  const segments = await page.locator('.public-player-mix-bar span').evaluateAll(elements =>
    elements.map(el => ({share:Number(el.dataset.mixShare), width:el.getBoundingClientRect().width, grow:Number(getComputedStyle(el).flexGrow)})));
  assert.equal(segments.length,5);
  assert.ok(Math.abs(segments.reduce((sum,s)=>sum+s.share,0)-100)<1e-8);
  assert.ok(segments.every((s,i)=>Math.abs(s.grow-s.share)<0.001 && s.width>0 && (!i||segments[i-1].share>=s.share)));
  assert.deepEqual(await page.locator('.public-player-mix-legend strong').allTextContents(),
    ["Geography 57%","Sport 21%","Words 13%","Science 7%","Entertainment 2%"]);
  for (const selector of ['.public-player-card h1','#public-player-game-title',
    '.public-player-categories li strong','.public-player-rank']) {
    const element = page.locator(selector).first();
    if (await element.count()) assert.ok(await contrast(element)>=4.5,selector);
  }
  if (snapshots) await page.screenshot({path:snapshots+'/'+width+'-'+theme+'.png',fullPage:true});
  await page.evaluate(full => {
    renderPublicPlayer(document.querySelector('#public-player'),{...full,best_day_points:0},true);
  }, full);
  assert.equal(await bestDay.innerText(),'0 pts');
  await page.evaluate(full => {
    renderPublicPlayer(document.querySelector('#public-player'),{...full,best_day_points:0,best_day_complete_from:null},true);
  }, full);
  assert.equal(await bestDay.innerText(),'—');
  assert.match(await page.locator('#public-player-best-day-help').textContent(),/unavailable/);
  assert.equal(await page.locator('#public-player-best-day-help').isVisible(),false);

  await page.evaluate(full => {
    const panel = document.querySelector('#public-player');
    renderPublicPlayer(panel,{...full,username:'<b>River & Quinn</b>' + 'Verylongplayernamethatmustwrapwithnooverlap'.repeat(3),viewer:{state:'self'}},true);
  }, full);
  assert.equal(await page.locator('.public-player-card h1 *').count(),0);
  assert.ok((await page.locator('.public-player-card h1').textContent()).startsWith('<b>River & Quinn</b>'));
  assert.equal(await page.locator('[data-public-player-compare]').count(),0);
  assert.equal(await page.locator('.public-player-comparison').count(),0);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),true);
  await page.evaluate(full => {
    const panel = document.querySelector('#public-player');
    const empty = full.games.map(row=>({...row,completed:0,best_streak:null,rank:null}));
    const tie = empty.map(row=>({...row,completed:['flag','career'].includes(row.game_id)?10:0}));
    renderPublicPlayer(panel,{...full,games:tie,viewer:{state:'ready',games:empty}},true);
  }, full);
  assert.equal(await page.locator('.public-player-specialist').count(),0);
  assert.equal(await page.locator('.public-player-games li').count(),2);
  assert.equal(await page.locator('[data-public-player-expand]').count(),0);
  assert.equal(await metric.textContent(),'2');
  await page.evaluate(full => {
    const panel = document.querySelector('#public-player');
    const empty = full.games.map(row=>({...row,completed:0,best_streak:null,rank:null}));
    renderPublicPlayer(panel,{...full,games:empty,overall_rank:null,viewer:{state:'ready',games:empty}},true);
  }, full);
  assert.equal(await page.getByText('No scored games to display.',{exact:true}).count(),1);
  assert.equal(await page.locator('.public-player-mix-bar').count(),0);
  assert.equal(await page.locator('[data-public-player-expand]').count(),0);

  await page.evaluate(()=>{shellAuth.user=null;shellAuth.privateClient=null;});
  setMode('legacy');
  await page.evaluate(()=>loadPublicPlayer());
  assert.equal(await page.locator('.public-player-card h1').innerText(),'Legacy name');
  assert.equal(await page.getByText('≥1',{exact:true}).count(),1);
  assert.equal(await page.locator('.public-player-rank').innerText(),'—');
  assert.equal(await page.locator('.profile-calendar-cell[data-state="unknown"]').count(),28);
  assert.equal(await page.getByText('Activity history is unavailable.',{exact:true}).isVisible(),true);
  assert.equal(await bestDay.innerText(),'—');
  setMode('gone');
  await page.evaluate(()=>loadPublicPlayer());
  assert.equal(await page.getByText('This player profile is no longer available.',{exact:true}).count(),1);
  setMode('unavailable');
  await page.evaluate(()=>loadPublicPlayer());
  await page.getByRole('button',{name:'Try again'}).waitFor();
  setMode('all');
  await page.getByRole('button',{name:'Try again'}).click();
  await page.getByRole('heading',{name:'River Quinn',exact:true}).waitFor();
  assert.ok(requests.every(req=> req.id===opaque && (!req.auth || req.auth==='fixture') &&
    ['/rest/v1/rpc/disco_mumla_player_card'].includes(req.path)));
}

(async()=>{
  const engine=process.argv[2]||'chromium';
  const launch=process.env.DISCO_BROWSER_PATH?{executablePath:process.env.DISCO_BROWSER_PATH}:{};
  const browser=await playwright[engine].launch(launch);
  try {
    for (const width of [390,1280]) for (const theme of ['light','dark']) {
      const mobile = width === 390;
      const context=await browser.newContext({serviceWorkers:"block",viewport:{width,height:844},isMobile:mobile,hasTouch:mobile,
        ...(mobile&&engine==='webkit'?{userAgent:playwright.devices['iPhone 14'].userAgent}:{})});
      const {requests,setMode}=await setup(context,theme);
      const page=await context.newPage();
      page.setDefaultTimeout(5000);
      await test(page,width,theme,process.env.DISCO_CARD_SCREENSHOTS,requests,setMode);
      await context.close();
      console.log(engine,width,theme,'PASS');
    }
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
