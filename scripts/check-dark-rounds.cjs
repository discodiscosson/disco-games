/* Run with Playwright available. All network requests are intercepted locally. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const playwright = require(process.env.DISCO_PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '..');
const { rewrites } = require('../vercel.json');
const origin = 'https://www.disco.games';
const user = { id: '00000000-0000-4000-8000-000000000001', is_anonymous: false };
const session = { user, access_token: 'fixture', refresh_token: 'fixture', expires_at: 4102444800 };
const mime = { '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' };

async function contrast(locator, minimum = 4.5) {
  await locator.waitFor({ state: 'visible' });
  const result = await locator.evaluate(element => {
    const channels = color => color.match(/[\d.]+/g).map(Number);
    const luminance = color => channels(color).slice(0, 3).map(n => n / 255)
      .map(n => n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4)
      .reduce((sum, n, index) => sum + n * [0.2126, 0.7152, 0.0722][index], 0);
    const foreground = getComputedStyle(element).color;
    let background;
    for (let node = element; node; node = node.parentElement) {
      const color = getComputedStyle(node).backgroundColor;
      if (channels(color).length === 3 || channels(color)[3] === 1) {
        background = color;
        break;
      }
    }
    const [dark, light] = [foreground, background].map(luminance).sort((a, b) => a - b);
    return { ratio: (light + 0.05) / (dark + 0.05), foreground, background, label: element.textContent.trim() };
  });
  assert.ok(result.ratio >= minimum, JSON.stringify(result));
  return result;
}

const tournaments = { football: 'world-cup', hockey: 'nhl', basketball: 'nba' };
const flags = ['France', 'Italy', 'Japan'];
const results = [['hit', 'near', 'miss', 'miss', 'miss'], Array(5).fill('hit')];
function fixture() {
  let picks = 0;
  let perfect = false;
  let guesses = 0;
  let flagOutcome = 'wrong';
  let solvedFlag;
  return (url, body) => {
    if (url.pathname === '/auth/v1/user') return user;
    if (url.pathname === '/rest/v1/flag_completed') return url.searchParams.has('flag_id') && solvedFlag ? [{ flag_id: solvedFlag }] : [];
    const key = url.pathname.split('/').at(-1);
    if (/^(fpo|hpo|bpo)_/.test(key)) {
      const sport = { fpo: 'football', hpo: 'hockey', bpo: 'basketball' }[key.split('_')[0]];
      const edition = { id: 'edition', tournament: tournaments[sport], season: '2024', title: 'Fixture Cup', maximum: 3 };
      if (key.endsWith('_menu')) return { perfect: 0, editions: [edition] };
      if (key.endsWith('_start')) picks = 0;
      if (key.endsWith('_choose')) {
        picks++;
        perfect = picks === 3 && body.p_slot === 1;
      }
      return {
        ...edition, id: 'run', step: picks, points: perfect ? 3 : 2, saved_best: perfect ? 3 : 2, finished: picks === 3,
        matches: [
          { stage: 'Semi-finals', teams: ['Alpha', 'Bravo'], choice: picks > 0 ? 'Alpha' : null, slots: ['Alpha', 'Bravo'] },
          { stage: 'Semi-finals', teams: ['Charlie', 'Delta'], choice: picks > 1 ? 'Charlie' : null, slots: ['Charlie', 'Delta'] },
          { stage: 'Final', teams: [picks > 0 ? 'Alpha' : null, picks > 1 ? 'Charlie' : null], slots: [0, 1] }
        ]
      };
    }
    switch (key) {
      case 'get_flag_list': return flags.map(id => ({ id, category: 'countries', continent: 'Europe' }));
      case 'all_flag_names': return flags;
      case 'get_flag_svg': return '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="40"><rect width="60" height="40" fill="#397daa"/></svg>';
      case 'get_my_flag_rewards': return {};
      case 'quiz_deck_next': return { id: body.p_ids.find(id => id !== body.p_previous) };
      case 'flag_album': {
        if (body.p_action === 'state') return {missed:[]};
        if (body.p_action === 'start') return {streak:0};
        const status = flagOutcome;
        if (status === 'correct') solvedFlag = body.p_flag_id;
        flagOutcome = status === 'wrong' ? 'correct' : 'timeout';
        return { status, display_name: body.p_flag_id, streak: status==='correct'?1:0 };
      }
    }
    if (!/^mumla_(?:eng_)?/.test(key)) return undefined;
    if (key.endsWith('_puzzle_day')) { guesses = 0; return { available: true, day: new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm' }).format(new Date()), number: 10 }; }
    if (key.endsWith('_my_play')) return { guesses: ['skala', 'stark'].slice(0, guesses), results: results.slice(0, guesses), done: guesses === 2, won: guesses === 2 };
    if (key.endsWith('_check_guess')) return { status: 'ok', result: results[guesses++] };
    if (key.endsWith('_word_details')) return { word: 'stark', word_class: 'adj', forklaring_sv: 'Som har stor kraft.', definition: 'Having great strength.', example: 'Hon är stark.' };
    return undefined;
  };
}

async function serve(route, rpc) {
  const url = new URL(route.request().url());
  if (url.hostname.endsWith('.supabase.co')) {
    const data = rpc(url, route.request().postDataJSON() || {});
    return data === undefined ? route.fulfill({ status: 501 }) : route.fulfill({ json: data });
  }
  if (url.origin !== origin) return route.abort();
  const pathname = rewrites.find(rule => rule.source === url.pathname)?.destination ?? url.pathname;
  for (const candidate of [pathname, pathname + '.html', pathname.replace(/\/$/, '') + '/index.html']) {
    const file = path.join(root, candidate);
    const ext = path.extname(file);
    try {
      if (!(await fs.stat(file)).isFile()) continue;
      return route.fulfill({ path: file, contentType: mime[ext] || 'text/html' });
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  return route.fulfill({ status: 404 });
}

async function playoffs(page) {
  for (const sport of Object.keys(tournaments)) {
    await page.goto(origin + '/play/' + sport + '-play-offs');
    await page.locator('.tournament-tile').click();
    await page.locator('.season-tile').click();
    await contrast(page.locator('.feed-match[data-state="current"] .team-name').first());
    await page.locator('.feed-match[data-state="current"] .feed-team').first().click();
    const picked = page.locator('.feed-match[data-state="played"] .feed-team.picked');
    const ink = await contrast(picked.locator('.team-name'));
    assert.equal(ink.background, 'rgb(215, 250, 84)');
    assert.equal(ink.foreground, 'rgb(23, 19, 31)');
    await page.locator('#tree-tab').click();
    await contrast(page.locator('.bracket-slot.picked'));
    await page.locator('#pick-tab').click();
    await page.locator('.feed-team[data-step="1"][data-slot="0"][aria-disabled="false"]').click();
    await page.locator('.feed-team[data-step="2"][data-slot="0"][aria-disabled="false"]').click();
    await contrast(page.locator('#result-score'));
    await contrast(page.locator('#result-percent'));
    await contrast(page.locator('#result-stats dt').first());
    assert.equal(await page.locator('#result-progress').getAttribute('value'), '2');
    if (sport === 'football') {
      await page.locator('#again').click();
      for (const [step, slot] of [[0, 0], [1, 0], [2, 1]]) {
        await page.locator('.feed-team[data-step="' + step + '"][data-slot="' + slot + '"][aria-disabled="false"]').click();
      }
      const perfect = await contrast(page.locator('.perfect-result #result-score'));
      assert.equal(perfect.background, 'rgb(215, 250, 84)');
      assert.equal(await page.locator('#result-progress').getAttribute('value'), '3');
    }
  }
}

async function flagQuiz(page) {
  await page.goto(origin + '/play/flags');
  const enter = page.locator('.disco-enter');
  const result = page.locator('#capital-result-title');
  await page.locator('#album .album-hero button').first().click();
  const enterGuess = async () => {
    for (const letter of 'FRANCE') await page.locator('[data-key="' + letter + '"]').click();
  };
  await page.locator('#flag').waitFor();
  await contrast(page.locator('.disco-answer-value'));
  await contrast(page.locator('.disco-key-row button').first());
  await contrast(enter);
  await enter.evaluate(el => el.classList.add('is-pressed'));
  await contrast(enter);
  await enter.evaluate(el => el.classList.remove('is-pressed'));
  await page.locator('#open-filters').click();
  const dialog = page.locator('#filters[open]');
  await contrast(dialog.locator('h2'));
  await contrast(dialog.locator('#cancel-settings'));
  await dialog.locator('#cancel-settings').click();
  for (const label of ['Incorrect', 'Correct']) {
    await enterGuess();
    await contrast(page.locator('.disco-suggestions button:visible').first());
    await enter.click();
    await result.getByText(label, { exact: true }).waitFor();
    await contrast(result);
    await contrast(page.locator('#capital-next'));
    await page.locator('#capital-next').click();
    await result.waitFor({state:'hidden'});
  }
  await enterGuess();
  await enter.click();
  await page.getByText('Could not confirm your answer. Reload this flag.', { exact: true }).waitFor();
  await contrast(page.locator('#feedback'));
}

async function mumla(page) {
  for (const game of ['mumla', 'mumla-eng']) {
    await page.goto(origin + '/play/' + game);
    const enter = page.locator('.disco-enter');
    await contrast(enter);
    await page.keyboard.type('skala');
    await page.keyboard.press('Enter');
    for (const score of ['hit', 'near', 'miss']) {
      const attribute = '[data-score="' + score + '"]';
      await contrast(page.locator('.tile' + attribute).first());
      await contrast(page.locator('.mumla-keys button' + attribute).first());
    }
    await page.keyboard.type('stark');
    await page.keyboard.press('Enter');
    await contrast(page.locator('#panel[open] h2'));
    await contrast(page.locator('#panel .word-example strong').first());
  }
}

async function gameFixtures(page) {
  const games = ['flags', 'airports', 'careers', 'capitals', 'football-stadiums', 'what', 'va'];
  for (const game of games) {
    await page.goto(origin + '/play/' + game);
    const markup = game === 'what' || game === 'va'
      ? '<button class="choice" data-result="correct"><b class="choice-letter">A</b><span>Correct choice</span></button><button class="choice" data-result="wrong"><span>Incorrect choice</span></button>'
      : '<div class="disco-keyboard" id="keyboard"><div class="disco-answer" data-result="timeout"><span class="disco-answer-value">Typed answer</span><span class="' +
        (['capitals', 'football-stadiums'].includes(game) ? 'disco-verdict' : 'disco-answer-result') +
        '">Time’s up</span></div></div><progress id="timer" value="8" max="20"></progress>';
    await page.locator('main.game').evaluate((main, markup) => {
      const fixture = document.createElement('section');
      fixture.id = 'round-fixture';
      fixture.innerHTML = markup;
      main.prepend(fixture);
    }, markup);
    const fixture = page.locator('#round-fixture');
    if (game === 'what' || game === 'va') {
      await contrast(fixture.locator('.choice-letter'));
      await contrast(fixture.locator('[data-result="correct"] span'));
      await contrast(fixture.locator('[data-result="wrong"] span'));
    } else {
      const field = fixture.locator('.disco-answer');
      await contrast(field.locator('.disco-answer-value'));
      const label = field.locator('span').last();
      await contrast(label);
      for (const state of ['correct', 'wrong', ...(game === 'football-stadiums' ? ['shared'] : [])]) {
        await field.evaluate((element, state) => { element.dataset.result = state; }, state);
        await contrast(label);
      }
      const timer = await fixture.locator('progress').evaluate(el => ({
        track: getComputedStyle(el).backgroundColor, value: el.value, max: el.max
      }));
      assert.deepEqual(timer, { track: 'rgb(66, 67, 82)', value: 8, max: 20 });
    }
  }
}

async function shellStates(page) {
  await page.goto(origin + '/#rankings');
  await page.evaluate(() => {
    const entries = Array.from({ length: 4 }, (_, index) => ({
      pos: index + 1, score: 148 - index, username: 'Player ' + (index + 1), country_code: 'SE',
      profile_id: String(index + 1).padStart(32, '0')
    }));
    const ranked = entries.map(rankingEntry);
    rankingRequest?.abort();
    document.getElementById('ranking-results').innerHTML =
      boardPodium(ranked, false) + '<ol class="boards-list">' +
      boardRow(ranked[3], { gameId: 'overall', leader: ranked[0], showAwards: false }) + '</ol>';
  });
  const link = page.locator('.boards-place .ranking-player-link').first();
  await contrast(link);
  if (await page.evaluate(() => matchMedia('(hover: hover)').matches)) {
    await link.hover();
    await contrast(link);
  }
  await contrast(page.locator('.boards-step').first());
  await contrast(page.locator('.boards-row .boards-country').first());
  await page.goto(origin + '/#profile');
  await page.evaluate(() => {
    const panel = document.querySelector('.profile-redesign');
    panel.innerHTML = profileActivityMarkup();
    const dates = profileDates();
    paintProfileCalendar(panel, [dates[20]], dates, dates[14]);
  });
  for (const state of ['idle', 'played', 'unknown']) {
    await page.locator('.profile-calendar-grid [data-state="' + state + '"]').first().waitFor();
    await contrast(page.locator('.profile-calendar-legend span').first());
  }
}

module.exports = { serve, contrast, session, origin };
if (require.main === module) (async () => {
  const engine = process.argv[2] || 'chromium';
  const launch = process.env.DISCO_BROWSER_PATH ? { executablePath: process.env.DISCO_BROWSER_PATH } : {};
  const browser = await playwright[engine].launch(launch);
  try {
    for (const width of [390, 1280]) {
      const context = await browser.newContext({
        viewport: { width, height: 844 }, isMobile: width === 390, hasTouch: width === 390,
        reducedMotion: 'reduce', ...(width === 390 && engine === 'webkit' ? { userAgent: playwright.devices['iPhone 14'].userAgent } : {})
      });
      await context.addInitScript(() => localStorage.setItem('disco-games-theme', 'dark'));
      await context.addCookies([{
        name: 'sb-hnsldcynysirhrwahaif-auth-token.0', value: encodeURIComponent(JSON.stringify(session)),
        domain: '.disco.games', path: '/', secure: true
      }]);
      const rpc = fixture();
      await context.route('**/*', route => serve(route, rpc));
      const page = await context.newPage();
      page.setDefaultTimeout(5000);
      for (const run of [playoffs, flagQuiz, mumla, gameFixtures, shellStates]) {
        if (process.argv.includes("--mumla-only") && run !== mumla) continue;
        if (process.argv.includes('--flags-only') && run !== flagQuiz) continue;
        await run(page);
        console.log(engine, width, run.name, 'PASS');
      }
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
