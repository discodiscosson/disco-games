/* Local browser fixture. No live accounts or services are used. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const playwright = require(process.env.DISCO_PLAYWRIGHT_MODULE || 'playwright');
const origin = 'https://www.disco.games';
const root = path.resolve(__dirname, '..');
const mime = { '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' };
const screens = process.env.DISCO_BOARD_SCREENSHOTS;
const fixture = Array.from({ length: 28 }, (_, index) => ({
  pos: index + 1,
  score: 12780 - index * 376,
  profile_id: index.toString(16).padStart(32, '0'),
  country_code: index % 4 === 2 ? 'NL' : 'SE',
  username: ['Nora M.', 'Quinn J.', 'Jamie R.', 'Riley T.', 'A very long player name with a stringthatcannotbreak'][index] || 'Player ' + (index + 1)
}));

async function test(browser, engine, width, theme) {
  const mobile = width === 320;
  const context = await browser.newContext({
    viewport: { width, height: mobile ? 740 : 960 }, isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block',
    ...(mobile && engine === 'webkit' ? { userAgent: playwright.devices['iPhone 14'].userAgent } : {})
  });
  await context.addInitScript(theme => {
    localStorage.setItem('disco-games-theme', theme);
    localStorage.setItem('disco-board-country','SE');
    localStorage.setItem('disco-board-scope','country');
  }, theme);
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/rest/v1/rpc/disco_public_player') {
      return route.fulfill({ json: { profile_id: url.searchParams.get('p_profile_id'), games: [{ game_id: 'capitals', completed: 197 }] } });
    }
    if (url.origin !== origin) return route.abort();
    const file = path.join(root, url.pathname === '/' ? 'index.html' : url.pathname);
    try {
      if (!(await fs.stat(file)).isFile()) return route.fulfill({ status: 404 });
      return route.fulfill({ path: file, contentType: mime[path.extname(file)] || 'text/html' });
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      return route.fulfill({ status: 404 });
    }
  });
  const page = await context.newPage();

  const exceptions = [];
  page.on('pageerror', error => exceptions.push(error.message));
  await page.goto(origin + '/#rankings');
  await page.evaluate(rows => {
    window.boardFixture = { rows, calls: [], view: 'normal', failNext: false };
    const f = window.boardFixture;
    const client = {
      rpc(name, args) {
        return { async abortSignal() {
          if (name === 'disco_public_player_card') {
            f.pickerCalls = (f.pickerCalls || 0) + 1;
            return { data: { profile_id: args.p_profile_id, games: [...games.map(game => ({
              game_id: game.id, completed: { countries: 180, elements: 100, flag: 90, sudoku: 1, 'killer-sudoku': 1, mumla: 2 }[game.id] || 0
            })), { game_id: 'mumla-eng', completed: 1 }] }};
          }
          if (name !== 'disco_leaderboard_page') return { error: 'Unused in fixture' };
          if (args.p_limit !== 1) f.calls.push(args);
          if (args.p_limit === 1) return { data:{status:'ok',me:shellAuth.user && !shellAuth.user.is_anonymous ? f.rows[3] : null} };
          if (f.failNext) { f.failNext = false; return { error: 'Network failure' }; }
          if (args.p_period === 'month' && (args.p_game==='overall' || args.p_game==='team-colors')) return { data: { status: 'unavailable' } };
          let all = f.rows;
          if (args.p_game !== 'overall') {
            const best = { 'team-colors':124, 'nba-team-colors':30, 'nfl-team-colors':32,
              'nhl-team-colors':32, 'mlb-team-colors':30, flag: 302, 'football-play-offs': 145, what: 421 }[args.p_game] || 250;
            all = all.map((row, i) => ({ ...row, score: best - i * 5 }));
          }
          if (['tie','tie-two','tie-three','tie-four'].includes(f.view)) {
            const count = f.view === 'tie-three' ? 3 : f.view === 'tie-four' ? 4 : 2;
            all = all.map((row,i)=>i<count ? {...row,pos:1,score:all[0].score} : row);
            if (f.view === 'tie-two') all = all.slice(0,2);
            if (f.view === 'tie-three') all = all.slice(0,3);
          }
          if (f.view === 'third-tie') all = all.map((row, i) => i === 3 ? { ...row, pos: 3, score: all[2].score } : row);
          if (f.view === 'outside') all = all.map((row, i) => ({...row, username: i === 3 ? 'Other player' : i === 14 ? 'Riley T.' : row.username}));
          if (f.view === 'empty') all = [];
          if (f.view === 'one') all = all.slice(0, 1);
          if (f.view === 'two') all = all.slice(0, 2);
          if (args.p_country !== undefined) throw Error('Unexpected country filter');
          const mine = shellAuth.user && !shellAuth.user.is_anonymous ? all.find(row => row.username === 'Riley T.') : null;
          return { data: {
            status: 'ok', total: all.length, me: mine, leader: all[0],
            above: mine ? all[mine.pos - 2] : null,
            entries: all.slice(args.p_offset, args.p_offset + args.p_limit),
            has_more: args.p_offset + args.p_limit < all.length
          }};
        }};
      }
    };
    Object.assign(shellAuth, { loading: false, user: { id: 'fixture', is_anonymous: false }, privateClient: client,
      profile: { username: 'Riley T.', country_code: 'SE' } });
    authClient = client;
    loadRankings();
  }, fixture);

  const hub = page.locator('.boards');
  const results = page.locator('#ranking-results');
  const widthFits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  const state = view => page.evaluate(view => { window.boardFixture.view = view; loadRankings(); }, view);
  const ready = () => results.locator('.boards-podium, .boards-list, .boards-status:not(:has-text("Loading leaderboard"))').first().waitFor();
  await hub.locator('.boards-podium').waitFor();
  await page.waitForFunction(()=>document.querySelector('.boards-picker [data-board-game]:nth-child(2)')?.dataset.boardGame==='countries');
  assert.equal(await page.evaluate(()=>boardPickerSession?.points?.get('mumla')),3);
  assert.equal(await page.evaluate(()=>boardPickerPoints(games.map(game=>({game_id:game.id,completed:0})),boardPickerGames(games))),null);
  assert.deepEqual((await hub.locator('.boards-picker [data-board-game]').evaluateAll(links=>links.map(a=>a.dataset.boardGame))).slice(0,8),['overall','countries','elements','flag','mumla','killer-sudoku','sudoku','cities']);
  assert.ok(await widthFits());
  assert.deepEqual(await hub.locator('.boards-step').allTextContents(), ['2', '1', '3']);
  // Feed the real renderers synthetic display names in a detached DOM.
  // Never send the fixture to an API or persist it in an account.
  const identities = await page.evaluate(() => {
    const username = '<b>River</b> & "Quinn"';
    const id = 'a'.repeat(32);
    const list = document.createElement('ol');
    function verify(markup, selector, linked) {
      list.innerHTML = markup;
      const name = list.querySelector(selector);
      const avatar = list.querySelector('.boards-avatar');
      const link = name?.querySelector('a');
      if (!name?.textContent.endsWith(username) || name.querySelector('b') ||
          avatar?.textContent !== '<&' || avatar.childElementCount ||
          (linked ? link?.textContent !== username || link.getAttribute('href') !== '#player/' + id
                  : Boolean(link))) throw new Error('Unexpected display name rendering');
    }
    const gamesWithBoards = boardPickerGames(games);
    for (const linked of [true, false]) {
      const row = {username, pos:1, score:1, profile_id:linked ? id : null};
      const entry = rankingEntry(row);
      for (const game of gamesWithBoards) {
        verify(boardRow(entry, {gameId:game.id, leader:entry}), '.ranking-name', linked);
      }
      verify(guestHomeWeek({status:'ok', entries:[row]}), '.guest-home-player', linked);
    }
    return games.filter(game => gamesWithBoards.some(board => board.id === game.id)).length;
  });
  assert.ok(identities >= 41, 'Expected all 41 current game boards');
  console.log(engine, width, theme, identities, 'game boards and guest display names PASS');
  assert.equal(await hub.locator('.boards-own').count(), 1);
  assert.equal(await hub.locator('.boards-own .boards-you').innerText(),'You');
  assert.ok(await hub.locator('.boards-own').evaluate(own=>{
    const other=own.parentElement.querySelector('.boards-row:not(.boards-own)');
    const a=getComputedStyle(own),b=getComputedStyle(other);
    return ['backgroundColor','color','borderTopWidth','borderLeftWidth','paddingLeft','paddingRight','marginLeft','marginRight'].every(key=>a[key]===b[key]);
  }), 'Own row uses the same appearance as other players');
  assert.match(await hub.locator('.boards-personal').innerText(), /377 pts to pass Jamie R/);
  assert.equal(await hub.locator('a').filter({ hasText: 'Nora M.' }).first().getAttribute('href'), '#player/' + fixture[0].profile_id);
  await hub.getByRole('img', { name: 'Capitals completed' }).first().waitFor();
  await hub.locator('.boards-podium-name .ranking-overall-award:not([hidden])').first().waitFor();
  await hub.locator('.boards-row-heading .ranking-overall-award:not([hidden])').first().waitFor();
  assert.equal(await hub.locator('.boards-podium-awards').count(), 0);
  assert.ok(await hub.locator('.boards-step').evaluateAll(steps => steps.every(step => {
    const css = getComputedStyle(step);
    return css.display === 'grid' && css.alignItems === 'center' && css.justifyItems === 'center';
  })));
  assert.ok(await widthFits());
  if (screens && engine === 'chromium') await page.screenshot({ path: path.join(screens, `hub-${width}-${theme}.png`), fullPage: false });
  const assertTopTen = async () => {
    assert.deepEqual(await hub.locator('.boards-position').allTextContents(), ['#4','#5','#6','#7','#8','#9','#10']);
    assert.equal(await hub.locator('[data-board-more]').count(),0);
    assert.equal(await page.evaluate(()=>window.boardFixture.calls.at(-1).p_limit),10);
    assert.equal(await page.evaluate(()=>window.boardFixture.calls.at(-1).p_offset),0);
    assert.ok(await widthFits());
  };
  await assertTopTen();
  const assertPicker = async () => {
    assert.equal(await hub.locator('.boards-picker:visible').count(),1);
    const expectedIds = await page.evaluate(()=>['overall','daily-disco',...games.map(game=>game.id)]);
    const actualIds = await hub.locator('.boards-picker [data-board-game]').evaluateAll(links=>links.map(a=>a.dataset.boardGame));
    assert.deepEqual([...actualIds].sort(),[...expectedIds].sort());
    assert.equal(new Set(actualIds).size,actualIds.length);
    assert.equal(await hub.locator('.boards-picker [data-board-game=mumla]').count(),1);
    assert.equal(await hub.locator('.boards-picker [data-board-game=mumla-eng]').count(),0);
    assert.equal(await hub.locator('.boards-picker [data-board-game=killer-sudoku]').count(),1);
    assert.equal(await hub.locator('.boards-picker [aria-current="page"]').innerText(),'Overall');
    assert.equal(await hub.locator('.boards-scope,[data-board-country],[data-board-picker]').count(),0);
    for (const name of ['Global','Sweden','By game']) assert.equal(await hub.getByRole('button',{name,exact:true}).count(),0);
    assert.equal(await page.evaluate(()=>window.boardFixture.calls.at(-1).p_country),undefined);
  };
  await assertPicker();
  const geometry = () => hub.locator('.boards-title h1,[aria-label="Period"],.boards-picker').evaluateAll(nodes =>
    nodes.map(el => [el.offsetLeft, el.offsetTop, el.offsetWidth, el.offsetHeight, getComputedStyle(el).fontSize]));
  const header = await geometry();
  const checkHeader = async period => {
    await hub.getByRole('heading',{level:1,name:'Leaderboard',exact:true}).waitFor();
    assert.deepEqual(await hub.locator('[data-board-period]:visible').allTextContents(), ['All time','Monthly','Daily']);
    assert.equal(await hub.locator('[data-board-period][aria-pressed=true]').getAttribute('data-board-period'),period);
    assert.deepEqual(await geometry(),header);
    assert.equal(await page.evaluate(()=>boardFixture.calls.at(-1).p_period),period);
    assert.equal(await page.evaluate(()=>boardFixture.calls.some(c=>'p_country' in c)),false);
  };
  await checkHeader('all');
  assert.match(await hub.locator('.boards-row-heading').first().textContent(),/🇸🇪/);
  await hub.getByRole('button', { name: 'Daily' }).click();
  await hub.locator('.boards-personal').waitFor();
  await assertTopTen();
  assert.equal(await hub.locator('[data-game-awards]').count(), 0);
  await hub.getByRole('button', { name: 'Monthly', exact: true }).click();
  await hub.getByText('This period is unavailable', { exact: false }).waitFor();
  await checkHeader('month');
  await hub.getByRole('button', { name: 'All time' }).click();
  await state('tie');
  await hub.locator('.boards-podium').waitFor();
  assert.deepEqual(await hub.locator('.boards-step').allTextContents(), ['1','1','3']);
  assert.deepEqual(await hub.locator('.boards-position').allTextContents(), ['#4','#5','#6','#7','#8','#9','#10']);
  assert.equal(await hub.locator('.boards-step[aria-label="Shared first place"]').count(),2);
  await state('normal');
  await assertPicker();
  assert.ok(await hub.locator('.boards-picker:visible').evaluate(el => {
    const css = getComputedStyle(el);
    const before = el.scrollLeft;
    el.scrollLeft = el.scrollWidth;
    const canScroll = el.scrollWidth <= el.clientWidth || el.scrollLeft > before;
    el.scrollLeft = before;
    return css.overflowX === 'auto' && canScroll &&
      (css.scrollbarWidth === 'none' || getComputedStyle(el, '::-webkit-scrollbar').display === 'none');
  }), 'Game picker remains horizontally scrollable without a visible scrollbar');
  const picker = hub.locator('.boards-picker:visible');
  const chooseWithoutJump = async name => {
    const link = picker.getByRole('link',{name,exact:true});
    const before = await link.evaluate(el=>{
      const strip=el.closest('.boards-picker');
      strip.scrollLeft=Math.max(0,el.offsetLeft-16);
      return {scroll:strip.scrollLeft,left:el.getBoundingClientRect().left-strip.getBoundingClientRect().left};
    });
    await link.click();
    await hub.getByRole('heading',{name,exact:true}).waitFor();
    const after=await picker.locator('[aria-current]').evaluate(el=>{
      const strip=el.closest('.boards-picker');
      return {scroll:strip.scrollLeft,left:el.getBoundingClientRect().left-strip.getBoundingClientRect().left,name:el.textContent};
    });
    assert.equal(after.name.trim(),name);
    assert.ok(Math.abs(after.scroll-before.scroll)<=1 && Math.abs(after.left-before.left)<=1,'Selecting a leaderboard must not move the picker');
  };
  await hub.getByRole('button',{name:'Daily'}).click();
  await chooseWithoutJump('Flags');
  await ready();
  await checkHeader('day');
  assert.equal(await hub.locator('.ranking-completed').count(),0);
  const flagOffset=await picker.evaluate(el=>el.scrollLeft);
  await hub.getByRole('button',{name:'Monthly'}).click();
  await ready();
  await checkHeader('month');
  assert.equal(await picker.evaluate(el=>el.scrollLeft),flagOffset);
  await chooseWithoutJump('Football Play-offs');
  await ready();
  await checkHeader('month');
  await chooseWithoutJump('Flags');
  await hub.getByRole('button',{name:'All time'}).click();
  await ready();
  await checkHeader('all');
  await hub.getByRole('heading', { name: 'Flags' }).waitFor();
  await hub.getByText('28 players', { exact: true }).waitFor();
  assert.equal(await hub.getByRole('link', { name: 'Play Flags' }).getAttribute('href'), '/play/flags');
  assert.match(await hub.locator('.boards-hero-stats').innerText(), /Your score · flags.*#4.*Your rank/s);
  await hub.locator('.boards-podium').waitFor();
  assert.deepEqual(await hub.locator('.boards-step').allTextContents(), ['2','1','3']);
  assert.deepEqual(await hub.locator('.boards-position').allTextContents(), ['#4','#5','#6','#7','#8','#9','#10']);
  assert.equal(await hub.locator('[data-board-more]').count(),0);
  assert.equal(await page.evaluate(()=>window.boardFixture.calls.at(-1).p_limit),10);
  assert.equal(await hub.locator('.boards-row').first().locator('.boards-meter').evaluate(el => el.value), 287/302);
  assert.ok(await hub.locator('.boards-own').evaluate(own=>{
    const other=own.parentElement.querySelector('.boards-row:not(.boards-own)');
    const a=getComputedStyle(own),b=getComputedStyle(other);
    const am=getComputedStyle(own.querySelector('.boards-meter')),bm=getComputedStyle(other.querySelector('.boards-meter'));
    return a.backgroundColor===b.backgroundColor && a.color===b.color &&
      ['--board-track','--board-fill'].every(key=>am.getPropertyValue(key)===bm.getPropertyValue(key));
  }), 'Own game row and progress meter use standard colors');
  const assertShortPodium = async (view, steps) => {
    await state(view);
    await ready();
    assert.deepEqual(await hub.locator('.boards-step').allTextContents(),steps);
    assert.equal(await hub.locator('.boards-row').count(),0);
    assert.equal(await hub.locator('.boards-list').count(),0);
    assert.equal(await hub.locator('[data-board-more]').count(),0);
    if (steps.length) {
      assert.equal(await hub.locator('.boards-podium').getAttribute('data-size'),String(steps.length));
      assert.ok(await hub.locator('.boards-podium').evaluate(el=>{
        const box=el.getBoundingClientRect(), parent=el.parentElement.getBoundingClientRect();
        return Math.abs((box.left+box.right-parent.left-parent.right)/2)<2 && box.width<=parent.width;
      }));
    }
    assert.ok(await widthFits());
  };
  await assertShortPodium('one',['1']);
  await assertShortPodium('two',['2','1']);
  await assertShortPodium('tie-two',['1','1']);
  assert.ok(await hub.locator('.boards-step').evaluateAll(steps=>steps.length===2 &&
    steps[0].getBoundingClientRect().height===steps[1].getBoundingClientRect().height &&
    getComputedStyle(steps[0]).backgroundColor===getComputedStyle(steps[1]).backgroundColor));
  await assertShortPodium('tie-three',['1','1','1']);
  await state('tie');
  await hub.locator('.boards-podium').waitFor();
  assert.deepEqual(await hub.locator('.boards-step').allTextContents(),['1','1','3']);
  assert.equal(await hub.locator('.boards-row').count(),7);
  for (const view of ['tie-four','third-tie']) {
    await state(view);
    await ready();
    assert.equal(await hub.locator('.boards-podium').count(),0);
    assert.equal(await hub.locator('.boards-row').count(),10);
    assert.equal(await hub.locator('[data-board-more]').count(),0);
  }
  await state('outside');
  await hub.locator('.boards-podium').waitFor();
  assert.match(await hub.locator('.boards-hero-stats').innerText(),/#15.*Your rank/s);
  assert.equal(await hub.locator('.boards-own').count(),0);
  await state('normal');
  await hub.locator('.boards-podium').waitFor();
  assert.ok(await widthFits());
  if (screens && engine === 'chromium') await page.screenshot({ path: path.join(screens, `flag-${width}-${theme}.png`) });
  await chooseWithoutJump('Football Play-offs');
  assert.equal(await page.evaluate(()=>window.boardFixture.pickerCalls),1);
  assert.deepEqual((await picker.locator('[data-board-game]').evaluateAll(links=>links.map(a=>a.dataset.boardGame))).slice(0,8),['overall','countries','elements','flag','mumla','killer-sudoku','sudoku','cities']);
  await hub.getByRole('heading', { name: 'Football Play-offs' }).waitFor();
  const beforeRefresh=await picker.evaluate(el=>el.scrollLeft);
  await state('normal');
  await hub.locator('.boards-podium').waitFor();
  assert.equal(await picker.evaluate(el=>el.scrollLeft),beforeRefresh);
  await hub.getByText('28 players', { exact: true }).waitFor();
  await hub.locator('.boards-podium').waitFor();
  await hub.locator('.boards-podium-name .ranking-completed:not([hidden])').first().waitFor();
  assert.equal(await hub.locator('.boards-row').count(),7);
  if (screens && engine === 'chromium' && width > 320) await page.screenshot({ path: path.join(screens, `football-${width}-${theme}.png`) });
  await page.goBack();
  await hub.getByRole('heading', { name: 'Flags' }).waitFor();
  await hub.getByRole('link', { name: 'Overall', exact: true }).click();
  await page.locator('.boards[data-board="overall"] .boards-podium').waitFor();
  await hub.getByRole('button', { name: 'All time' }).waitFor();
  assert.equal(await hub.getByRole('button', { name: 'All time' }).getAttribute('aria-pressed'), 'true');
  await page.evaluate(() => { window.boardFixture.failNext = true; loadRankings(); });
  await hub.getByRole('button', { name: 'Try again' }).click();
  await hub.locator('.boards-podium').waitFor();

  await assertShortPodium('one',['1']);
  await assertShortPodium('two',['2','1']);
  await assertShortPodium('empty',[]);
  await state('normal');
  await hub.locator('.boards-podium').waitFor();
  await assertPicker();
  await page.evaluate(() => {
    window.boardFixture.registeredUser = shellAuth.user;
    window.boardFixture.registeredProfile = shellAuth.profile;
    Object.assign(shellAuth, { user: null, profile: null, privateClient: null });
    loadRankings();
  });
  await hub.locator('.boards-podium').waitFor();
  await assertPicker();
  assert.equal(await hub.getByText('to see your personal rank.', { exact:false }).count(),0);
  assert.equal(await hub.locator('.boards-personal').count(),0);
  assert.equal(await hub.locator('.boards-picker [data-board-game]').nth(1).getAttribute('data-board-game'),'cities');
  assert.equal(await page.evaluate(()=>window.boardFixture.calls.at(-1).p_country),undefined);
  await hub.getByRole('button', { name:'Daily' }).click();
  await hub.locator('.boards-podium').waitFor();
  await page.evaluate(() => {
    Object.assign(shellAuth, { user: { id:'guest', is_anonymous:true }, privateClient:authClient });
    loadRankings();
  });
  await hub.locator('.boards-podium').waitFor();
  await assertPicker();
  assert.equal(await page.evaluate(()=>Array.from(document.querySelectorAll('[data-board-game]'),a=>a.dataset.boardGame).join()===boardPickerGames(games).map(g=>g.id).join()),true);
  assert.equal(await hub.locator('.boards-personal').count(),0);
  assert.equal(await hub.getByText('to see your personal rank.', { exact:false }).count(),0);
  await page.evaluate(() => {
    Object.assign(shellAuth, { user:window.boardFixture.registeredUser, profile:window.boardFixture.registeredProfile, privateClient:authClient });
    loadRankings();
  });
  await hub.locator('.boards-personal').waitFor();
  await assertPicker();
  await page.evaluate(() => {
    Object.assign(shellAuth, { user: null, profile: null, privateClient: null });
    location.hash = 'rankings/what';
  });
  await hub.getByText('to view this leaderboard.', { exact: false }).waitFor();
  await page.evaluate(() => {
    Object.assign(shellAuth, { user: { id: 'guest', is_anonymous: true }, privateClient: authClient });
    loadRankings();
  });
  await hub.locator('.boards-row').first().waitFor();
  assert.equal(await hub.locator('.boards-own').count(), 0);
  if (screens && engine === 'chromium' && mobile) await page.screenshot({ path: path.join(screens, `what-${width}-${theme}.png`) });
  await page.evaluate(() => { location.hash='rankings/team-colors'; });
  await hub.getByRole('heading', {name:'Team Colors'}).waitFor();
  await checkHeader('day');
  await hub.locator('[data-board-period="all"]').click();
  for (const league of ['NBA','NFL','NHL','MLB','All']) {
    await hub.locator('[data-team-league="'+league+'"]').click();
    await hub.locator('.ranking-completed:not([hidden])').first().waitFor();
    assert.equal(await page.evaluate(()=>boardFixture.calls.at(-1).p_game),
      league==='All'?'team-colors':league.toLowerCase()+'-team-colors');
    assert.ok(await widthFits());
  }
  await hub.locator('[data-board-period="month"]').click();
  await hub.getByText('This period is unavailable', {exact:false}).waitFor();
  await hub.locator('[data-board-period="day"]').click();
  await hub.locator('.boards-podium').waitFor();
  assert.equal(await hub.locator('.ranking-completed:not([hidden])').count(),0);
  assert.deepEqual(exceptions, []);
  await context.close();
  console.log(engine, width, theme, 'PASS');
}

(async () => {
  const engine = process.argv[2] || 'chromium';
  const launch = process.env.DISCO_BROWSER_PATH ? { executablePath: process.env.DISCO_BROWSER_PATH } : {};
  if (screens) await fs.mkdir(screens, { recursive: true });
  const browser = await playwright[engine].launch(launch);
  try {
    for (const width of [320, 1280]) {
      for (const theme of ['light', 'dark']) await test(browser, engine, width, theme);
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
