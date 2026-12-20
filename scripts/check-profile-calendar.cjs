/* Browser fixture. Requests stay local and the private RPC payload is synthetic. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const playwright = require(process.env.DISCO_PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '..');
const origin = 'https://www.disco.games';
const mime = { '.js':'text/javascript', '.css':'text/css', '.svg':'image/svg+xml', '.png':'image/png', '.ico':'image/x-icon' };
const dates = Array.from({length:28}, (_, i) => new Date(Date.UTC(2026, 11, 1 + i)).toISOString().slice(0,10));
const payload = {
  today:dates[27],known_from:dates[10],active_dates:[dates[2],dates[5],dates[16],dates[20],dates[21],dates[22],dates[27]],
  daily_points:{[dates[2]]:18,[dates[16]]:12345,[dates[20]]:1,[dates[21]]:10,[dates[22]]:11,[dates[27]]:47},
  week_rank:4,games_tried:12,day_streak:2
};

async function test(browser, engine, width, theme) {
  const mobile = width === 320;
  const context = await browser.newContext({ viewport:{width,height:844},isMobile:mobile,hasTouch:mobile,
    ...(mobile && engine==='webkit' ? {userAgent:playwright.devices['iPhone 14'].userAgent} : {}) });
  await context.addInitScript(theme=>localStorage.setItem('disco-games-theme',theme),theme);
  await context.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if (url.origin!==origin) return route.abort();
    const file=path.join(root,url.pathname==='/'?'/index.html':url.pathname);
    try {
      if (!(await fs.stat(file)).isFile()) return route.fulfill({status:404});
      return route.fulfill({path:file,contentType:mime[path.extname(file)]||'text/html'});
    } catch (error) {
      if (error.code!=='ENOENT') throw error;
      return route.fulfill({status:404});
    }
  });
  const page=await context.newPage();
  await page.goto(origin+'/#profile');
  const cells=page.locator('.profile-calendar-grid button');
  const detail=page.locator('[data-profile-day-detail]');
  await page.getByRole('heading',{name:'Welcome to Disco Games'}).waitFor();
  assert.equal(await page.locator('.profile-summary,.profile-calendar').count(),0);
  assert.ok(await page.locator('.profile-initials svg').evaluate(svg=>{
    const avatar=svg.parentElement.getBoundingClientRect();
    const art=svg.getBoundingClientRect();
    return art.width>=avatar.width*.65 && art.height>=avatar.height*.65 &&
      Math.abs(art.width-art.height)<1;
  }));
  await page.evaluate(()=>{
    Object.assign(shellAuth,{user:{id:'guest',is_anonymous:true},loading:false,privateClient:null});
    render();
  });
  assert.equal(await page.locator('.profile-summary,.profile-calendar').count(),0);
  await page.evaluate(()=>{
    Object.assign(shellAuth,{user:{id:'fixture',is_anonymous:false},loading:false,privateClient:null});
    render();
  });
  await cells.last().waitFor();
  assert.equal(await cells.count(),28);
  assert.equal(await page.locator('.profile-calendar-grid button[data-state="unknown"]').count(),28);
  const oldHeight=await cells.last().evaluate(el=>el.getBoundingClientRect().height);
  await page.evaluate(data=>{
    const user={id:'fixture',is_anonymous:false};
    window.calendarFixture=data;
    Object.assign(shellAuth,{user,loading:false,privateClient:{rpc(name,args) {
      if (name==='disco_sudoku_stats') {
        return {abortSignal:async () => ({data:{solved:12,current_streak:2,best_streak:5},error:null})};
      }
      if (name==='disco_profile_activity') {
        if (args!==undefined) throw new Error('The calendar request must be account-bound');
        return {data:window.calendarFixture,error:null};
      }
      return {data:{me:{user_id:user.id,score:120}},error:null};
    }}});
    loadProfileProgress();
    return loadProfileActivity();
  },payload);
  const sudoku=page.locator('[data-progress="sudoku"]');
  await sudoku.getByText('Puzzles solved',{exact:true}).waitFor();
  assert.deepEqual(await sudoku.locator('dd').allTextContents(),['12','2','5']);
  assert.match(await sudoku.innerText(),/Weekly streak/);

  const state=(index)=>cells.nth(index).getAttribute('data-state');
  assert.equal(await state(0),'unknown');
  assert.equal(await state(2),'perfect');
  assert.equal(await state(5),'played');
  assert.equal(await state(11),'idle');
  assert.equal(await state(27),'perfect');
  assert.equal(await state(20),'played');
  assert.equal(await state(21),'played');
  assert.equal(await state(22),'perfect');
  assert.equal(await cells.nth(22).evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(214, 182, 250)');
  assert.equal(await page.locator('.profile-calendar-legend span').allTextContents().then(x=>x.join('|')),'No play|Played|Perfect day');
  assert.equal(await page.locator('[data-profile-days]').count(),0);
  assert.equal(await cells.nth(2).textContent(),'≥18');
  assert.equal(await cells.nth(5).textContent(),'');
  assert.equal(await cells.nth(11).textContent(),'');
  assert.equal(await cells.last().textContent(),'47');
  assert.equal(await cells.nth(16).textContent(),'12,345');
  assert.equal(await cells.nth(11).evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(255, 255, 255)');
  assert.equal(await cells.nth(0).evaluate(el=>getComputedStyle(el).borderTopStyle),'dashed');
  assert.equal(await cells.nth(16).locator('text').evaluate(el=>getComputedStyle(el).fill),'rgb(0, 0, 0)');
  assert.equal(await cells.last().evaluate(el=>el.getBoundingClientRect().height),oldHeight);
  assert.ok(await cells.nth(16).evaluate(el=>{
    const cell=el.getBoundingClientRect();
    const text=el.querySelector('text').getBoundingClientRect();
    return text.width>0 && text.left>=cell.left && text.right<=cell.right && text.top>=cell.top && text.bottom<=cell.bottom;
  }));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));

  await cells.nth(2).click();
  assert.match(await detail.innerText(),/December 3, 2026.*Perfect day.*At least 18 points \(incomplete history\)/);
  await cells.nth(4).focus();
  await page.keyboard.press(engine==='webkit' ? 'Alt+Tab' : 'Tab');
  assert.match(await detail.innerText(),/December 6, 2026.*Played.*Point total unavailable/);
  if (!mobile) {
    await cells.nth(16).hover();
    assert.match(await detail.innerText(),/December 17, 2026.*12,345 points/);
  }
  await cells.nth(11).click();
  assert.match(await detail.innerText(),/No play.*No points earned/);
  assert.match(await cells.nth(2).getAttribute('aria-label'),/At least 18 points/);

  await page.evaluate(async () => {
    window.calendarFixture={...window.calendarFixture,known_from:'2026-10-01'};
    await loadProfileActivity();
  });
  assert.equal(await state(0),'idle');
  assert.equal(await cells.nth(2).textContent(),'18');
  assert.equal(await page.locator('[data-profile-days]').count(),0);
  assert.equal(await state(2),'perfect');

  await page.evaluate(async () => {
    const {daily_points, ...old}=window.calendarFixture;
    window.calendarFixture=old;
    await loadProfileActivity();
  });
  assert.equal(await state(2),'played');
  assert.equal(await cells.nth(2).textContent(),'');
  await page.evaluate(async () => {
    Object.assign(shellAuth,{user:null,privateClient:null});
    render();
    await loadProfileActivity();
  });
  assert.equal(await page.locator('.profile-summary,.profile-calendar').count(),0);
  assert.equal(await page.locator('.profile-calendar-points,[data-progress="sudoku"]').count(),0);
  await context.close();
  console.log(engine,width,theme,'PASS');
}

(async ()=>{
  const engine=process.argv[2]||'chromium';
  const launch=process.env.DISCO_BROWSER_PATH?{executablePath:process.env.DISCO_BROWSER_PATH}:{};
  const browser=await playwright[engine].launch(launch);
  try {
    for (const width of [320,1280]) for (const theme of ['light','dark']) await test(browser,engine,width,theme);
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
