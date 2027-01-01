const homeDailyGames = ['queens-star-battle', 'tango', 'mumla', 'zip', 'minesweeper', 'hashi', 'skyscrapers', 'akari', 'killer-sudoku-daily', 'sudoku-daily', 'daily-flags'];
// Keep catalogue membership and daily progress separate from promotional visibility.
const homeUnpromotedGames = new Set(['killer-sudoku-daily','sudoku-daily']);
const homeCarouselGames = homeDailyGames.filter(id => !homeUnpromotedGames.has(id));
const queensHard = 'queens-star-battle-hard';
const tangoHard = 'tango-hard';
const zipHard = 'zip-hard';
const minesweeperHard = 'minesweeper-hard';
const hashiHard = 'hashi-hard';
const skyscrapersHard = 'skyscrapers-hard';
const akariHard = 'akari-hard';
const killerDailyHard = 'killer-sudoku-daily-hard';
const sudokuDailyHard = 'sudoku-daily-hard';
const dualDailyGames = ['tango','zip','minesweeper','queens-star-battle','hashi','skyscrapers','akari','sudoku-daily','killer-sudoku-daily'];
const dailyPuzzles = [...homeDailyGames, 'mumla-eng', queensHard, tangoHard, zipHard, minesweeperHard, hashiHard, skyscrapersHard, akariHard, killerDailyHard, sudokuDailyHard];

function queensDaily(daily) { return dualDaily(daily,'queens-star-battle'); }
function dualDaily(daily,id) {
  const modes = [daily?.[id], daily?.[id+'-hard']];
  if (modes.every(m => !m)) return null;
  const known = modes.every(m => m?.available === true && typeof m.done === 'boolean');
  const started = modes.some(m => m?.started || m?.done);
  return {
    available: known || started || (modes.every(m => m?.available === false) ? false : undefined),
    started, done: known && modes.every(m => m.done),
    won: known && modes.every(m => m.done && m.won !== false),
    keep_streak: known && modes.some(m=>m.keep_streak),
  };
}
function mumlaDaily(daily) {
  const modes = [daily?.mumla, daily?.['mumla-eng']];
  if (modes.every(mode=>!mode)) return null;
  const known = modes.every(mode=>mode?.available===true &&
    Number.isSafeInteger(mode.attempts) && mode.attempts>=0 && mode.attempts<=6 &&
    typeof mode.done==='boolean' && typeof mode.won==='boolean');
  const started = modes.some(mode=>mode?.attempts>0 || mode?.done===true);
  return { available:known?true:modes.every(mode=>mode?.available===false)?false:undefined,
    started, done:known&&modes.every(mode=>mode.done), won:known&&modes.every(mode=>mode.won),
    keep_streak:known&&modes.some(mode=>mode.keep_streak) };
}
function dailyGameStatus(daily, loading, id) {
  if (id!=='mumla') return homeDailyStatus(dualDailyGames.includes(id)?dualDaily(daily,id):daily?.[id],loading,id);
  const mode = mumlaDaily(daily), pending = !mode&&loading, known = mode?.available===true;
  const complete = known&&mode.done;
  return { known, complete, pending, label:pending?'Loading…':mode?.available===false?'Puzzle unavailable':
    !known?'Open game':complete?(mode.won?'Solved':'Not solved today'):
    mode.started?'Continue':mode.keep_streak?'Play · keep streak':'Play' };
}
const homeWeekRoute = '#rankings/overall/week';
let homeState;
// Complete rotation per account on this browser, across reloads.
const homeDiscoverStorage = 'disco-home-discover-rotation-v2:';
const homeDiscoverMemory = new Map();

function homeDailyStatus(daily, loading = true, id) {
  if (id === 'daily-flags' || dualDailyGames.includes(id) || id === queensHard || id === tangoHard || id === zipHard || id === minesweeperHard || id === hashiHard || id === skyscrapersHard || id === akariHard || id === killerDailyHard || id === sudokuDailyHard) {
    const pending = !daily && loading;
    const known = daily?.available === true && typeof daily.done === 'boolean';
    const complete = known && daily.done;
    const label = pending ? 'Loading…' : daily?.available === false ? 'Puzzle unavailable' : !known ? 'Open game'
      : complete ? (daily.won === false ? 'Not solved today' : 'Solved') : daily.started ? 'Continue' : daily.keep_streak ? 'Play · keep streak' : 'Play';
    return {known,complete,pending,label};
  }
  const count = progressCount(daily?.attempts);
  const known = daily?.available === true && count !== null && count <= 6;
  const complete = known && daily.done === true;
  const pending = !daily && loading;
  const label = pending ? 'Loading…' : daily?.available === false ? 'Puzzle unavailable' : !known ? 'Open game'
    : complete ? (daily.won ? 'Solved' : 'Not solved today')
      : count > 0 ? 'Continue' : daily.keep_streak ? 'Play · keep streak' : 'Play';
  return { known: known && typeof daily.done === 'boolean', complete, pending, label };
}

// Keep Daily cards in one horizontally scrollable row on Home, Games and guest Home.
function dailyCarouselMarkup(trackClass, attributes, cards = '', period = 'daily') {
  const arrow = (direction, label, path) => `<button class="daily-carousel-arrow" type="button" data-daily-slide="${direction}" aria-label="${label}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg></button>`;
  return `<div class="daily-carousel">${arrow(-1, 'Previous '+period+' games', 'M15 5l-7 7 7 7')}<div class="${trackClass} daily-carousel-track" ${attributes}>${cards}</div>${arrow(1, 'Next '+period+' games', 'M9 5l7 7-7 7')}</div>`;
}

// Scroll one real card at a time, then rotate the links off-screen.
// No cloned links, and both directions wrap without a visible jump.
const dailyMotion = new WeakMap();

function dailyLeadingIndex(track) {
  const left = track.getBoundingClientRect().left;
  let index = 0, distance = Infinity;
  for (const [i, card] of Array.from(track.children).entries()) {
    const d = Math.abs(card.getBoundingClientRect().left - left);
    if (d < distance) { index = i; distance = d; }
  }
  return index;
}

function dailyRotate(track, index) {
  const cards = Array.from(track.children);
  if (!cards.length) return;
  const offset = ((index % cards.length) + cards.length) % cards.length;
  if (offset) track.append(...cards.slice(0, offset));
  track.scrollLeft = 0;
}

