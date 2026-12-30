/* Isolated browser test against intercepted Auth and RPC calls. Real SVGs are optional. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const playwright = require(process.env.DISCO_PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '..');
const origin = 'https://www.disco.games';
const url = origin + '/play/car-plates';
const mime = { '.js':'text/javascript', '.css':'text/css', '.svg':'image/svg+xml' };

async function test(browser, engine, width, theme) {
  const context = await browser.newContext({
    viewport: { width, height: width === 320 ? 568 : width < 500 ? 844 : 850 }, isMobile: width < 500,
    hasTouch: width < 500, reducedMotion:'no-preference'
  });
  const guest = { id:'plate-fixture', is_anonymous:width!==1280 };
  const names = Object.fromEntries(['Italy','Mexico','Ivory Coast','Morocco','Montenegro','Mongolia','Malaysia','Micronesia','Maldives', ...Array.from({ length:137 }, (_, i) => 'Fixture '+i)].map(n=>[n,[]]));
  names.Italy=['italia'];
  names.Mexico=['mexiko'];
  names['Ivory Coast']=['cotedivoire'];
  let region;
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="300" height="70"><rect width="300" height="70" fill="white"/></svg>';
  const reviewAnswer=process.env.DISCO_PLATES_ANSWER && await fs.readFile(process.env.DISCO_PLATES_ANSWER,'utf8');
  const reviewSvg = process.env.DISCO_PLATES_REVIEW_SVG && await fs.readFile(process.env.DISCO_PLATES_REVIEW_SVG, 'utf8');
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
      const progress = () => ({total:146, completed, current_streak:guesses===1?1:0, best_streak:completed,
        filters:{europe:{total:41,completed},world:{total:105,completed:0},all:{total:146,completed}}});
      const stats=progress();
      if (target.pathname==='/auth/v1/user') return route.fulfill({ json:guest });
      if (target.pathname==='/auth/v1/signup') {
        assert.equal(body.gotrue_meta_security.captcha_token,'fixture-captcha');
        return route.fulfill({json:{user:guest,access_token:'fixture',refresh_token:'fixture',expires_at:4102444800}});
      }
      if (rpc==='disco_plates_names_v2') return route.fulfill({ json:names });
      if (rpc==='disco_plates_start_v2') {
        assert.ok(['europe','world','all'].includes(body.p_filter));
        region=body.p_filter;
        activeRound=String(++starts);
        return route.fulfill({json:{...stats,status:'play',round_id:activeRound,svg:reviewSvg||svg}});
      }
      assert.equal(body.p_round,activeRound);
      if (rpc==='disco_plates_hint_v2') return route.fulfill({json:body.p_hint==='letter'?'I':'Europe'});
      assert.equal(rpc,'disco_plates_guess_v2');
      activeRound=undefined;
      guesses++;
      const status = body.p_guess==='Italy' ? 'correct' : body.p_guess ? 'wrong' : 'skip';
      if (status==='correct') completed=1;
      const [answer,code]=region==='world'?['Mexico','MX']:['Italy','IT'];
      return route.fulfill({json:{...progress(),status,answer,code,tip:'Example detail.',svg:reviewAnswer||svg}});
    }
    if (target.origin!==origin) return route.abort();
    try {
      const file = path.join(root,target.pathname==='/play/car-plates'?'/play/car-plates/index.html':target.pathname);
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
  assert.equal(await page.locator('[aria-pressed=true]').textContent(),'Europe · 41');
  const screenshot = async suffix => {
    if (process.env.DISCO_PLATES_SCREENSHOTS) await page.screenshot({path:path.join(process.env.DISCO_PLATES_SCREENSHOTS,engine+width+theme+suffix+'.png')});
  };
  await screenshot('');
  await page.locator('[data-hint=continent]').click();
  await page.locator('[data-hint=letter]').click();
  await page.getByText('Europe',{exact:true}).waitFor();
  await page.getByText('I',{exact:true}).first().waitFor();
  await page.keyboard.type('m');
  const list = page.locator('.disco-suggestions');
  await list.waitFor();
  assert.ok(await list.evaluate(e=>e.scrollHeight>e.clientHeight));
  for (let i=0;i<6;i++) await page.keyboard.press('ArrowDown');
  assert.ok(await list.evaluate(e=>e.scrollTop>0));
  assert.deepEqual(await layout(),baseline);
  await page.keyboard.press('Backspace');
  await page.keyboard.type('italia');
  await list.getByText('Italy',{exact:true}).click();
  const next=page.locator('#capital-next');
  await next.waitFor();
  await page.waitForTimeout(260);
  assert.equal(await page.locator('#capital-result-title').textContent(),'Correct!');
  assert.equal(await page.locator('#metrics').textContent(),'1 / 41 found');
  assert.equal(await page.locator('#capital-result-streak').textContent(),'+1 point · 1 in a row');
  assert.equal(starts,1);
  await page.keyboard.press('Escape');
  await next.click();
  const wait = () => page.locator('#skip:enabled').waitFor();
  await wait();
  await page.locator('[data-filter=world]').click();
  await wait();
  await page.keyboard.type('cote');
  await list.getByText('Ivory Coast',{exact:true}).click();
  await next.waitFor();
  assert.equal(await page.locator('#capital-result-guess').textContent(),'You guessed Ivory Coast');
  assert.equal(await page.locator('#capital-result-answer').textContent(),'Mexico · MX');
  await page.waitForTimeout(250);
  await screenshot('result');
  await next.click();
  await wait();
  await page.keyboard.press('Enter');
  await next.waitFor();
  assert.equal(await page.locator('#capital-result-guess').isVisible(),false);
  assert.equal(await page.locator('#capital-result-answer').textContent(),'Mexico · MX');
  await next.click();
  await wait();
  await page.locator('#skip').click();
  await next.click();
  await wait();
  assert.equal(guesses,4);
  await page.reload();
  await wait();
  assert.equal(await page.locator('[aria-pressed=true]').textContent(),'World · 105');
  await page.locator('[data-filter=all]').click();
  await wait();
  assert.equal(await page.locator('#metrics').textContent(),'1 / 146 found');
  await page.keyboard.type('mexiko');
  await list.getByText('Mexico',{exact:true}).waitFor();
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
    for(const width of [320,390,1280]) for(const theme of ['light','dark']) await test(browser,engine,width,theme);
  } finally { await browser.close(); }
})().catch(err=>{console.error(err); process.exitCode=1;});
