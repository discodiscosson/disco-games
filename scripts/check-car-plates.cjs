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
    viewport: { width, height: width < 500 ? 650 : 850 }, isMobile: width < 500,
    hasTouch: width < 500, reducedMotion:'reduce'
  });
  const guest = { id:'plate-fixture', is_anonymous:true };
  const names = ['Côte d’Ivoire','Sweden','France', ...Array.from({ length:167 }, (_, i) => 'Fixture '+i)];
  const id = 'a0b1c2d3e4f5';
  const reviewSvg = process.env.DISCO_PLATES_REVIEW_SVG && await fs.readFile(process.env.DISCO_PLATES_REVIEW_SVG, 'utf8');
  let starts = 0;
  let guesses = 0;
  let completed = 0;
  let daily = false;
  let timeout = false;
  let nextTimeout = false;
  let dailyPlayed = false;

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
      const stats = { total:170, completed, current_streak:completed, best_streak:completed };
      if (target.pathname==='/auth/v1/user') return route.fulfill({ json:guest });
      if (target.pathname==='/auth/v1/signup') {
        assert.equal(body.gotrue_meta_security.captcha_token,'fixture-captcha');
        return route.fulfill({json:{user:guest,access_token:'fixture',refresh_token:'fixture',expires_at:4102444800}});
      }
      if (rpc==='disco_plates_names') return route.fulfill({ json:names });
      if (rpc==='disco_plates_start') {
        starts++;
        daily = body.p_mode==='daily';
        timeout = nextTimeout;
        nextTimeout = false;
        if (daily && dailyPlayed) return route.fulfill({json:{...stats,status:'daily_done',result:'correct'}});
        return route.fulfill({json:{...stats,status:'play',round_id:String(starts),image_id:id,remaining:timeout ? 0.1 : 19.9}});
      }
      assert.equal(rpc,'disco_plates_guess');
      assert.equal(body.p_round,String(starts));
      guesses++;
      let status = body.p_guess==='Côte d’Ivoire' ? 'correct' : body.p_guess ? 'wrong' : timeout ? 'timeout' : 'skip';
      timeout = false;
      if (status==='correct') { completed=1; if (daily) dailyPlayed=true; }
      return route.fulfill({json:{...stats,completed,status}});
    }
    if (target.origin!==origin) return route.abort();
    if (target.pathname===`/play/car-plates/plates/${id}.svg`) return route.fulfill({
      contentType:'image/svg+xml',
      body:reviewSvg || '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 70"><rect x="1" y="1" width="298" height="68" rx="8" fill="#eee" stroke="#17131f"/><text x="150" y="44" text-anchor="middle" font-family="sans-serif" font-size="32">KRT 726</text></svg>'
    });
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
  await page.goto(url);
  await page.getByRole('heading',{name:'Which country is this license plate from?'}).waitFor();
  assert.equal(starts,0);
  await page.getByRole('button',{name:'Play as guest',exact:true}).click();
  await page.locator('#map:visible').waitFor();
  assert.equal(await page.locator('#timer').getAttribute('max'),'20');
  assert.equal(await page.locator('#answers').count(),0);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.keyboard.type('cote');
  const suggestion = page.getByRole('button',{name:'Côte d’Ivoire',exact:true});
  await suggestion.waitFor();
  await suggestion.click();
  await page.getByText('Correct',{exact:true}).waitFor();
  await page.waitForFunction(()=>document.querySelector('#metrics').textContent.includes('1 / 170'));
  await page.waitForFunction(()=>!document.querySelector('#open-filters').disabled);
  assert.equal(guesses,1);
  await page.keyboard.type('swe');
  await page.getByRole('button',{name:'Sweden',exact:true}).click();
  await page.getByText('Incorrect',{exact:true}).waitFor();
  await page.waitForFunction(()=>!document.querySelector('#open-filters').disabled);
  nextTimeout = true;
  await page.keyboard.press('Enter');
  await page.getByText("Time's up",{exact:true}).waitFor();
  await page.waitForFunction(()=>!document.querySelector('#open-filters').disabled);
  assert.equal(guesses,4);
  await page.getByRole('button',{name:'Settings',exact:true}).click();
  await page.getByText('Filters',{exact:true}).click();
  await page.getByRole('radio',{name:'Easy · distinctive designs'}).check();
  await page.getByRole('button',{name:'Apply',exact:true}).click();
  await page.getByText(/^Easy · /).waitFor();
  await page.goto(url+'?mode=daily');
  await page.locator('#map:visible').waitFor();
  await page.keyboard.type('cote');
  await suggestion.click();
  await page.getByText('Daily Challenge solved!',{exact:true}).waitFor();
  await page.reload();
  await page.getByText('Daily Challenge solved!',{exact:true}).waitFor();
  assert.equal(completed,1);
  assert.deepEqual(exceptions,[]);
  if (process.env.DISCO_PLATES_SCREENSHOTS && reviewSvg) {
    await page.goto(url);
    await page.locator('#map:visible').waitFor();
    await page.keyboard.type('c');
    await suggestion.waitFor();
    await page.screenshot({path:path.join(process.env.DISCO_PLATES_SCREENSHOTS,`car-plates-${engine}-${width}-${theme}.png`)});
  }
  await context.close();
  console.log(engine,width,theme,'PASS');
}

(async()=>{
  const engine=process.argv[2]||'chromium';
  const launch=process.env.DISCO_BROWSER_PATH?{executablePath:process.env.DISCO_BROWSER_PATH}:{};
  const browser=await playwright[engine].launch(launch);
  try {
    for(const width of [320,1280]) for(const theme of ['light','dark']) await test(browser,engine,width,theme);
  } finally { await browser.close(); }
})().catch(err=>{console.error(err); process.exitCode=1;});