// Finish an in-flight slide before replacing its cards or starting a touch swipe.
function dailySettle(track) {
  const motion = dailyMotion.get(track);
  if (!motion) return;
  const pending = motion.queue.reduce((sum, step) => sum + step, 0);
  motion.queue.length = 0;
  motion.finish();
  if (pending) dailyRotate(track, pending);
}

function dailySlide(track, direction) {
  if (track.children.length < 2) return;
  dailySettle(track);
  dailyRotate(track, dailyLeadingIndex(track) + direction);
}

// Choose a different starting game on each visit, independently for Daily and Weekly.
// Keep the original circular order so the arrows and swipes work as before.
function dailyRandomize(track, random = Math.random, avoidVisible = false) {
  dailySettle(track);
  const cards = Array.from(track.children);
  if (!cards.length) return;
  const period = track.hasAttribute('data-library-weekly-cards') ? 'weekly' : 'daily';
  const key = 'disco-carousel-start:' + period;
  let previous;
  try { previous = sessionStorage.getItem(key); } catch { /* Storage is optional. */ }
  const visible = avoidVisible ? cards[dailyLeadingIndex(track)]?.getAttribute('href') : null;
  let candidates = cards.filter(card => card.getAttribute('href') !== previous && card.getAttribute('href') !== visible);
  if (!candidates.length) candidates = cards.filter(card => card.getAttribute('href') !== visible);
  if (!candidates.length) candidates = cards;
  const card = candidates[Math.floor(random() * candidates.length)];
  dailyRotate(track, cards.indexOf(card));
  try { sessionStorage.setItem(key, card.getAttribute('href')); } catch { /* Storage is optional. */ }
}
function dailyInitialStart(track) {
  const index = Array.from(track.children).findIndex(card => card.getAttribute('href') === track.dailyStartHref);
  if (index >= 0) dailyRotate(track, index);
  else dailyRandomize(track);
  delete track.dailyStartHref;
}
// An auth repaint of the same view isn't a new visit.
function carryPuzzleStarts(root, previousRoot) {
  if (!previousRoot || previousRoot === root) return;
  const oldTracks = previousRoot.querySelectorAll('.daily-carousel-track');
  root.querySelectorAll('.daily-carousel-track').forEach((track, i) => {
    track.dailyStartHref = oldTracks[i]?.firstElementChild?.getAttribute('href');
  });
}

// Keep the visible starting game when the daily snapshot updates.
function dailyPaint(track, markup) {
  if (track.homeMarkup === markup) return;
  dailySettle(track);
  const leading = track.children[dailyLeadingIndex(track)]?.getAttribute('href');
  const focused = track.contains(document.activeElement) ? document.activeElement.closest('a')?.getAttribute('href') : null;
  homePaint(track, markup);
  const index = Array.from(track.children).findIndex(card => card.getAttribute('href') === leading);
  if (index >= 0) dailyRotate(track, index);
  else dailyInitialStart(track);
  if (focused) Array.from(track.children).find(card => card.getAttribute('href') === focused)?.focus({ preventScroll: true });
}

document.addEventListener('click', event => {
  const arrow = event.target.closest('[data-daily-slide]');
  if (!arrow) return;
  const track = arrow.closest('.daily-carousel').querySelector('.daily-carousel-track');
  dailySlide(track, Number(arrow.dataset.dailySlide) > 0 ? 1 : -1);
});

// Use the same circular navigation for swipes, including at the first card.
let dailyTouch = null;
let dailySuppressClick = 0;
document.addEventListener('pointerdown', event => {
  if (event.pointerType !== 'touch') return;
  const track = event.target.closest('.daily-carousel-track');
  dailyTouch = track ? { track, id: event.pointerId, x: event.clientX, y: event.clientY } : null;
}, { passive: true });
document.addEventListener('pointerup', event => {
  const touch = dailyTouch;
  if (!touch || touch.id !== event.pointerId) return;
  dailyTouch = null;
  const dx = event.clientX - touch.x, dy = event.clientY - touch.y;
  if (Math.abs(dx) < 30 || Math.abs(dx) <= Math.abs(dy)) return;
  dailySuppressClick = Date.now() + 400;
  dailySlide(touch.track, dx < 0 ? 1 : -1);
}, { passive: true });
document.addEventListener('pointercancel', () => { dailyTouch = null; });
document.addEventListener('click', event => {
  if (Date.now() < dailySuppressClick && event.target.closest('.daily-carousel-track')) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
}, true);

// Home and Games share the exact same daily banner and visual status states.
function dailyBoxMarkup(prefix, cards = '') {
  return `<section class="library-daily-box" aria-labelledby="${prefix}-daily-title">
      <div class="library-section-heading"><div><h2 id="${prefix}-daily-title">Daily</h2></div></div>
      ${dailyCarouselMarkup('library-grid', `data-${prefix}-day-cards`, cards)}
    </section>`;
}

// Terminal outcomes have no visible subtitle. A check means both modes were solved,
 // not just that today's attempts are finished.
function dailyCompletionCheck(hidden = false) {
  return `<svg class="daily-completion-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${hidden ? ' hidden' : ''}><path d="m5 12 4 4L19 6"/></svg>`;
}
function dailyStatusContent(label, pending = false) {
  return label === 'Solved' || label === 'Not solved today' ? '' :
    `<small${pending ? ' aria-busy="true"' : ''}>${label}</small>`;
}
// Home links explicitly carry their source; the site deliberately suppresses
// referrers. A direct daily-game selection starts Normal, independent of the
// last mode stored by the game. The Daily Disco Continue CTA can request Hard.
function homeGameHref(game, mode = 'normal') {
  return game.url + '?from=home' + (dualDailyGames.includes(game.id) ? '#daily-' + mode : '');
}
function dailyCard(game, label, complete, pending, fromHome = false) {
  return `<a class="library-daily-link${complete ? ' is-done' : ''}${pending ? ' is-loading' : ''}" href="${fromHome ? homeGameHref(game) : game.url}" ${label === 'Solved' || label === 'Not solved today' ? `aria-label="${escapeRankingText(game.name + ', ' + label)}"` : ''}>
    ${graphic(game.art, 'sticker')}<span class="daily-card-copy"><strong>${game.name}</strong> ${dailyStatusContent(label,pending)}</span>${label === 'Solved' ? dailyCompletionCheck() : ''}</a>`;
}
function dailyBoxCards(daily, loading, keepStreak = false) {
  return homeCarouselGames.map(id => {
    const game = games.find(item => item.id === id);
    const status = dailyGameStatus(daily, loading, id);
    const label = !keepStreak && status.label === 'Play · keep streak' ? 'Play' : status.label;
    return dailyCard(game,label,status.complete,status.pending);
  }).join('');
}


