// The preview uses the existing Career fixtures. Intercept every request, including authentication.
const assert = require('node:assert/strict');
const path = require('node:path');
const playwright = require(process.env.DISCO_PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '..');
const engine = process.argv[2] || 'chromium';
const live = Boolean(process.env.DISCO_CAREER_FIXTURE);
const site = live ? 'https://www.disco.games' : 'https://preview.invalid';

async function run(browser, width, height, theme) {
  const { players, leagues } = await import('../play/guess-the-career/fixtures.js');
  const db = live ? require(process.env.DISCO_CAREER_FIXTURE)(players) : null;
  const context = await browser.newContext({
    serviceWorkers: 'block',
    viewport: { width, height },
    isMobile: width < 600,
    hasTouch: width < 600,
    reducedMotion: theme === 'light' ? 'no-preference' : 'reduce',
  });
  await context.addInitScript(
    ({ theme, user }) => {
      localStorage.setItem('disco-games-theme', theme);
      if (user)
        localStorage.setItem(
          'sb-hnsldcynysirhrwahaif-auth-token',
          JSON.stringify({
            access_token: 'fixture',
            expires_at: Date.now() / 1000 + 3600,
            user,
          }),
        );
    },
    { theme, user: db && { id: db.id, is_anonymous: width === 320 } },
  );
  const failures = [];
  await context.route('**/*', async (route) => {
    const req = route.request(),
      url = new URL(req.url());
    if (url.origin === site) {
      const file = url.pathname === '/play/careers' ? url.pathname + '/index.html' : url.pathname;
      return route.fulfill({ path: path.join(root, file) });
    }
    if (!db) return route.abort();
    const endpoint = url.pathname.split('/').pop();
    switch (endpoint) {
      case 'user':
        return route.fulfill({ json: { id: db.id, is_anonymous: width === 320 } });
      case 'players':
        return route.fulfill({
          json: Number(url.searchParams.get('offset'))
            ? []
            : players.map((p, i) => ({
                id: String(i),
                club_id: p.club,
                club_name: p.club,
                league_id: ['epl', 'laliga', 'seriea', 'bundesliga', 'ligue1', 'allsvenskan'][
                  leagues.findIndex(([, clubs]) => clubs.includes(p.club))
                ],
                rows: p.rows.map((r, j) => [r.years, j === 1 ? '→ ' + r.team : r.team, r.apps, r.goals]),
              })),
        });
      case 'all_player_names':
        return route.fulfill({ json: players.map((p) => p.name) });
      case 'profiles':
        return route.fulfill({ json: [db.stats()] });
      case 'completed_players':
        return route.fulfill({ json: db.completed(url.searchParams) });
      case 'start_round':
        db.start(req.postDataJSON());
        return route.fulfill({ status: 204 });
      case 'submit_guess':
        return route.fulfill({ json: db.submit(req.postDataJSON()) });
      case 'quiz_deck_next':
        return route.fulfill({ json: db.deck(req.postDataJSON()) });
      default:
        failures.push(endpoint);
        return route.abort();
    }
  });
  const page = await context.newPage();
  page.setDefaultTimeout(4500);
  page.on('pageerror', (err) => failures.push(err.message));
  const el = (sel) => page.locator(sel),
    press = (k) => page.keyboard.press(k);
  const ready = () => el('#career-skip:enabled').waitFor();
  const shot = async (label) => {
    if (process.env.DISCO_CAREER_SHOTS)
      await page.screenshot({
        path: path.join(process.env.DISCO_CAREER_SHOTS, engine + '-' + width + '-' + label + '.png'),
      });
  };
  await page.goto(site + '/play/careers');
  await ready();
  const header = await page.evaluate(() => {
    const rect = (selector) => document.querySelector(selector).getBoundingClientRect().toJSON();
    return {
      back: rect('.game-header .back'),
      title: rect('.game-header h1'),
      metrics: rect('.game-header #metrics'),
      progress: rect('.game-header #career-progress'),
      settings: rect('.game-header #open-filters'),
    };
  });
  const controlSize = width <= 360 ? 38 : 44;
  assert.equal(header.back.width, controlSize);
  assert.equal(header.settings.width, controlSize);
  assert.ok(Math.abs(header.back.top - header.settings.top) <= 1);
  assert.ok(header.back.right <= header.title.left);
  assert.ok(header.title.right <= header.metrics.left + 1);
  assert.ok(header.metrics.right <= header.settings.left + 1);
  assert.ok(header.progress.top >= header.title.bottom - 1);
  assert.ok(Math.abs(header.progress.left - header.title.left) <= 1);
  assert.ok(Math.abs(header.progress.right - header.metrics.right) <= 1);
  assert.equal(header.progress.height, 7);
  const measure = () =>
    page.evaluate(() => {
      const rect = (sel) => document.querySelector(sel).getBoundingClientRect();
      return [
        rect('.career-card').height,
        rect('.disco-answer').top,
        rect('.disco-keys').top,
        rect('.disco-keys').bottom,
      ];
    });
  const expected = await measure();
  const stable = async () => {
    assert.deepEqual(await measure(), expected);
    assert.ok(
      expected[3] <= height + 1 &&
        (await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth && window.scrollY === 0,
        )),
    );
  };
  const settings = async () => {
    await el('#open-filters').click();
    await el('#filters[open]').waitFor();
  };
  const next = async () => {
    await el('#career-next').click();
    await ready();
    await stable();
  };
  const filter = async () => {
    await settings();
    await el('#quiz-filter-disclosure summary').click();
    await el('#reset-filters').click();
    assert.equal(await el('[data-club]').count(), 0);
    await el('[data-league][value="seriea"]').check();
    await el('#apply-filters').click();
    await ready();
    await stable();
  };
  const pick = async (index) => {
    const name = players[db ? db.current() : index].name;
    const search = name
      .split(' ')
      .pop()
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .replace('ø', 'o')
      .slice(0, 1);
    await page.keyboard.type(search);
    if (!(await el('#career-suggestions').getByText(name, { exact: true }).count())) {
      await press('Backspace');
      await page.keyboard.type(name.split(' ')[1].slice(0, 2).normalize('NFD').replace(/\p{M}/gu, ''));
    }
    await el('#career-suggestions').getByText(name, { exact: true }).click();
    await el('#career-result[open]').waitFor();
    assert.equal(await el('#career-result-name').innerText(), name);
    assert.equal(await el('#career-result-title').innerText(), 'Correct!');
  };
  await stable();
  await shot('start');
  await page.keyboard.type('alex');
  const { createSuggestions } = await import('../play/shared/suggestions.js');
  const expectedMatches = createSuggestions(players.map(p => p.name))('alex');
  assert.ok(expectedMatches.length >= 3);
  assert.deepEqual(await el('#career-suggestions button:not([hidden])').allTextContents(), expectedMatches);
  await page.keyboard.press('Escape');
  for (let i = 0; i < 4; i++) await press('Backspace');
  const search = createSuggestions(players.map(p => p.name));
  const broad = [...'abcdefghijklmnopqrstuvwxyz'].find(letter => search(letter).length > 3);
  assert.ok(broad, 'Fixture must have more than three matching names');
  await page.keyboard.type(broad);
  assert.deepEqual(await el('#career-suggestions button:not([hidden])').allTextContents(), search(broad));
  const list = el('#career-suggestions .disco-suggestions');
  assert.ok(await list.evaluate(n => n.scrollHeight > n.clientHeight));
  await list.evaluate(n => { n.scrollTop = n.scrollHeight; });
  assert.ok(await list.evaluate(n => n.scrollTop > 0));
  await press('Backspace');
  await page.keyboard.type(broad);
  assert.equal(await list.evaluate(n => n.scrollTop), 0);
  for (let i = 0; i < 4; i++) await press('ArrowDown');
  assert.equal(await el('#career-suggestions button.is-selected').innerText(), search(broad)[3]);
  assert.ok(await list.evaluate(n => n.scrollTop > 0));
  await stable();
  await press('Backspace');
  await page.keyboard.type('alex');
  await stable();
  assert.ok(await page.evaluate(() => {
    const list = document.querySelector('#career-suggestions').getBoundingClientRect();
    const answer = document.querySelector('.disco-answer').getBoundingClientRect();
    return !document.querySelector('.career-card').contains(document.querySelector('#career-suggestions')) &&
      Math.abs(list.bottom - answer.top) <= 12 && Math.abs(list.left - answer.left) <= 1;
  }), 'Suggestions must be anchored directly above the answer, outside the card');
  await shot('suggestions');
  await el('[data-key="Backspace"]').click();
  await stable();
  for (let i = 0; i < 3; i++) await press('Backspace');
  await pick(0);
  assert.match(await el('#career-streak').textContent(), /1$/);
  assert.equal(await el('#career-progress').evaluate((n) => n.value), 1);
  assert.equal(
    await el('#career-result').evaluate((n) => getComputedStyle(n).animationName),
    theme === 'light' ? 'career-sheet-in' : 'none',
  );
  await press('Escape');
  assert.ok(await el('#career-result').isVisible());
  await next();
  await pick(1);
  assert.match(await el('#career-streak').textContent(), /2$/);
  await next();
  await page.keyboard.type('xyz');
  await press('Enter');
  await el('#career-result[open]').waitFor();
  assert.equal(await el('#career-result-title').innerText(), 'Not quite');
  assert.match(await el('#career-result-guess').innerText(), /xyz/i);
  assert.equal(await el('#career-streak').textContent(), '');
  await page.waitForTimeout(540);
  assert.ok(await el('#career-result').isVisible());
  await shot('wrong');
  await next();
  await pick(3);
  await next();
  if (!db) {
    assert.equal(await el('#career-rows tr').count(), 20);
    assert.equal(await el('#career-rows tr:last-child.career-latest').count(), 1);
    // On large screens all 20 rows can fit. Check natural layout first, then
    // constrain only the fixture viewport to exercise scrolling and reset.
    const fits = await el('#career-stage').evaluate(n => n.scrollHeight === n.clientHeight);
    if (fits) {
      assert.ok(width >= 600, 'Twenty rows should overflow on the tested phones');
      assert.ok(await el('#career-stage').evaluate(n =>
        n.querySelector('tbody tr:last-child').getBoundingClientRect().bottom <= n.getBoundingClientRect().bottom + 1));
      await el('#career-stage').evaluate(n => { n.style.maxHeight = '240px'; });
    }
    assert.ok(
      await el('#career-stage').evaluate((n) => {
        n.scrollTop = n.scrollHeight;
        return n.scrollTop > 0;
      }),
    );
    await stable();
    await shot('long');
  }
  await el('#career-skip').click();
  await ready();
  await stable();
  assert.equal(await el('#career-streak').textContent(), '');
  assert.equal(await el('#career-stage').evaluate((n) => n.scrollTop), 0);
  if (!db) await el('#career-stage').evaluate(n => n.style.removeProperty('max-height'));
  assert.equal(await el('#career-progress').evaluate((n) => n.value), 3);
  await press('Enter');
  await ready();
  await stable();
  if (db) assert.equal(db.skips(), 2);
  await settings();
  assert.equal(await el('#quiz-show-answers').isChecked(), false);
  await el('#quiz-show-answers').check();
  await el('#apply-filters').click();
  await page.keyboard.type('xyz');
  await press('Enter');
  await el('.disco-answer[data-result=wrong]').waitFor();
  const since = Date.now();
  assert.equal(await el('#career-result').isVisible(), false);
  await ready();
  assert.ok(Date.now() - since >= 380);
  await stable();
  await pick(7);
  await next();
  await filter();
  await settings();
  await el('#quiz-filter-disclosure summary').click();
  await el('#reset-filters').click();
  await el('#cancel-settings').click();
  assert.equal(await el('[data-league][value="seriea"]').isChecked(), true);
  await filter();
  assert.ok(
    await el('#career-rows tr:last-child')
      .innerText()
      .then((s) => /Atalanta|Bologna/.test(s)),
  );
  await settings();
  await el('#quiz-filter-disclosure summary').click();
  await el('#reset-filters').click();
  await el('#apply-filters').click();
  await ready();
  await page.reload();
  await ready();
  await stable();
  await settings();
  assert.equal(await el('#quiz-show-answers').isChecked(), true);
  assert.deepEqual(failures, []);
  console.log(engine, width, theme, live ? 'RPC' : 'preview', 'PASS', expected);
  await context.close();
}
(async () => {
  const browser = await playwright[engine].launch(
    process.env.DISCO_BROWSER_PATH ? { executablePath: process.env.DISCO_BROWSER_PATH } : {},
  );
  try {
    for (const args of [
      [390, 844, 'light'],
      [320, 568, 'dark'],
      [1280, 920, 'dark'],
      [1024, 768, 'light'],
    ])
      await run(browser, ...args);
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
