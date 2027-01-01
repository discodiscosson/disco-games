/* Isolated browser test against intercepted Auth and RPC calls. Uses a generated map from the catalog. */
const assert = require('node:assert/strict');
const path = require('node:path');
const playwright = require(process.env.DISCO_PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '..');
const origin = 'https://www.disco.games';
const url = origin + '/play/countries';
const mime = { '.js':'text/javascript', '.css':'text/css', '.svg':'image/svg+xml' };

async function test(browser, engine, width, theme) {
  const context = await browser.newContext({
    viewport: { width, height: width === 320 ? 568 : width < 500 ? 844 : width === 1024 ? 768 : 920 }, isMobile: width < 500,
    hasTouch: width < 500, reducedMotion:'no-preference'
  });
  const guest = { id:'country-fixture', is_anonymous:width===320 || width===1024 };
  const tile = Object.keys(require('../play/countries/atlas.json'))[0];
  let starts = 0;
  let guesses = 0;
  let completed = 0;
  let activeRound;

  if (!guest.is_anonymous) await context.addInitScript(user => {
    localStorage.setItem('sb-hnsldcynysirhrwahaif-auth-token',JSON.stringify({user,access_token:'fixture',expires_at:4102444800}));
  },guest);
  await require('./fixture-analytics.cjs')(context);
  await context.addInitScript(value => {
    localStorage.setItem('disco-games-theme',value);
    window.turnstile = {
      render(_widget, options) { queueMicrotask(() => options.callback('fixture-captcha')); return 1; },
      remove() {}
    };
  },theme);
  await context.route('**/*',async route => {
    const target = new URL(route.request().url());
    if (target.hostname.endsWith('.supabase.co')) {
      const rpc = target.pathname.split('/').at(-1);
      const body = route.request().postDataJSON();
      const progress = () => ({total:197, completed, current_streak:guesses===1?1:0, best_streak:completed,
        filters:Object.fromEntries(Object.entries({All:197,Europe:45,'North America':23,Asia:49,'South America':12,Africa:54,Oceania:14})
          .map(([key,total])=>[key,{total,completed}]))});
      const stats=progress();
      if (target.pathname==='/auth/v1/user') return route.fulfill({ json:guest });
      if (target.pathname==='/auth/v1/signup') {
        assert.equal(body.gotrue_meta_security.captcha_token,'fixture-captcha');
        return route.fulfill({json:{user:guest,access_token:'fixture',refresh_token:'fixture',expires_at:4102444800}});
      }
      if (rpc==='countries_atlas_start') {
        const options = Array.from({length:197},(_,i)=>({
          label:'Sample country '+i, aliases:['Place '+i,'ZY'+i]
        }));
        activeRound=String(++starts);
        return route.fulfill({json:{...stats,continent:'Europe',letter:'C',neighbour:'Test country',found:[],
          round_id:activeRound,tile,options:body.p_options?options:null}});
      }
      assert.equal(body.p_round_id,activeRound);
      assert.equal(rpc,'countries_atlas_guess');
      guesses++;
      const status = body.p_guess==='Sample country 0' ? 'correct' : body.p_guess ? 'wrong' : 'skip';
      if (status==='correct') completed=1;
      return route.fulfill({json:{...progress(),status,point:status==='correct',answer:'Sample country 0',
        capital:'Test',flag:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2 1"><rect width="2" height="1"/></svg>'}});
    }
    if (target.origin!==origin) return route.abort();
    try {
      const file = path.join(root,target.pathname==='/play/countries'?'/play/countries/index.html':target.pathname);
      return route.fulfill({path:file,contentType:mime[path.extname(file)]||'text/html'});
    } catch (error) {
      if (error.code!=='ENOENT') throw error;
      return route.fulfill({status:404});
    }
  });
  const page = await context.newPage();
  const exceptions = [];
  page.on('pageerror',err=>exceptions.push(err.message));
  page.setDefaultTimeout(4500);
  await page.goto(url);
  if (guest.is_anonymous) {
    await page.locator('#guest').click();
  }
  const map = page.locator('#map:visible');
  await map.waitFor();
  const layout = () => page.evaluate(() => ['#map','.disco-answer','.disco-keys'].map(s=>document.querySelector(s).getBoundingClientRect().y));
  if (guest.is_anonymous) await page.locator('.disco-guest-google:visible').waitFor();
  const baseline = await layout();
  assert.ok(await page.evaluate(()=>document.querySelector('.disco-answer').getBoundingClientRect().bottom <=
    document.querySelector('.disco-keys').getBoundingClientRect().top));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth && document.documentElement.scrollHeight<=innerHeight+1));
  const wait = () => page.locator('#skip:enabled').waitFor();
  await wait();
  assert.ok((await map.boundingBox()).height>=110);
  assert.equal(await page.locator('[aria-pressed=true]').textContent(),'All 0/197');
  await page.locator('[data-hint=neighbour]').click();
  await page.locator('[data-hint=letter]').click();
  await page.getByText('Borders Test country',{exact:true}).waitFor();
  await page.locator('[data-hint=letter]').getByText('Capital · C',{exact:true}).waitFor();
  await page.keyboard.type('place');
  const list=page.locator('.disco-suggestions');
  await list.waitFor();
  assert.equal(await list.locator('button:visible').count(),197);
  for(let i=0;i<6;i++) await page.keyboard.press('ArrowDown');
  assert.ok(await list.evaluate(e=>e.scrollTop>0));
  assert.deepEqual(await layout(),baseline);
  await list.getByText('Sample country 0',{exact:true}).click();
  const next=page.locator('#capital-next');
  await next.waitFor();
  assert.equal(await page.locator('#metrics').textContent(),'1 / 197 found');
  assert.equal(await page.locator('#capital-result-streak').textContent(),'+1 point · 1 in a row');
  await page.keyboard.press('Escape');
  await next.click();await wait();
  await page.locator('[data-filter=Europe]').click();await wait();
  await page.keyboard.type('zy');
  assert.equal(await list.locator('button:visible').count(),197);
  await list.getByText('Sample country 1',{exact:true}).click();
  await next.waitFor();
  assert.equal(await page.locator('#capital-result-guess').textContent(),'You guessed Sample country 1');
  assert.equal(await page.locator('#capital-result-title').textContent(),'Not quite');
  await next.click();await wait();
  await page.keyboard.press('Enter');await next.waitFor();
  assert.equal(await page.locator('#capital-result-guess').isVisible(),false);
  assert.equal(await page.locator('#capital-result-answer').textContent(),'Sample country 0');
  await next.click();await wait();
  await page.locator('#skip').click();await next.click();await wait();
  assert.equal(guesses,4);
  await page.reload();await wait();
  assert.equal(await page.locator('[aria-pressed=true]').textContent(),'Europe 1/45');
  await page.locator('[data-filter=All]').click();await wait();
  assert.equal(await page.locator('#metrics').textContent(),'1 / 197 found');
  for (const key of ['Asia','North America','South America','Oceania','Africa']) {
    await page.locator('[data-filter="'+key+'"]').click();
    await wait();
    assert.equal(await page.locator('[aria-pressed=true]').getAttribute('data-filter'),key);
    assert.deepEqual(await layout(),baseline);
  }
  await page.locator('#open-settings').click();
  await page.getByRole('link',{name:'Leaderboard'}).waitFor();
  await page.locator('#cancel-settings').click();
  assert.deepEqual(exceptions,[]);
  await context.close();
  console.log(engine,width,theme,'PASS');
}

(async()=>{
  const engine=process.argv[2]||'chromium';
  const launch=process.env.DISCO_BROWSER_PATH?{executablePath:process.env.DISCO_BROWSER_PATH}:{};
  const browser=await playwright[engine].launch(launch);
  try {
    for(const width of [320,390,1024,1280]) for(const theme of ['light','dark']) await test(browser,engine,width,theme);
  } finally { await browser.close(); }
})().catch(err=>{console.error(err); process.exitCode=1;});