const dailyDefaults = dualDailyGames.slice(0,7);
function validDailySelection(ids) {
  return Array.isArray(ids) && ids.length === 7 && new Set(ids).size === 7 &&
    ids.every(id => dualDailyGames.includes(id));
}
function dailyGame(id) { return games.find(game => game.id === id); }
function discoBody(prefix, personal, loading, daily, round, refreshing = false, refreshFailed = false) {
  const ids = validDailySelection(round?.games) ? round.games : dailyDefaults;
  const live = personal && round?.active && !loading && Array.isArray(round.normal) && Array.isArray(round.hard);
  const mark = { solved:'✓', lost:'×', started:'◐', open:'·', unavailable:'–', unknown:'?' };
  const labels = { solved:'Solved', lost:'Not solved', started:'In progress', open:'Open', unavailable:'Unavailable', unknown:'Unknown' };
  const rows = ids.map(id => {
    const game = dailyGame(id);
    const modes = ['normal','hard'].map(mode => {
      const row = daily?.[id + (mode==='hard'?'-hard':'')];
      if (loading) return 'unknown';
      if (!personal) return 'open';
      if (live && round[mode].includes(id)) return 'solved';
      if (row?.available === false) return 'unavailable';
      if (row?.done && row.won===false) return 'lost';
      if (row?.started && !row.done) return 'started';
      return live ? 'open' : 'unknown';
    });
    const [n,h] = modes.map(x=>x==='solved');
    const state = n && h ? 'both' : n ? 'normal' : h ? 'hard' : 'open';
    const label = escapeRankingText(game.name + ', Normal ' + labels[modes[0]] + ', Hard ' + labels[modes[1]]);
    return {game,modes,state,label};
  });
  const [n,h] = [0,1].map(i=>rows.filter(r=>r.modes[i]==='solved').length);
  // Resume the exact mode first. Otherwise finish Normal before starting Hard.
  const choices = [0,1].flatMap(index=>rows.map(row=>({
    game:row.game, mode:index?'Hard':'Normal', state:row.modes[index]
  })));
  const target = ['started','open','unknown'].map(state=>choices.find(c=>c.state===state)).find(Boolean);
  const ready = live || (!personal && !loading);
  const action = round?.locked || n+h ? 'Continue' : 'Play';
  return `<div class="library-section-heading"><h2 id="${prefix}-daily-title">Daily Disco</h2><strong>${live && n+h===14?'Perfect Daily Disco · +2 pts':n===7?'Normal complete · +1 pt':h===7?'Hard complete · +1 pt':'+1 pt per full set'}</strong></div>
    <div class="disco-count"><b>${ready?n:'–'}/7 Normal</b><b>${ready?h:'–'}/7 Hard</b></div>
    <div class="disco-track">${rows.map(({state,label,modes})=>`<span class="home-daily-square" data-state="${state}" role="img" aria-label="${label}" title="${label}">${modes.map(m=>mark[m]).join('')}</span>`).join('')}</div>
    <div class="disco-next"><span>${ready ? `${7-n} Normal · ${7-h} Hard left${refreshing?' · Updating…':refreshFailed?' · Last checked':''}` : loading?'Loading…':round?'Bonus inactive':'Progress unavailable'}</span>
    ${target ? `<a href="${homeGameHref(target.game,target.mode.toLowerCase())}">${action} ${escapeRankingText(target.game.name)} · ${target.mode} →</a>` : '<a href="#games/daily">Explore →</a>'}</div>
    <div class="disco-cards" data-${prefix}-day-cards>${rows.map(({game,label,modes})=>`<a data-home-daily-game="${game.id}" href="${homeGameHref(game)}" aria-label="${label}">
      ${graphic(game.art,'sticker')}<strong>${escapeRankingText(game.name)}</strong>
      <span>${modes.map((m,i)=>`<b class="home-daily-mode" data-mode-state="${m}">${i?'H':'N'} ${mark[m]}</b>`).join('')}</span></a>`).join('')}</div>
    <div class="disco-links"><button type="button" data-customize-disco>Customize Daily Disco</button><a href="#games/daily">Explore all daily games</a></div>`;
}
function homeDailyPanelMarkup(prefix, personal=false, loading=false) {
  return `<section class="library-daily-box home-daily-panel${prefix==='guest'?' guest-home-daily':''}"${prefix==='guest'?' id="guest-home-mumla" tabindex="-1"':''} data-home-daily-panel aria-labelledby="${prefix}-daily-title">${discoBody(prefix,personal,loading)}</section>`;
}
const discoPanels = new WeakMap();
function paintHomeDailyPanel(root,prefix,daily,loading,personal,round,refreshing=false,refreshFailed=false) {
  const panel = root.querySelector('[data-home-daily-panel]');
  if (!panel) return;
  const body = discoBody(prefix,personal,loading,daily,round,refreshing,refreshFailed);
  if (discoPanels.get(panel)?.body !== body) homePaint(panel,body);
  discoPanels.set(panel,{body,root,prefix,daily,personal,round,loading,refreshing,refreshFailed});
}
document.addEventListener('click', event => {
  const button = event.target.closest('[data-customize-disco]');
  if (!button) return;
  const panel = button.closest('[data-home-daily-panel]');
  const state = discoPanels.get(panel);
  const round = state?.round;
  const user = shellAuth.user;
  const canSave = user && round && !state.loading && !state.refreshing && !state.refreshFailed && !shellAuth.rechecking && sharesGameSession && !previewGoogleReadOnly;
  let selection = [...(validDailySelection(round?.next)?round.next:dailyDefaults)];
  const dialog = document.createElement('dialog');
  dialog.className = 'disco-picker';
  dialog.setAttribute('aria-labelledby','disco-customize');
  dialog.innerHTML = `<form method="dialog"><button aria-label="Close">×</button></form>
    <h2 id="disco-customize">Customize Daily Disco</h2>
    <p>${!user?'Sign in or play a game to save your selection.':!canSave?'Saving unavailable in this session.':round.locked?'Today is locked. Changes start next game day.':'Choose seven games. Your first saved move locks today’s set.'}</p>
    ${dualDailyGames.map(id=>`<label><input type="checkbox" value="${id}">${escapeRankingText(dailyGame(id).name)}</label>`).join('')}
    <output aria-live="polite"></output><footer><button type="button">Reset to defaults</button><button type="button">Save</button></footer>`;
  panel.append(dialog);
  dialog.onclose = () => { dialog.remove(); panel.querySelector('[data-customize-disco]')?.focus(); };
  const [reset,save] = dialog.querySelectorAll('footer button');
  const message = dialog.querySelector('output');
  function paint() {
    for (const box of dialog.querySelectorAll('input')) {
      box.checked = selection.includes(box.value);
      box.disabled = !box.checked && selection.length>=7;
    }
    message.textContent = selection.length+' / 7 selected'+(selection.length===7?' · Uncheck one to swap':'');
    save.disabled = !canSave || !validDailySelection(selection);
  }
  dialog.onchange = ({target}) => {
    selection = target.checked ? [...selection,target.value] : selection.filter(id=>id!==target.value);
    paint();
  };
  reset.onclick = () => { selection=[...dailyDefaults]; paint(); };
  save.onclick = async () => {
    if (!canSave || shellAuth.rechecking || user.id!==shellAuth.user?.id || save.disabled) return;
    dialog.querySelectorAll('input, footer button').forEach(el=>el.disabled=true);
    try {
      const {data,error} = await shellAuth.privateClient.rpc('disco_daily_customize',{p_games:selection});
      if (error || !validDailySelection(data?.games)) throw new Error();
      if (!panel.isConnected || user.id!==shellAuth.user?.id || shellAuth.rechecking) return;
      dialog.close();
      if (state.prefix==='home') {
        if (homeState.snapshot) homeState.snapshot.daily_disco = data;
        refreshHome(homeState);
      } else readGuestHome(guestHomeState);
      paintHomeDailyPanel(state.root,state.prefix,state.daily,false,true,data);
      panel.querySelector('[data-customize-disco]')?.focus();
    } catch {
      reset.disabled=false;
      paint();
      message.textContent='Could not save. Try again.';
    }
  };
  paint();
  dialog.showModal();
});

