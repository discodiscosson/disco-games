/* Isolated browser test against intercepted Auth and RPC calls. Uses a generated map from the catalog. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const playwright = require(process.env.DISCO_PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '..');
const origin = 'https://www.disco.games';
const url = origin + '/play/airports';
const mime = { '.js':'text/javascript', '.css':'text/css', '.svg':'image/svg+xml' };

async function test(browser, engine, width, theme) {
  const context = await browser.newContext({
    viewport: { width, height: width === 320 ? 568 : width < 500 ? 844 : width === 1024 ? 768 : 920 }, isMobile: width < 500,
    hasTouch: width < 500, reducedMotion:'no-preference'
  });
  const guest = { id:'airport-fixture', is_anonymous:width===320 || width===1024 };
  const id = require('../play/guess-the-airport/airports.json').airports[0].id;
  const built = (await fs.readFile(path.join(root,'play/airports/index.html'),'utf8')).includes('data-disco-analytics');
  await context.addInitScript(()=>localStorage.setItem('disco-analytics-choice-v1',JSON.stringify({value:'yes',games:true,expires:Date.now()+60000})));
  let starts = 0;
  let guesses = 0;
  let completed = 0;
  let activeRound;

  if (!guest.is_anonymous) await context.addInitScript(user => {
    localStorage.setItem('sb-hnsldcynysirhrwahaif-auth-token',JSON.stringify({user,access_token:'fixture',expires_at:4102444800}));
  },guest);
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
      const progress = () => ({total:294, completed, current_streak:guesses===1?1:0, best_streak:completed,
        filters:Object.fromEntries(Object.entries({hubs:50,all:294,EU:84,NA:62,AS:95,SA:19,AF:20,OC:14})
          .map(([key,total])=>[key,{total,completed}]))});
      const stats=progress();
      if (target.pathname==='/auth/v1/user') return route.fulfill({ json:guest });
      if (target.pathname==='/auth/v1/signup') {
        assert.equal(body.gotrue_meta_security.captcha_token,'fixture-captcha');
        return route.fulfill({json:{user:guest,access_token:'fixture',refresh_token:'fixture',expires_at:4102444800}});
      }
      if (rpc==='ap_atlas_start') {
        const { p_filter, p_options } = body;
        const options = Array.from({length:stats.filters[p_filter].total},(_,i)=>({
          label:'Sample airport '+i, names:['Sample airport '+i, 'City '+i,'ZY'+i]
        }));
        activeRound=String(++starts);
        return route.fulfill({json:{...stats,status:'play',round_id:activeRound,id,options:p_options?options:null}});
      }
      assert.equal(body.p_round,activeRound);
      if (rpc==='ap_atlas_hint') return route.fulfill({json:body.p_hint==='letter'?'C':'Test country'});
      assert.equal(rpc,'ap_atlas_guess');
      guesses++;
      const status = body.p_guess==='Sample airport 0' ? 'correct' : body.p_guess ? 'wrong' : 'skip';
      if (status==='correct') completed=1;
      return route.fulfill({json:{...progress(),status,answer:'Sample airport 0',code:'ZY0',city:'City',country:'Test country',rows:[['01','19',2700]],tip:'One runway.'}});
    }
    if (target.origin!==origin) return route.abort();
    if (target.pathname==='/_vercel/insights/script.js') return route.fulfill({contentType:'application/javascript',body:`
      const queue=window.vaq;
      let filter;
      window.va=(type,payload)=>{
        if(type==='beforeSend')filter=payload;
        if(type==='event'){
          const event=filter({type,url:location.href,payload});
          if(event)window.airportEvents.push(event.payload);
        }
      };
      window.airportEvents=[];
      for(const entry of queue)window.va(...entry);
    `});
    if (target.pathname==='/_vercel/speed-insights/script.js') return route.fulfill({contentType:'application/javascript',body:''});
    try {
      const file = path.join(root,target.pathname==='/play/airports'?'/play/airports/index.html':target.pathname);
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
  assert.equal(await page.locator('[aria-pressed=true]').textContent(),'Biggest hubs · 50');
  await page.locator('[data-hint=country]').click();
  await page.locator('[data-hint=letter]').click();
  await page.getByText('Test country',{exact:true}).waitFor();
  await page.locator('[data-hint=letter]').getByText('C',{exact:true}).waitFor();
  await page.keyboard.type('city');
  const list=page.locator('.disco-suggestions');
  await list.waitFor();
  assert.equal(await list.locator('button:visible').count(),50);
  for(let i=0;i<6;i++) await page.keyboard.press('ArrowDown');
  assert.ok(await list.evaluate(e=>e.scrollTop>0));
  assert.deepEqual(await layout(),baseline);
  await list.getByText('Sample airport 0',{exact:true}).click();
  const next=page.locator('#capital-next');
  await next.waitFor();
  assert.equal(await page.locator('#metrics').textContent(),'1 / 50 found');
  assert.equal(await page.locator('#capital-result-streak').textContent(),'+1 point · 1 in a row');
  await page.keyboard.press('Escape');
  await next.click();await wait();
  await page.locator('[data-filter=EU]').click();await wait();
  await page.keyboard.type('zy');
  assert.equal(await list.locator('button:visible').count(),84);
  await list.getByText('Sample airport 1',{exact:true}).click();
  await next.waitFor();
  assert.equal(await page.locator('#capital-result-guess').textContent(),'You guessed Sample airport 1');
  assert.equal(await page.locator('#capital-result-title').textContent(),'Not quite');
  await next.click();await wait();
  await page.keyboard.press('Enter');await next.waitFor();
  assert.equal(await page.locator('#capital-result-guess').isVisible(),false);
  assert.equal(await page.locator('#capital-result-answer').textContent(),'Sample airport 0 · ZY0');
  await next.click();await wait();
  await page.locator('#skip').click();await next.click();await wait();
  assert.equal(guesses,4);
  if (built) {
    const pair = ['game_start','game_complete'].map(name=>({name,data:{game:'airports'}}));
    assert.deepEqual(await page.evaluate(()=>window.airportEvents),Array(4).fill(pair).flat());
  }
  await page.reload();await wait();
  assert.equal(await page.locator('[aria-pressed=true]').textContent(),'Europe · 84');
  await page.locator('[data-filter=all]').click();await wait();
  assert.equal(await page.locator('#metrics').textContent(),'1 / 294 found');
  for (const key of ['AS','NA','SA','OC','AF','hubs']) {
    await page.locator('[data-filter='+key+']').click();
    await wait();
    assert.equal(await page.locator('[aria-pressed=true]').getAttribute('data-filter'),key);
    assert.deepEqual(await layout(),baseline);
  }
  await page.locator('#open-settings').click();
  await page.getByRole('link',{name:'Leaderboard'}).waitFor();
  await page.locator('#cancel-settings').click();
  if (built) assert.deepEqual(await page.evaluate(()=>window.airportEvents),[]);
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
