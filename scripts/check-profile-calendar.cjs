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
  week_rank:4,games_tried:null,confirmed_games_tried:26,day_streak:null
};

async function test(browser, engine, width, theme) {
  const mobile = width === 320;
  const context = await browser.newContext({ viewport:{width,height:844},isMobile:mobile,hasTouch:mobile,serviceWorkers:'block',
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
  const cells=page.locator('.profile-calendar-grid .profile-calendar-cell');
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
  assert.equal(await page.locator('.profile-calendar-grid .profile-calendar-cell[data-state="unknown"]').count(),28);
  const oldHeight=await cells.last().evaluate(el=>el.getBoundingClientRect().height);
  await page.evaluate(data=>{
    const user={id:'fixture',is_anonymous:false};
    window.calendarFixture=data;
    window.profileStatsReads=[];
    window.profileDayReads=[];
    Object.assign(shellAuth,{user,loading:false,privateClient:{rpc(name,args) {
      if (/^(mumla(?:_eng)?_my_stats|disco_(?:queens|tango|sudoku|killer)(?:_hard)?_stats)$/.test(name)) window.profileStatsReads.push(name);
      if (name==='mumla_my_stats'||name==='mumla_eng_my_stats') return {abortSignal:async()=>({data:{wins:name==='mumla_my_stats'?7:9,streak:1,best:2}})};
      if (name==='disco_tango_stats'||name==='disco_tango_hard_stats') return {abortSignal:async()=>({data:{solved:0,current_streak:0,best_streak:0}})};
      if (name==='disco_queens_hard_stats') return {abortSignal:async()=>({data:{solved:1,current_streak:1,best_streak:1}})};
      if (name==='disco_queens_stats'||name==='disco_killer_stats'||name==='disco_killer_hard_stats') return {abortSignal:async()=>({data:{solved:2,current_streak:1,best_streak:2}})};
      if (name==='disco_sudoku_stats' || name==='disco_sudoku_hard_stats') {
        const hard=name.includes('_hard_');
        return {abortSignal:async()=>({data:{solved:hard?3:12,current_streak:hard?1:4,best_streak:hard?2:8}})};
      }
      if (name==='disco_mumla_snapshot') return {data:{games:[...games.map(game=>({game:game.id,tried:true,score:1,...(game.id==='mumla'?{counted_attempt:true}:{})})),{game:'mumla-eng',tried:true,score:1,counted_attempt:true}]},error:null};
      if (name==='disco_profile_day_games') {
        if (!args || Object.keys(args).length!==1 || typeof args.p_day!=='string') throw new Error('Day request must be account-bound');
        window.profileDayReads.push(args.p_day);
        return {data:{day:args.p_day,games:args.p_day==='2026-12-17' ? [
          {game_id:'flag',points:12340},{game_id:'mumla',points:2},{game_id:'mumla-eng',points:3}
        ] : []},error:null};
      }
      if (name==='disco_profile_activity') {
        if (args!==undefined) throw new Error('The calendar request must be account-bound');
        return {data:window.calendarFixture,error:null};
      }
      return {data:{me:{user_id:user.id,score:1033}},error:null};
    }}});
    loadProfileProgress();
    return loadProfileActivity();
  },payload);
  assert.equal(await page.locator('#profile-progress,[data-progress]').count(),0);
  assert.equal(await page.getByRole('heading',{name:'Game stats',exact:true}).count(),0);
  assert.deepEqual(await page.evaluate(()=>window.profileStatsReads),[]);
  assert.equal(await page.locator('[data-metric="points"]').innerText(),'1,033');
  assert.equal(await page.locator('[data-metric="games"]').innerText(),String(await page.evaluate(()=>games.length)));
  assert.equal(await page.locator('[data-metric="games"]').getAttribute('aria-label'),null);
  assert.equal(await page.getByText('Games played',{exact:true}).count(),1);
  assert.equal(await page.locator('[data-metric="streak"]').innerText(),'1');
  assert.ok(await page.locator('[data-metric]').evaluateAll(cells=>cells.every(cell=>cell.scrollWidth<=cell.clientWidth+1 && getComputedStyle(cell).whiteSpace==='nowrap')));
  await page.evaluate(async ()=>{
    const dates=profileDates();
    window.calendarFixture={...window.calendarFixture,today:dates[27],known_from:dates[26],
      active_dates:dates.slice(-4),daily_points:Object.fromEntries(dates.slice(-4).map(day=>[day,3])),day_streak:null};
    await loadProfileActivity();
  });
  assert.equal(await page.locator('[data-metric="streak"]').innerText(),'4');
  assert.match(await page.locator('[data-metric="streak"]').getAttribute('aria-label'),/4 consecutive confirmed days/);
  await page.evaluate(async data=>{window.calendarFixture=data;await loadProfileActivity();},payload);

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

  assert.match(await cells.nth(2).getAttribute('aria-label'),/December 3, 2026.*Perfect day.*At least 18 points \(incomplete history\)/);
  assert.match(await cells.nth(5).getAttribute('aria-label'),/December 6, 2026.*Played.*Point total unavailable/);
  assert.match(await cells.nth(16).getAttribute('aria-label'),/December 17, 2026.*12,345 points/);
  assert.match(await cells.nth(11).getAttribute('aria-label'),/No play.*No points earned/);
  assert.equal(await page.locator('[data-profile-day-detail],.profile-calendar-cell[title]').count(),0);
  assert.equal(await page.locator('.profile-calendar-grid button.profile-calendar-cell').count(),7);
  assert.equal(await page.locator('.profile-calendar-grid span.profile-calendar-cell').count(),21);
  assert.equal(await page.locator('.profile-calendar-cell[data-state="idle"]:is(button),.profile-calendar-cell[data-state="unknown"]:is(button)').count(),0);
  const dayCell=cells.nth(16);
  assert.equal(await dayCell.getAttribute('aria-expanded'),'false');
  const popup=page.locator('.profile-day-popup');
  if (!mobile) {
    // Scrolling into view and hovering are separate operations: the real app
    // deliberately closes day popups on scroll. Wait for a stable viewport
    // before sending the real pointer event. Do not disable app handlers.
    await page.mouse.move(1,1);
    await dayCell.scrollIntoViewIfNeeded();
    await page.evaluate(async () => {
      let previous = '', stable = 0;
      for (let i=0; i<120 && stable<4; i++) {
        await new Promise(resolve=>requestAnimationFrame(resolve));
        const cell=document.querySelectorAll('.profile-calendar-grid .profile-calendar-cell')[16];
        const r=cell.getBoundingClientRect();
        const now=[window.scrollX,window.scrollY,r.left,r.top,r.width,r.height].join(',');
        stable=now===previous?stable+1:0;
        previous=now;
      }
      if(stable<4) throw Error('Calendar viewport did not settle');
      const cell=document.querySelectorAll('.profile-calendar-grid .profile-calendar-cell')[16];
      window.calendarHoverProbe={enters:0,leaves:0,scrolls:0};
      cell.addEventListener('pointerenter',()=>window.calendarHoverProbe.enters++);
      cell.addEventListener('pointerleave',()=>window.calendarHoverProbe.leaves++);
      document.addEventListener('scroll',()=>window.calendarHoverProbe.scrolls++,true);
    });
    await dayCell.hover();
    try {
      await popup.waitFor();
      await popup.getByText('Total: 12,345 pts',{exact:true}).waitFor();
    } catch (error) {
      const probe=await dayCell.evaluate(cell=>{
        const r=cell.getBoundingClientRect();
        const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
        return { ...window.calendarHoverProbe, hovered:cell.matches(':hover'),
          hitInside:!!hit&&cell.contains(hit), expanded:cell.getAttribute('aria-expanded'),
          popups:document.querySelectorAll('.profile-day-popup').length,
          dayReads:window.profileDayReads.length };
      });
      console.log('HOVER-DIAG:',JSON.stringify(probe));
      throw error;
    }
    await page.keyboard.press('Escape');
    await popup.waitFor({state:'detached'});
  }
  await dayCell.click();
  await popup.getByText('Total: 12,345 pts',{exact:true}).waitFor();
  assert.equal(await dayCell.getAttribute('aria-expanded'),'true');
  assert.equal(await dayCell.getAttribute('aria-controls'),await popup.getAttribute('id'));
  assert.deepEqual(await popup.locator('dt').allTextContents(),['Flags','Mumla']);
  assert.deepEqual(await popup.locator('dd').allTextContents(),['+12,340','+5']);
  assert.ok(await page.evaluate(()=>window.profileDayReads.includes('2026-12-17')));
  await page.keyboard.press('Escape');
  await popup.waitFor({state:'detached'});
  assert.equal(await dayCell.getAttribute('aria-expanded'),'false');
  assert.equal(await page.locator('.profile-calendar-detail').count(),0);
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