function homeDescription(game) {
  return game.id === 'va' ? 'Match uncommon Swedish words to their meanings.' : game.description;
}

function homeFeatured() {
  const eligible = featuredGames.filter(item => !homeUnpromotedGames.has(item.id));
  const game = eligible.find(item => item.id === homeFeaturedGame.id) ?? eligible[0];
  if (!game) return '';
  const category = categories.find(item => item.id === game.category);
  return `<a class="home-featured home-${game.category}" href="${homeGameHref(game)}" data-featured-game="${game.id}">
    <div><span class="home-featured-badge">${game.newRelease === true ? 'NEW · Try it first' : 'Featured game'}</span>
      <h2>${escapeRankingText(game.name)}</h2><p>${escapeRankingText(homeDescription(game))}</p>
      <span class="home-label">${category.name}</span></div>${graphic(game.art, 'home-featured-art')}
  </a>`;
}

function homeFooter() {
  return `<footer class="profile-policy-links"><a class="inline-link" href="/about">About</a>
      <a class="inline-link" href="/faq">FAQ</a><a class="inline-link" href="/privacy">Privacy</a>
      <a class="inline-link" href="/terms">Terms</a><a class="inline-link" href="/credits">Credits</a>
      <a class="inline-link" href="/contact">Contact</a></footer>`;
}

const libraryWeeklyGames = ['sudoku', 'killer-sudoku', 'nonogram', 'kakuro', 'discodoku', 'battleships', 'slitherlink'];
function weeklyBoxMarkup(cards = '') {
  return `<section class="library-daily-box library-weekly-box" aria-labelledby="library-weekly-title">
    <div class="library-section-heading"><div><h2 id="library-weekly-title">Weekly</h2></div></div>
    ${dailyCarouselMarkup('library-grid','data-library-weekly-cards',cards,'weekly')}
  </section>`;
}
function libraryWeeklyReset(now) {
  const date = new Date(now);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + (8 - date.getUTCDay()) % 7 + (date.getUTCDay() === 1 ? 7 : 0));
}
function weeklyBoxStatus(normal, hard, loading) {
  if (normal === 'solved' && hard === 'solved') return 'Solved';
  if ([normal, hard].some(value => ['play', 'continue', 'solved'].includes(value))) return 'Continue';
  if (normal === 'unavailable' || hard === 'unavailable') return 'Unavailable';
  return loading ? 'Loading…' : 'Open game';
}
function paintWeeklyBox(state) {
  const root = state.root;
  const status = id => state.weekly?.[id]?.status;
  dailyPaint(root.querySelector('[data-library-weekly-cards]'), libraryWeeklyGames.map(id => {
    const game = games.find(item => item.id === id);
    const normal = status(id), hard = status(id + '-hard');
    const complete = status(id) === 'solved' && status(id + '-hard') === 'solved';
    const pending = state.loading && !normal && !hard;
    const label = weeklyBoxStatus(normal, hard, state.loading);
    return dailyCard(game,label,complete,pending,root.matches('.guest-home, .home-returning'));
  }).join(''));
}
function home() {
  return `<div class="home-returning">
    <section aria-labelledby="home-greeting"><h1 id="home-greeting">${homeGreeting(new Date().getHours())}</h1>
      <p class="home-intro" data-home-intro>Pick a game and give it a go.</p></section>
    ${homeDailyPanelMarkup('home',true,true)}
    ${weeklyBoxMarkup()}
    <section aria-labelledby="home-continue"><h2 id="home-continue">Continue</h2><div class="home-continue" data-home-continue></div></section>
    ${homeFeatured()}
    <a class="home-week" href="${homeWeekRoute}" hidden>
      <span class="home-week-icon">${graphic('trophy', 'sticker')}</span>
      <span><span class="home-label">Your week</span><strong data-home-week>Sign in to see your rank</strong></span>
      <span class="home-week-link">Leaderboard</span></a>
    <section class="home-discover-section" aria-labelledby="home-discover">
      <div class="home-discover-header"><h2 id="home-discover">Discover games</h2>
        <button class="home-discover-shuffle" type="button" data-home-shuffle aria-label="Shuffle games" disabled><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h3c5 0 7 12 12 12h3m-4-4 4 4-4 4M3 18h3c2 0 3-2 4-4m4-4c1-2 2-4 4-4h3m-4-4 4 4-4 4"/></svg><span>Shuffle</span></button>
      </div>
      <div class="home-discover-track" id="home-discover-track" data-home-discover tabindex="0" aria-label="Suggested games"></div>
      <span class="home-discover-announcement" role="status" data-home-discover-status></span>
    </section>
    <section id="home-game-search" aria-labelledby="all-games"><h2 id="all-games"><label for="home-search">All ${games.length} games</label></h2>
      <div class="home-search">
        <svg viewBox="0 0 18 18" aria-hidden="true"><circle cx="7.5" cy="7.5" r="5.5"/><path d="m12 12 4 4"/></svg>
        <input id="home-search" type="search" placeholder="Search games" autocomplete="off">
      </div>
      <div class="home-search-results" data-home-search-results hidden><p role="status"></p><div></div></div>
      <nav class="home-categories" aria-label="Game categories">${categories.map(category => `<a class="home-${category.id}" href="${categoryPageHref(category.id)}">${category.name}
        <span aria-label="${games.filter(game => game.category === category.id).length} games">${games.filter(game => game.category === category.id).length}</span></a>`).join('')}</nav>
    </section>
    ${homeFooter()}
  </div>`;
}

