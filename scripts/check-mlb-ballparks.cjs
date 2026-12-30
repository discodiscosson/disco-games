// All network requests are intercepted. The optional local adapter supplies private integration fixtures.
const assert = require('node:assert/strict');
const path = require('node:path');
const playwright = require(process.env.DISCO_PLAYWRIGHT_MODULE || 'playwright');
const engine = process.argv[2] || 'chromium';
const root = path.resolve(__dirname, '..');
const fixture = process.env.DISCO_BALLPARKS_FIXTURE;
// Public tests only use invented names and a schematic. A local adapter can run the same suite against PostgreSQL.
function mockGame() {
  const image = 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path fill="green" d="M0 25Q50 -20 100 25L50 95Z"/></svg>').toString('base64');
  const expected = { label:'Sample Park', team:'Sample Team', city:'Sample City', opened:2001, capacity_label:'30,000' };
  let completed=2, current_streak=2, round=0;
  const stats=()=>({completed,total:30,current_streak,best_streak:Math.max(current_streak,4)});
  return { id:'tester', expected, rpc(name, args) {
    if(name==='bp_all_names_v2')return Array.from({length:60},(_,i)=>({label:'Sample '+i,search:'Sample'}));
    if(name==='bp_start_round_v2')return {...stats(),round_id:String(++round),league:'AL',opened:expected.opened,capacity_label:expected.capacity_label,image,distances:[{x:28,y:92,ft:320},{x:125,y:14,ft:400,center:true},{x:222,y:92,ft:320}],center:400};
    if(name==='bp_hint')return String(expected[args.p_hint]);
    assert.equal(name,'bp_submit_guess_v2');
    assert.equal(args.p_round_id,String(round));
    const correct=[expected.label,expected.team].some(n=>n.toLowerCase()===args.p_guess?.toLowerCase());
    if(correct){ completed++; current_streak++; } else current_streak=0;
    return {...stats(),...expected,answer:expected.label,status:correct?'correct':args.p_guess?'wrong':'skip'};
  }};
}
async function test(browser, width, height, theme) {
  const db = fixture ? require(fixture)(theme === 'dark') : mockGame();
  const site = 'https://www.disco.games';
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile: width < 600,
    hasTouch: width < 600,
    reducedMotion: 'no-preference',
  });
  const signup = width === 390 && theme === 'dark';
  await require('./fixture-analytics.cjs')(context);
  await context.addInitScript(
    ({ theme, id }) => {
      localStorage.setItem('disco-games-theme', theme);
      if (!id) window.turnstile = {
        render(_, opts) { queueMicrotask(() => opts.callback('test-token')); return 'fixture'; },
        remove() {},
      };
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
    },
    { theme, id: signup ? null : db.id },
  );
  let writes = [],
    errors = [],
    rounds = 0;
  await context.route('**/*', async (r) => {
    const url = new URL(r.request().url());
    if (db && url.hostname.endsWith('.supabase.co')) {
      if (url.pathname === '/auth/v1/signup') {
        assert.equal(r.request().postDataJSON().gotrue_meta_security.captcha_token,'test-token');
        return r.fulfill({ json: { user: { id:db.id, is_anonymous:true }, access_token:'fixture',
          refresh_token:'fixture-refresh',expires_at:4102444800 } });
      }
      if (url.pathname === '/auth/v1/user') return r.fulfill({ json: { id: db.id, is_anonymous: theme === 'dark' } });
      const name = url.pathname.split('/').pop();
      const json = db.rpc(name, r.request().postDataJSON());
      if (name === 'bp_submit_guess_v2') {
        writes.push(json);
        await new Promise((resolve) => setTimeout(resolve, 150));
      }
      if (name === 'bp_start_round_v2') rounds++;
      return r.fulfill({ json });
    }
    if (url.origin !== site) return r.abort();
    const file = path.join(
      root,
      url.pathname === '/play/mlb-ballparks' ? url.pathname + '/index.html' : url.pathname,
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
    await el('#park:not([hidden])').waitFor();
    await el('.stadium-skip:enabled').waitFor();
  };
  const shot = async (n) => {
    if (process.env.DISCO_BALLPARKS_SHOTS)
      await page.screenshot({
        path: path.join(process.env.DISCO_BALLPARKS_SHOTS, engine + '-' + width + '-' + theme + '-' + n + '.png'),
      });
  };
  const layout = () =>
    page.evaluate(() =>
      ['.quiz-card', '.disco-answer', '.disco-keys'].map((sel) => {
        const r = document.querySelector(sel).getBoundingClientRect();
        return [r.x, r.y, r.width, r.height];
      }),
    );

  await page.goto(site + '/play/mlb-ballparks');
  if (signup) await click('#guest');
  await ready();
  const initial = await layout();
  assert.equal(await el('#metrics').innerText(),'2 / 30 found');
  assert.equal(await el('#stadium-streak-text').innerText(),'2 in a row');
  assert.equal(await el('.disco-number-row button').count(),10);
  assert.match(await el('#league').innerText(),/^(AL|NL)$/);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight+1 &&
    document.documentElement.scrollWidth<=innerWidth+1 && document.querySelector('#diagram').naturalWidth>0));
  assert.match(await el('#distances .center').innerText(),/^\d+ ft$/);
  assert.ok(await el('#distances span').evaluateAll(nodes=>{
    const rects=nodes.map(n=>n.getBoundingClientRect());
    return rects.every((a,i)=>rects.slice(i+1).every(b=>a.right<=b.left || a.left>=b.right || a.bottom<=b.top || a.top>=b.bottom));
  }));
  await shot('play');
  assert.equal(await el('#city').count(),0);
  assert.equal(await el('#opened').textContent(),'Opened '+db.expected.opened);
    assert.equal(await el('#capacity').textContent(),'Capacity '+db.expected.capacity_label);
    assert.ok(await el('#capacity').isVisible());
  assert.deepEqual(await layout(),initial);
  await key('a');
  const list=el('#suggestion-mount .disco-suggestions');
  const labels=await list.locator('button:not([hidden])').allTextContents();
  assert.ok(labels.length>3);
  assert.deepEqual(labels,[...labels].sort((a,b)=>a.localeCompare(b,'en',{sensitivity:'base'})));
  assert.ok(await list.evaluate(n=>n.scrollHeight>n.clientHeight && n.clientHeight===n.firstElementChild.offsetHeight*3 &&
    n.getBoundingClientRect().bottom<=document.querySelector('.disco-answer').getBoundingClientRect().top));
  await page.evaluate(count=>{
    for(let i=0;i<count;i++)document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));
  },labels.length);
  assert.equal(await list.locator('.is-selected').innerText(),labels.at(-1));
  assert.ok(await list.evaluate(n=>n.scrollTop>0));
  await key('ArrowUp');
  assert.equal(await list.locator('.is-selected').innerText(),labels.at(-2));
  await shot('list');
  assert.deepEqual(await layout(),initial);
  await key('Backspace');
  for(const [index,kind] of ['label','team','wrong'].entries()){
    const item=db.expected;
    const guess=kind==='wrong'?'Wrong':item[kind].replace(/[.]/g,'');
    await page.keyboard.type(guess);
    await key('Enter');
    await el('#stadium-result[open]').waitFor();
    assert.match(await el('#stadium-result').evaluate(n=>getComputedStyle(n).animationName),/stadium-sheet-in/);
    assert.equal(await el('#stadium-result-title').textContent(),kind==='wrong'?'Incorrect':'Correct');
    assert.equal(await el('#points').textContent(),kind==='wrong'?'+0':'+1');
    assert.equal(await el('#stadium-result-answer').textContent(),item.label);
    assert.equal(await el('#team').textContent(),item.team);
    const facts=await el('#facts').textContent();
    for(const fact of [item.city,item.opened,item.capacity_label])assert.ok(facts.includes(fact));
    assert.equal(await el('#stadium-progress').evaluate(n=>n.value),Math.min(3+index,4));
    assert.equal(await el('#stadium-streak-text').textContent(),(kind==='wrong'?0:3+index)+' in a row');
    if(kind==='wrong')assert.match(await el('#stadium-result-guess').textContent(),/Wrong/i);
    await page.waitForTimeout(240);
    if(index!==1)await shot(kind);
    await click('#stadium-next');
    await ready();
    assert.equal(await el('#city').count(),0);
    assert.equal(await el('#opened').textContent(),'Opened '+db.expected.opened);
    assert.equal(await el('#capacity').textContent(),'Capacity '+db.expected.capacity_label);
    assert.ok(await el('#capacity').isVisible());
    assert.deepEqual(await layout(),initial);
  }
  for(const skip of [()=>click('.stadium-skip'),()=>key('Enter')]){
    await skip();
    await ready();
    assert.equal(writes.at(-1).status,'skip');
    assert.equal(writes.at(-1).completed,4);
    assert.equal(writes.at(-1).current_streak,0);
  }
  await click('#open-filters');
  assert.equal(await el('#quiz-show-answers').isChecked(),false);
  await click('#quiz-show-answers');
  await click('#cancel-settings');
  await click('#open-filters');
  assert.equal(await el('#quiz-show-answers').isChecked(),false);
  await click('#quiz-show-answers');
  await click('#apply-filters');
  await page.keyboard.type('Wrong');
  await click('.disco-enter');
  await ready();
  assert.equal(await el('#stadium-result').isVisible(),false);
  assert.deepEqual(writes.map(r=>r.status),['correct','correct','wrong','skip','skip','wrong']);
  assert.equal(rounds,7);
  assert.deepEqual(errors,[]);
  await context.close();
  console.log(engine,width,theme,'PASS');
}
(async()=>{
  const browser=await playwright[engine].launch({executablePath:engine==='chromium'?process.env.DISCO_BROWSER_PATH:undefined});
  try {
    for(const [w,h] of [[320,568],[390,844],[1024,768],[1280,920]]) {
      for(const theme of ['light','dark'])await test(browser,w,h,theme);
    }
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
