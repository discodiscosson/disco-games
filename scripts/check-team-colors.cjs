// Intercept every request, including authentication. No remote scores.
const assert = require('node:assert/strict');
const path = require('node:path');
const playwright = require(process.env.DISCO_PLAYWRIGHT_MODULE || 'playwright');
const origin = 'https://www.disco.games';
const totals = { NBA: 30, NFL: 32, NHL: 32, MLB: 30 };
const root = path.resolve(__dirname, '..');
function synthetic() {
  const counts = { NBA: 15, NFL: 6, NHL: 20, MLB: 20 };
  let active,
    streak = 0,
    id = 0;
  return {
    answer: () => 'Sample 1',
    rpc(name, { p_league: l, p_guess: g }) {
      if (name === 'tc_all_names')
        return Array.from({ length: totals[l] }, (_, i) => ({ label: 'Sample ' + i, search: 'Sample ' + i }));
      if (l !== active) {
        active = l;
        streak = 0;
      }
      const base = () => ({
        completed: counts[l],
        total: totals[l],
        overall_completed: Object.values(counts).reduce((a, b) => a + b),
        overall_total: 124,
        current_streak: streak,
        best_streak: 12,
        conference: 'Eastern',
        division: 'Central',
      });
      const colors = ['#ffffff', '#121212', '#339966', '#123456', '#998877'];
      if (name === 'tc_start_round')
        return {
          ...base(),
          round_id: String(++id),
          colors,
          color_names: ['White', 'Black', 'Green', 'Navy blue', 'Silver'],
        };
      assert.equal(name, 'tc_submit_guess');
      if (g === 'new york') return { ...base(), status: 'ambiguous' };
      const correct = g?.toLowerCase() === 'sample 1';
      streak = correct ? streak + 1 : 0;
      if (correct) counts[l]++;
      return {
        ...base(),
        status: correct ? 'correct' : g ? 'wrong' : 'skip',
        answer: 'Sample 1',
        color_names: 'White, Black, Green, Navy blue, Silver',
      };
    },
  };
}
async function run(browser, width, height, theme, guest) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
  const db = process.env.DISCO_LOCAL_TC_FIXTURE
    ? require(process.env.DISCO_LOCAL_TC_FIXTURE)(guest)
    : synthetic();
  const user = { id: 'fixture', is_anonymous: guest };
  const session = {
    user,
    access_token: 'fixture',
    refresh_token: 'fixture',
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
  };
  await context.addInitScript(
    ({ theme, session }) => {
      localStorage.setItem('disco-games-theme', theme);
      if (!session.user.is_anonymous)
        localStorage.setItem('sb-hnsldcynysirhrwahaif-auth-token', JSON.stringify(session));
      else
        window.turnstile = {
          render(_, options) {
            setTimeout(() => options.callback('fixture'), 10);
            return 1;
          },
          remove() {},
        };
    },
    { theme, session },
  );
  let last,
    submitted = [];
  await context.route('**/*', async (r) => {
    const req = r.request(),
      url = new URL(req.url());
    if (url.origin === origin) {
      const file = url.pathname === '/play/team-colors' ? 'play/team-colors/index.html' : url.pathname;
      return r.fulfill({ path: path.join(root, file) });
    }
    if (url.pathname === '/auth/v1/user') return r.fulfill({ json: user });
    if (url.pathname === '/auth/v1/signup') return r.fulfill({ json: session });
    if (!url.pathname.startsWith('/rest/v1/rpc/tc_')) return r.abort();
    const name = url.pathname.split('/').pop(),
      body = req.postDataJSON();
    if (name === 'tc_submit_guess') submitted.push(body.p_guess);
    const json = db.rpc(name, body);
    if (name === 'tc_start_round') last = json;
    return r.fulfill({ json });
  });
  const p = await context.newPage(),
    error = [];
  p.on('pageerror', (e) => error.push(e.message));
  p.setDefaultTimeout(4500);
  const el = (s) => p.locator(s),
    key = (k) => p.keyboard.press(k),
    type = (v) => p.keyboard.type(v),
    ready = () => el('#team-skip:enabled').waitFor();
  const next = async () => {
    await el('#team-next').click();
    await ready();
  };
  const submit = async (v) => {
    await type(v);
    await key('Enter');
  };
  const tab = async (l) => {
    await el('button[data-league=' + l + ']').click();
    await p.waitForURL(origin + '/play/team-colors?league=' + l.toLowerCase());
    await ready();
  };
  await p.goto(origin + '/play/team-colors?league=nfl');
  if (guest) await el('#guest').click();
  await ready();
  assert.equal(await el('#team-leagues button').count(), 4);
  assert.equal(await el('link[rel=icon][type="image/svg+xml"]').count(), 1);
  assert.equal(await el('#team-overall').count(), 0);
  assert.equal(await el('#metrics').innerText(), 'NFL · ' + last.completed + ' / 32');
  assert.equal(await el('#team-progress').evaluate(n => n.value), last.completed);
  assert.equal(await el('.team-color-chip').count(), last.colors.length);
  const box = await el('#keys').boundingBox();
  assert.ok(
    box.y + box.height <= height + 1 &&
      (await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)),
  );
  if (process.env.DISCO_TEAM_SHOTS)
    await p.screenshot({ path: path.join(process.env.DISCO_TEAM_SHOTS, 'team' + width + '.png') });
  await type('s');
  const suggestions = el('.disco-suggestions');
  assert.ok(await suggestions.evaluate((e) => e.clientHeight <= 98 && e.scrollHeight > e.clientHeight));
  assert.deepEqual(await el('#keys').boundingBox(), box);
  await key('Backspace');
  await submit('new york');
  await el('#verdict').getByText('Choose a team').waitFor();
  const previous = last;
  await p.reload();
  await ready();
  if (process.env.DISCO_LOCAL_TC_FIXTURE) assert.equal(last.round_id, previous.round_id);
  const correct = db.answer();
  await submit(correct);
  await el('#team-result[open]').waitFor();
  assert.equal(await el('#team-result-name').innerText(), correct);
  assert.equal(await el('#team-result-title').innerText(), 'Correct!');
  assert.equal(await el('#result-colors .team-color-chip').count(), last.colors.length);
  if (process.env.DISCO_TEAM_SHOTS)
    await p.screenshot({ path: path.join(process.env.DISCO_TEAM_SHOTS, 'correct' + width + '.png') });
  await key('Escape');
  assert.ok(await el('#team-result').isVisible());
  await next();
  assert.ok(last.current_streak > 0);
  await tab('NBA');
  await tab('NFL');
  assert.equal(last.current_streak, 0);
  await submit('xxxx');
  await el('#team-result[open]').waitFor();
  assert.match(await el('#team-result-guess').innerText(), /xxxx/);
  await next();
  await key('Enter');
  await ready();
  assert.equal(submitted.at(-1), null);
  await el('#team-skip').click();
  await ready();
  assert.equal(submitted.at(-1), null);
  await tab('MLB');
  await tab('NHL');
  await el('#open-settings').click();
  assert.equal(await el('#quiz-show-answers').isChecked(), false);
  await el('#quiz-show-answers').click();
  await el('#close-settings').click();
  await submit('zzzz');
  await el('#verdict').getByText('Incorrect').waitFor();
  const time = Date.now();
  await ready();
  assert.ok(Date.now() - time >= 400);
  assert.equal(await el('#team-result').isVisible(), false);
  const label = db.answer();
  await type(label.replaceAll('.', ''));
  await suggestions.getByText(label, { exact: true }).click();
  await el('#team-result[open]').waitFor();
  assert.equal(await el('#team-result-name').innerText(), label);
  assert.equal(await el('#team-result-title').innerText(), 'Correct!');
  if (!process.env.DISCO_LOCAL_TC_FIXTURE) {
    for (const n of [61, 124]) {
      await p.route('**/rpc/tc_start_round', (r) =>
        r.fulfill({
          json: {
            done: true,
            current_streak: 0,
            best_streak: 12,
            completed: 32,
            total: 32,
            overall_completed: n,
            overall_total: 124,
          },
        }),
      );
      await p.reload();
      await el('#intro-title')
        .getByText(n === 124 ? 'Team Colors completed!' : 'NHL completed!', { exact: true })
        .waitFor();
      assert.equal(await el('#team-skip').isDisabled(), true);
    }
  }
  assert.deepEqual(error, []);
  await context.close();
  console.log(width, theme, guest ? 'guest' : 'registered', 'PASS');
}
(async () => {
  const browser = await playwright[process.argv[2] || 'chromium'].launch(
    process.env.DISCO_BROWSER_PATH ? { executablePath: process.env.DISCO_BROWSER_PATH } : {},
  );
  try {
    for (const dims of [
      [390, 844, 'light', false],
      [320, 667, 'dark', true],
      [1280, 920, 'dark', false],
      [1024, 768, 'light', true],
    ])
      await run(browser, ...dims);
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