function homeDisplayName() {
  const name = shellAuth.profile?.username?.trim();
  return name && !name.includes('@') && shellAuth.user && !shellAuth.user.is_anonymous ? name : '';
}

function homeGreeting(hour) {
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
}

function homeHeader(root, streak) {
  const masthead = document.querySelector('.masthead');
  masthead.classList.toggle('home-masthead', !!root);
  if (!root) {
    masthead.querySelector('.home-account')?.remove();
    return;
  }
  const name = homeDisplayName();
  const initials = name ? name.split(/\s+/u).slice(0, 2).map(word => Array.from(word)[0].toLocaleUpperCase('en')).join('')
    : shellAuth.user ? 'G' : '';
  const displayStreak = progressCount(streak);
  const details = `
    ${displayStreak !== null ? `<span class="home-streak" aria-label="Day streak: ${displayStreak}">
      <svg viewBox="0 0 14 16" aria-hidden="true"><path d="M7 1c1 3 5 5 5 9a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-8z"/></svg>${rankingScores.format(displayStreak)}</span>` : ''}
    <a href="#profile" aria-label="Profile" class="home-avatar">${initials ? escapeRankingText(initials) : graphic('profile', 'icon')}</a>`;
  let account = masthead.querySelector('.home-account');
  if (!account) {
    account = document.createElement('div');
    account.className = 'home-account';
    masthead.append(account);
  }
  homePaint(account, details);
}

function homeProgressCard(game, row, flagBoard) {
  const count = progressCount(row?.score);
  const rawTotal = progressCount(row?.total) ?? fixedCompletionTotals[game.id];
  const total = rawTotal > 0 && count !== null && count <= rawTotal ? rawTotal : null;
  const unit = leaderboardSources[game.id]?.unit;
  const unitLabel = unit === 'play-off points' ? 'perfect play-offs' : unit === 'words' ? 'words solved' : unit;
  const score = count !== null && unitLabel
    ? `${rankingScores.format(count)}${total ? ' / ' + rankingScores.format(total) : ''} ${unitLabel}` : '';
  let note = row?.active_run ? 'Play-off in progress' : '';
  if (game.id === 'flag' && flagBoard?.status === 'ok' && flagBoard.me?.score === count &&
    Number.isSafeInteger(flagBoard.leader?.score) && flagBoard.leader.score > count) {
    note = `${rankingScores.format(flagBoard.leader.score - count)} flags to match the leader`;
  }
  return `<a class="home-continue-card home-${game.category}" href="${homeGameHref(game)}" data-home-game="${game.id}">
    <span class="home-continue-icon">${graphic(game.art, 'sticker')}</span>
    <span class="home-continue-info"><strong>${escapeRankingText(game.name)}</strong>
      ${note ? `<span class="home-meta">${note}</span>` : ''}
      ${total ? `<progress max="${total}" value="${count}" aria-label="${escapeRankingText(score)}"></progress>` : ''}
      ${score ? `<span class="home-meta">${escapeRankingText(score)}</span>` : ''}</span>
    <span class="home-play-icon">${graphic('play', 'icon')}</span>
  </a>`;
}

const homeDiscoveryCopy = {
  'basketball-play-offs': 'Pick the winners. Relive the play-offs.',
  'hockey-play-offs': 'Who made it through the play-offs?',
  'football-play-offs': 'Predict the winners of historic knockouts.',
  cities: 'Identify countries by city and population.',
  'football-stadiums': 'Name the club from its stadium.',
  'football-kits': 'Recognize clubs from their iconic kits.',
  artist: 'Spot the artist from their albums.',
  movie: 'Five actors. Name the film.',
  what: 'Unusual words. Can you crack them?',
  va: 'Kluriga svenska ord, fem alternativ.',
  career: 'Follow the clubs. Name the player.',
  flag: 'Spot the flag. Name the country.',
  'daily-flags': 'Ten flags. One perfect daily challenge.',
  capitals: 'Match the capital to its country.',
  airport: 'Can you recognize the runway?',
  war: 'Two opposing sides. Name the war.',
  elections: 'Name the year from the map.',
  f1: 'Recognize the circuit from its shape.',
  countries: '197 shapes. How many can you place?',
  'us-states': 'Can you place all 50 states?',
  'team-colors': '124 teams. Four leagues. One scarf.',
  elements: 'Can you complete the periodic table?',
  'mlb-ballparks': 'Name the ballpark from its dimensions.',
  sudoku: 'Two new grids every Monday.',
  'car-plates': 'Identify countries from their license plates.',
  'killer-sudoku': 'Solve Sudoku with cage sums.',
  'killer-sudoku-daily': 'New Killer Sudoku puzzles every day.',
  'sudoku-daily': 'Two new Sudoku grids every day.',
  'queens-star-battle': 'Place disco balls without breaking the rules.',
  tango: 'Balance stars and disco balls.',
  zip: 'Connect the numbers in one continuous path.',
  minesweeper: 'Reveal safe squares and avoid hidden mines.',
  hashi: 'Connect every island with bridges.',
  skyscrapers: 'Place buildings to match the visibility clues.',
  akari: 'Light the board with disco balls.',
  nonogram: 'Reveal a new hidden picture every Monday.',
  kakuro: 'Match the sums. New puzzles every Monday.',
  discodoku: 'Solve arithmetic cages. New puzzles every Monday.',
  battleships: 'Find the hidden fleet every Monday.',
  slitherlink: 'Draw a new closed loop every Monday.',
  mumla: 'Five letters. Six tries. Swedish and English words.'
};

