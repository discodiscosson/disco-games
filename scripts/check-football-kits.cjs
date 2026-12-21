// All network requests are intercepted. The optional local adapter supplies private integration fixtures.
const assert = require('node:assert/strict');
const path = require('node:path');
const playwright = require(process.env.DISCO_PLAYWRIGHT_MODULE || 'playwright');
const engine = process.argv[2] || 'chromium';
const root = path.resolve(__dirname, '..');
const fixture = process.env.DISCO_KITS_FIXTURE;
async function test(browser, width, height, theme) {
  const db = fixture ? require(fixture)() : null;
  const site = db ? 'https://www.disco.games' : 'https://preview.invalid';
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile: width < 600,
    hasTouch: width < 600,
    reducedMotion: 'no-preference',
  });
  await context.addInitScript(
    ({ theme, id }) => {
      localStorage.setItem('disco-games-theme', theme);
      if (id)
        localStorage.setItem(
          'sb-hnsldcynysirhrwahaif-auth-token',
          JSON.stringify({
            user: { id, is_anonymous: theme === 'dark' },
            refresh_token: 'fixture-refresh',
            expires_at: 4102444800,
            access_token: 'fixture',
          }),
        );
      window.copies = 0;
      Object.defineProperty(navigator, 'clipboard', {
        value: { write: async () => window.copies++, writeText: async () => window.copies++ },
      });
      document.execCommand = (cmd) => {
        if (/copy|cut/i.test(cmd)) window.copies++;
        return false;
      };
      document.addEventListener('copy', () => window.copies++);
    },
    { theme, id: db?.id },
  );
  let writes = [],
    errors = [],
    rounds = 0;
  await context.route('**/*', async (r) => {
    const url = new URL(r.request().url());
    if (db && url.hostname.endsWith('.supabase.co')) {
      if (url.pathname === '/auth/v1/user') return r.fulfill({ json: { id: db.id } });
      const name = url.pathname.split('/').pop();
      const json = db.rpc(name, r.request().postDataJSON());
      if (name === 'fk_submit_result') {
        writes.push(json);
        await new Promise((resolve) => setTimeout(resolve, 150));
      }
      if (name === 'fk_filtered_round') rounds++;
      return r.fulfill({ json });
    }
    if (url.origin !== site) return r.abort();
    const file = path.join(
      root,
      url.pathname === '/play/football-kits' ? url.pathname + '/index.html' : url.pathname,
    );
    return r.fulfill({ path: file });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(4500);
  page.on('pageerror', (e) => errors.push(e.message));
  const el = (s) => page.locator(s),
    click = (s) => el(s).click(),
    key = (k) => page.keyboard.press(k);
  const ready = async () => {
    await el('#kits:not([hidden])').waitFor();
    await el('.stadium-skip:enabled').waitFor();
  };
  const shot = async (n) => {
    if (process.env.DISCO_KITS_SHOTS && width <= 390)
      await page.screenshot({
        path: path.join(process.env.DISCO_KITS_SHOTS, engine + '-' + width + '-' + theme + '-' + n + '.png'),
      });
  };
  const layout = () =>
    page.evaluate(() =>
      ['.quiz-card', '.disco-answer', '.disco-keys'].map((sel) => {
        const r = document.querySelector(sel).getBoundingClientRect();
        return [r.x, r.y, r.width, r.height];
      }),
    );
  const colors = () =>
    page.evaluate(() =>
      ['.disco-enter', '.stadium-skip', '#open-filters', '.disco-answer'].map((s) => {
        const c = getComputedStyle(document.querySelector(s));
        return [c.backgroundColor, c.color, c.opacity];
      }),
    );
  await page.goto(site + '/play/football-kits');
  await ready();
  const initial = await layout(),
    palette = await colors();
  assert.ok(
    await page.evaluate(
      () =>
        document.documentElement.scrollHeight <= innerHeight + 1 &&
        document.documentElement.scrollWidth <= innerWidth + 1 &&
        [...document.querySelectorAll('#kits img')].length === 3 &&
        [...document.querySelectorAll('#kits img')].every(
          (i) => i.naturalWidth && i.clientHeight > 50 && getComputedStyle(i).objectFit === 'contain',
        ),
    ),
  );
  await shot('play');
  if (db) {
    assert.ok(
      await el('#kits img').evaluateAll((imgs) => imgs.every((im) => im.src.startsWith('data:image/png;'))),
    );
    await key('a');
    const list = el('.disco-suggestions');
    const names = await list.locator('button:not([hidden])').allTextContents();
    assert.ok(names.length > 3);
    assert.deepEqual(
      names,
      [...names].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' })),
    );
    assert.ok(
      await list.evaluate(
        (n) => n.scrollHeight > n.clientHeight && n.clientHeight === n.firstElementChild.offsetHeight * 3,
      ),
    );
    await shot('list');
    assert.deepEqual(await layout(), initial);
    await page.evaluate((count) => {
      for (let i = 0; i < count; i++)
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    }, names.length);
    assert.equal(await list.locator('.is-selected').innerText(), names.at(-1));
    assert.ok(await list.evaluate((n) => n.scrollTop > 0));
    await key('ArrowUp');
    assert.equal(await list.locator('.is-selected').innerText(), names.at(-2));
    await page.evaluate((count) => {
      for (let i = 0; i < count; i++)
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    }, names.length);
    assert.equal(await list.locator('.is-selected').innerText(), names[0]);
    assert.equal(await list.evaluate((n) => n.scrollTop), 0);
    await key('Backspace');
    assert.deepEqual(await layout(), initial);
  }
  await page.keyboard.type('everton');
  await key('Enter');
  assert.deepEqual(await colors(), palette);
  await el('#stadium-result[open]').waitFor();
  assert.equal(
    await el('#stadium-result').evaluate((n) => getComputedStyle(n).animationName),
    'stadium-sheet-in',
  );
  assert.equal(await el('#stadium-result-title').innerText(), 'Correct!');
  assert.equal(await el('#stadium-next').evaluate((n) => getComputedStyle(n).color), 'rgb(255, 255, 255)');
  assert.equal(await el('#venue').innerText(), 'Hill Dickinson Stadium');
  assert.equal(await el('#result-kits img').count(), 3);
  assert.equal(await el('#points').innerText(), '+1');
  assert.deepEqual(await colors(), palette);
  await page.waitForTimeout(230);
  await shot('correct');
  await click('#stadium-next');
  if (db) {
    await ready();
    assert.deepEqual(await layout(), initial);
    assert.equal(writes[0].current_streak, 1);
    await page.keyboard.type('zzz');
    await key('Enter');
    await el('#stadium-result[open]').waitFor();
    assert.equal(await el('#stadium-result-answer').innerText(), 'Arsenal');
    assert.match(await el('#stadium-result-guess').innerText(), /zzz/);
    assert.equal(writes[1].current_streak, 0);
    await shot('wrong');
    await click('#stadium-next');
    await ready();
    await click('.stadium-skip');
    await ready();
    await key('Enter');
    await ready();
    assert.deepEqual(
      writes.map((x) => [x.status, x.completed]),
      [
        ['correct', 1],
        ['wrong', 1],
        ['skip', 1],
        ['skip', 1],
      ],
    );
    const settings = async () => {
      await click('#open-filters');
      assert.equal(await el('details').evaluate((n) => n.open), false);
    };
    await settings();
    assert.equal(await el('#quiz-show-answers').isChecked(), false);
    await click('#quiz-show-answers');
    await click('#cancel-settings');
    await settings();
    assert.equal(await el('#quiz-show-answers').isChecked(), false);
    await click('#quiz-show-answers');
    await click('#apply-filters');
    await el('.disco-answer:focus').waitFor();
    await page.keyboard.type('zzz');
    await key('Enter');
    await el('#feedback:not(:empty)').waitFor();
    assert.equal(await el('#stadium-result').isVisible(), false);
    await ready();
    assert.equal(await el('#kits img').count(), 1);
    assert.equal(await el('#kits figure').count(), 3);
    await settings();
    await click('summary');
    await click('[value="Premier League"]');
    await shot('filters');
    assert.equal(await el('#clubs').count(), 0);
    await click('#apply-filters');
    await ready();
    await page.keyboard.type('chel');
    await click('[data-suggestion="0"]');
    await el('#stadium-result[open]').waitFor();
    assert.equal(writes.at(-1).answer, 'Chelsea');
    assert.equal(writes.at(-1).completed, 2);
    await click('#stadium-next');
    await el('#gate:not([hidden])').waitFor();
    await settings();
    await click('summary');
    await click('#reset-filters');
    await click('#apply-filters');
    await ready();
    assert.deepEqual(await layout(), initial);
  }
  assert.equal(await page.evaluate(() => window.copies), 0);
  assert.deepEqual(errors, []);
  console.log(engine, width, theme, db ? 'RPC' : 'preview', 'PASS', rounds, initial[2][1]);
  await context.close();
}
(async () => {
  const browser = await playwright[engine].launch(
    process.env.DISCO_BROWSER_PATH ? { executablePath: process.env.DISCO_BROWSER_PATH } : {},
  );
  try {
    for (const [w, h] of [
      [320, 568],
      [390, 844],
      [1024, 768],
      [1280, 920],
    ])
      for (const theme of ['light', 'dark']) await test(browser, w, h, theme);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