function homeDiscoveryCard(game, state) {
  const category = categories.find(item => item.id === game.category);
  const row = state.discoveryRows?.get(game.id);
  const score = progressCount(row?.score);
  const total = progressCount(row?.total) ?? fixedCompletionTotals[game.id];
  const tried = row?.tried === true || score > 0 || row?.active_run === true;
  const untried = row?.history_complete === true && row.tried === false && score === 0;
  const rank = state.discoveryRanks?.get(game.id);
  const badge = game.newRelease === true ? ['new','New'] : untried ? ['untried','Not tried yet'] :
    rank ? ['rank', "You’re #" + rankingScores.format(rank)] : tried ? ['played','Played'] : null;
  const unit = leaderboardSources[game.id]?.unit;
  const label = unit === 'play-off points' ? 'play-offs' : unit;
  const scoreUnit = unit === 'play-off points' ? 'perfect play-offs' : label;
  const size = total > 0 && label ? rankingScores.format(total) + ' ' + label : '';
  const progress = tried && score !== null && label ?
    (total > 0 && score <= total ? rankingScores.format(score) + ' / ' + rankingScores.format(total) + ' ' + scoreUnit : rankingScores.format(score) + ' ' + scoreUnit) : size;
  return `<a class="home-discover-card home-${game.category}" href="${homeGameHref(game)}" data-home-game="${game.id}">
    <span class="home-discover-top"><span class="home-discover-tile">${graphic(game.art, 'home-discover-art')}</span>
      <span class="home-discover-badge"${badge ? ' data-status="' + badge[0] + '"' : ' hidden'}>${badge ? escapeRankingText(badge[1]) : ''}</span></span>
    <span class="home-label">${category.name}${game.id === 'va' ? ' · Svenska' : ''}</span>
    <strong>${escapeRankingText(game.name)}</strong>
    <span class="home-discover-description">${escapeRankingText(homeDiscoveryCopy[game.id] || 'Give this game a go.')}</span>
    <span class="home-discover-bottom"><span class="home-discover-facts">${escapeRankingText(progress)}</span><span class="home-play-icon">${graphic('play', 'icon')}</span></span></a>`;
}

function paintHomeDiscovery(state) {
  const discover = state.root.querySelector('[data-home-discover]');
  const picks = state.discovery?.picks;
  const focused = document.activeElement?.closest?.('.home-discover-card')?.dataset.homeGame;
  const scroll = discover.scrollLeft;
  homePaint(discover, picks ? picks.map(game => homeDiscoveryCard(game, state)).join('')
    : '<p class="home-meta home-discover-loading" role="status">Loading games…</p>');
  discover.scrollLeft = scroll;
  if (focused && !discover.contains(document.activeElement)) discover.querySelector('[data-home-game="' + focused + '"]')?.focus({preventScroll:true});
  state.root.querySelector('[data-home-shuffle]').disabled = !picks?.length;
}

// Read only ranks for the currently suggested played games, never all catalogue games.
async function readHomeDiscoveryRanks(state) {
  const { signal } = state.request || {};
  if (!signal || signal.aborted || !state.user || state.user.is_anonymous || !state.discovery) return;
  const client = shellAuth.privateClient;
  if (!client) return;
  const ranks = state.discoveryRanks ??= new Map();
  const requested = state.discoveryRankRequested ??= new Set();
  const ids = state.discovery.picks.filter(game => {
    const row = state.discoveryRows?.get(game.id);
    return progressCount(row?.score) > 0 && game.newRelease !== true && !requested.has(game.id);
  }).map(game => game.id);
  for (const id of ids) requested.add(id);
  await Promise.all(ids.map(async id => {
    const board = await homeRead(client, 'disco_leaderboard_page', {p_game:id, p_limit:1}, signal);
    if (signal.aborted || state !== homeState || shellAuth.user?.id !== state.user.id) return;
    const mine = board?.status === 'ok' ? rankingEntry(board.me) : null;
    ranks.set(id, mine?.pos ?? null);
  }));
  if (!signal.aborted && state === homeState && state.root.isConnected && shellAuth.user?.id === state.user.id) paintHomeDiscovery(state);
}

function pickHomeDiscovery(choices, deprioritized, untried, rotation = {}, random = Math.random) {
  const ids = new Set(choices.map(game => game.id));
  const seen = new Set(Array.isArray(rotation.seen) ? rotation.seen.filter(id => ids.has(id)) : []);
  const previous = new Set(Array.isArray(rotation.last) ? rotation.last.filter(id => ids.has(id)) : []);
  const shuffled = [...choices];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  const picks = [], picked = new Set(), categories = new Set();
  while (picks.length < Math.min(4, choices.length)) {
    if (seen.size === ids.size) seen.clear();
    const available = shuffled.filter(game => !seen.has(game.id) && !picked.has(game.id));
    if (!available.length) break;
    // Category variety and untried games are preferences, never exclusions.
    available.sort((a,b) => Number(previous.has(a.id)) - Number(previous.has(b.id)) ||
      Number(categories.has(a.category)) - Number(categories.has(b.category)) ||
      Number(deprioritized.has(a.id)) - Number(deprioritized.has(b.id)) ||
      Number(untried.has(b.id)) - Number(untried.has(a.id)));
    const game = available[0];
    picks.push(game); picked.add(game.id); seen.add(game.id); categories.add(game.category);
  }
  return { picks, rotation: { seen: [...seen], last: picks.map(game => game.id) } };
}
function readHomeDiscoverRotation(user) {
  const key = homeDiscoverStorage + (user?.id || 'unsigned');
  try {
    const saved = JSON.parse(localStorage.getItem(key) || 'null');
    if (saved && Array.isArray(saved.seen) && Array.isArray(saved.last)) return saved;
  } catch { /* Storage is optional. */ }
  return homeDiscoverMemory.get(key) || {};
}
function writeHomeDiscoverRotation(user, rotation) {
  const key = homeDiscoverStorage + (user?.id || 'unsigned');
  homeDiscoverMemory.set(key, rotation);
  try { localStorage.setItem(key, JSON.stringify(rotation)); } catch { /* In-memory fallback. */ }
}

function homePaint(element, markup) {
  if (element.homeMarkup === markup) return;
  element.homeMarkup = markup;
  element.innerHTML = markup;
}

function renderHomeGames(state) {
  const { root, snapshot } = state;
  const rows = new Map(displayRows(snapshot?.games || [], 'game').map(row => [row.game, row]));
  const featured = root.querySelector('[data-featured-game]')?.dataset.featuredGame;
  const choices = games.filter(game => !homeDailyGames.includes(game.id) && !libraryWeeklyGames.includes(game.id));
  const eligible = new Map(choices.map(game => [game.id, game]));
  const recent = [...rows.values()].filter(row => {
    const total = progressCount(row.total) ?? fixedCompletionTotals[row.game];
    return eligible.has(row.game) && (row.active_run || ((row.tried || row.score > 0) && (!total || row.score < total)));
  }).slice(0, 2).map(row => eligible.get(row.game));
  const starters = choices.filter(game => !rows.get(game.id)?.tried && !(rows.get(game.id)?.score > 0) && game.id !== featured).slice(0, 2);
  homePaint(root.querySelector('[data-home-continue]'), recent.length
    ? recent.map(game => homeProgressCard(game, rows.get(game.id), state.flagBoard)).join('')
    : `<p class="home-meta">${snapshot && shellAuth.user ? 'Pick a game to get started.' : 'Find a game to start playing.'}</p>
       ${starters.map(game => homeProgressCard(game)).join('')}`);
  state.continueGames = recent.map(game => game.id);

  // A visit or explicit Shuffle chooses cards. Background refreshes only update their data.
  state.discoveryRows = rows;
  const pool = games.filter(game => !homeUnpromotedGames.has(game.id));
  const deprioritized = new Set([featured, ...(recent.length ? recent : starters).map(game => game.id)]);
  const untried = new Set(pool.filter(game => {
    const row = rows.get(game.id);
    return row?.history_complete === true && row.tried === false && row.score === 0;
  }).map(game => game.id));
  state.discoveryPool = {pool, deprioritized, untried};
  if (!state.discovery && !state.dailyLoading) chooseHomeDiscovery(state);
  paintHomeDiscovery(state);
}

function chooseHomeDiscovery(state) {
  const {pool, deprioritized, untried} = state.discoveryPool;
  const {picks, rotation} = pickHomeDiscovery(pool, deprioritized, untried, readHomeDiscoverRotation(state.user));
  state.discovery = {picks};
  writeHomeDiscoverRotation(state.user, rotation);
}

function renderHomeSummary(state) {
  const { root, week, activity } = state;
  root.querySelector('#home-greeting').textContent = homeGreeting(new Date().getHours());
  homeHeader(root, activity?.day_streak);
  const summary = [];
  const rank = week?.status === 'ok' ? rankingEntry(week.me) : null;
  const above = rankingEntry(week?.above);
  const rankLabel = root.querySelector('[data-home-week]');
  rankLabel.closest('.home-week').hidden = !(rank && progressCount(week.total) > 0 && rank.pos <= week.total);
  if (!rankLabel.closest('.home-week').hidden) {
    rankLabel.textContent = `#${rankingScores.format(rank.pos)} of ${rankingScores.format(week.total)} · ${rank.score} pts`;
    const gap = above && above.pos < rank.pos && above.scoreValue > rank.scoreValue
      ? rankingScores.format(above.scoreValue - rank.scoreValue) : null;
    const player = typeof week.above?.username === 'string' && week.above.username.trim() || 'the next player';
    summary.push(rank.pos === 1 ? 'You’re in the lead this week!' : gap
      ? `#${rankingScores.format(rank.pos)} this week, ${gap} pts behind ${player}.`
      : `#${rankingScores.format(rank.pos)} this week.`);
  } else {
    rankLabel.textContent = '';
  }
  root.querySelector('[data-home-intro]').textContent = summary.join(' ') || 'Pick a game and give it a go.';
}

async function homeRead(client, rpc, args, signal) {
  if (!client) return null;
  try {
    const { data, error } = await client.rpc(rpc, args, { get: true }).abortSignal(signal);
    return error ? null : data;
  } catch { return null; }
}

const discoStockholmDate = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit'
});
function homeTick(state, refresh = true) {
  if (homeState !== state || !state.root.isConnected) return;
  const now = Date.now() + state.clockOffset;
  const daily = state.snapshot?.daily;
  const weekCrossed = state.weeklyReset != null && now >= state.weeklyReset;
  if (weekCrossed) {
    state.weeklyReset = null;
    if (state.snapshot) state.snapshot = { ...state.snapshot, weekly: null };
    renderHomeDaily(state);
  }
  const crossed = dailyPuzzles.filter(id => Date.parse(daily?.[id]?.reset_at) <= now);
  const utcDay = new Date(now).toISOString().slice(0, 10);
  const discoDayCrossed = Boolean(state.snapshot?.daily_disco && state.discoDay &&
    state.discoDay !== discoStockholmDate.format(now));
  if (crossed.length || discoDayCrossed) {
    state.dailyLoading = true;
    delete state.snapshot.daily_disco;
    for (const id of crossed) delete daily[id];
    renderHomeDaily(state);
  }
  const clockExpired = state.utcDay && state.utcDay !== utcDay;
  if (refresh && (crossed.length || weekCrossed || clockExpired || discoDayCrossed) && !document.hidden && !state.refreshing) refreshHome(state);
}

function renderHomeDaily(state) {
  paintWeeklyBox({ root: state.root, weekly: state.snapshot?.weekly, offset: state.clockOffset, user: state.user, loading: state.dailyLoading });
  const daily = state.snapshot?.daily;
  paintHomeDailyPanel(state.root,'home',daily,state.dailyLoading,true,state.snapshot?.daily_disco,state.refreshing,state.refreshFailed);
  renderHomeSummary(state);
}

async function homeWarTotal(client, user, rows, signal) {
  const war = Array.isArray(rows) ? rows.find(row => row.game === 'war') : null;
  if (!client || !user || !war || !(war.tried || war.score > 0) || progressCount(war.total) > 0) return rows;
  // This existing game endpoint supplies the live catalogue size.
  const data = await homeRead(client, 'gw_my_progress', {}, signal);
  const total = progressCount(data?.total);
  if (signal.aborted || !(total > 0) || progressCount(war.score) === null || war.score > total) return rows;
  return rows.map(row => row === war ? { ...row, total } : row);
}

function refreshHome(state) {
  if (shellAuth.loading || shellAuth.rechecking) return;
  state.request?.abort();
  state.request = new AbortController();
  state.discoveryRankRequested = new Set();
  const { signal } = state.request;
  if (!shellAuth.enabled) {
    state.dailyLoading = false;
    renderHomeDaily(state);
    renderHomeGames(state);
    return;
  }
  // Keep confirmed same-account progress during a background refresh. Rollover
  // checks invalidate yesterday's progress before this request is sent.
  homeTick(state, false);
  state.dailyLoading = state.dailyLoading || !state.snapshot?.daily;
  state.refreshing = true;
  state.refreshFailed = false;
  renderHomeDaily(state);
  const { user, privateClient } = shellAuth;
  const client = user ? privateClient : authClient;
  const current = () => !signal.aborted && !shellAuth.rechecking && state === homeState && state.root.isConnected && shellAuth.user?.id === user?.id;
  state.utcDay = new Date(Date.now() + state.clockOffset).toISOString().slice(0, 10);

  void homeRead(client, 'disco_mumla_snapshot', {}, signal).then(async data => {
    if (!current()) return;
    state.dailyLoading = false;
    state.refreshing = false;
    state.refreshFailed = !(data?.daily && Array.isArray(data.games));
    if (!state.refreshFailed) {
      state.snapshot = data;
      const serverTime = Date.parse(data.server_now);
      if (Number.isFinite(serverTime)) {
        state.clockOffset = serverTime - Date.now();
        state.utcDay = new Date(serverTime).toISOString().slice(0, 10);
      }
      state.weeklyReset = libraryWeeklyReset(Date.now() + state.clockOffset);
      state.discoDay = discoStockholmDate.format(Number.isFinite(serverTime) ? serverTime : Date.now());
    }
    renderHomeDaily(state);
    renderHomeGames(state);
    void readHomeDiscoveryRanks(state);
    if (state.snapshot === data) {
      void homeWarTotal(client, user, data.games, signal).then(rows => {
        if (!current() || state.snapshot !== data || rows === data.games) return;
        state.snapshot = { ...data, games: rows };
        renderHomeGames(state);
      });
    }
    homeTick(state);
    if (!user || user.is_anonymous || !state.continueGames.includes('flag')) return;
    const board = await homeRead(client, 'disco_leaderboard_page', { p_game: 'flag', p_limit: 1 }, signal);
    if (!current()) return;
    state.flagBoard = board;
    renderHomeGames(state);
  });
  if (user) void homeRead(client, 'disco_profile_activity', {}, signal).then(data => {
    if (!current()) return;
    state.activity = data;
    renderHomeSummary(state);
  });
  if (user && !user.is_anonymous) void homeRead(client, 'disco_leaderboard_page',
    { p_game: 'overall', p_period: 'week', p_limit: 1 }, signal).then(data => {
    if (!current()) return;
    state.week = data || { status: 'unavailable' };
    renderHomeSummary(state);
  });
}

function updateHome() {
  const root = document.querySelector('.home-returning');
  if (root && homeState?.root === root && homeState.user?.id === shellAuth.user?.id &&
      homeState.user?.is_anonymous === shellAuth.user?.is_anonymous) {
    homeState.user = shellAuth.user;
    renderHomeSummary(homeState);
    refreshHome(homeState);
    return;
  }
  const discovery = homeState?.user?.id === shellAuth.user?.id ? homeState?.discovery : null;
  if (root && homeState?.user?.id === shellAuth.user?.id) carryPuzzleStarts(root, homeState?.root);
  if (homeState) {
    homeState.request?.abort();
    clearInterval(homeState.timer);
  }
  homeState = null;
  if (!root) {
    homeHeader(null);
    return;
  }
  const state = { root, user: shellAuth.user, clockOffset: 0, dailyLoading: true, discovery };
  homeState = state;
  renderHomeGames(state);
  renderHomeDaily(state);
  state.timer = setInterval(() => { if (!document.hidden) homeTick(state); }, 1000);
  refreshHome(state);
}

document.addEventListener('visibilitychange', () => {
  if (homeState && !document.hidden) {
    // Auth's resume handler revalidates the session, then refreshes Home once.
    homeTick(homeState, false);
  }
});
window.addEventListener('pageshow', event => {
  if (event.persisted) document.querySelectorAll('.daily-carousel-track').forEach(track => dailyRandomize(track, Math.random, true));
  if (event.persisted && homeState) {
    // Returning from a game through the back-forward cache is a new visit.
    homeState.discovery = null;
    renderHomeGames(homeState);
  }
});

document.addEventListener('click', event => {
  const button = event.target.closest?.('[data-home-shuffle]');
  const state = homeState;
  if (!button || !state || !state.root.contains(button) || !state.discovery || !state.discoveryPool) return;
  chooseHomeDiscovery(state);
  paintHomeDiscovery(state);
  state.root.querySelector('[data-home-discover]').scrollLeft = 0;
  state.root.querySelector('[data-home-discover-status]').textContent = 'New picks: ' + state.discovery.picks.map(game => game.name).join(', ');
  void readHomeDiscoveryRanks(state);
});

document.addEventListener('input', event => {
  if (event.target.id !== 'home-search' || !homeState) return;
  const words = gameSearchTerms(event.target.value);
  const results = homeState.root.querySelector('[data-home-search-results]');
  results.hidden = words.length === 0;
  const matches = words.length ? games.filter(game => !homeUnpromotedGames.has(game.id)).map(game => ({game, rank: gameSearchRank(game, words)}))
    .filter(item => Number.isFinite(item.rank))
    .sort((a, b) => a.rank - b.rank || a.game.name.localeCompare(b.game.name, 'en'))
    .map(item => item.game) : [];
  results.querySelector('p').textContent = matches.length
    ? `${matches.length} ${matches.length === 1 ? 'game' : 'games'} found` : 'No games match your search.';
  results.querySelector('div').innerHTML = matches.length ? gameList(matches.map(game => ({ ...game, description: homeDescription(game) }))) : '';
});
