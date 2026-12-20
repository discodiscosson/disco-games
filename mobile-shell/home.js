const homeDailyGames = ['mumla', 'mumla-eng'];
const homeWeekRoute = '#rankings/overall/week';
let homeState;
let lastHomeDiscover = [];
const homeDiscoverStorage = 'disco-home-discover-last';
try {
  const saved = JSON.parse(sessionStorage.getItem(homeDiscoverStorage) || '[]');
  if (Array.isArray(saved)) lastHomeDiscover = saved.filter(id => typeof id === 'string').slice(0, 4);
} catch { /* Storage is optional. */ }

function homeDailyStatus(daily, loading = true) {
  const count = progressCount(daily?.attempts);
  const known = daily?.available === true && count !== null && count <= 6;
  const complete = known && daily.done === true;
  const pending = !daily && loading;
  const label = pending ? 'Loading…' : daily?.available === false ? 'Puzzle unavailable' : !known ? 'Open game'
    : complete ? (daily.won ? 'Solved' : 'Not solved today')
      : count > 0 ? 'Continue' : daily.keep_streak ? 'Play · keep streak' : 'Play';
  return { known: known && typeof daily.done === 'boolean', complete, pending, label };
}

// Home and Games share the exact same daily banner and visual status states.
function dailyBoxMarkup(prefix) {
  return `<section class="library-daily-box" aria-labelledby="${prefix}-daily-title">
      <div class="library-section-heading"><div><h2 id="${prefix}-daily-title">Daily</h2><p data-${prefix}-clock></p></div><strong data-${prefix}-done></strong></div>
      <div class="library-grid" data-${prefix}-day-cards></div>
    </section>`;
}

function dailyBoxCards(daily, loading, keepStreak = false) {
  return homeDailyGames.map(id => {
    const game = games.find(item => item.id === id);
    const status = homeDailyStatus(daily?.[id], loading);
    const label = !keepStreak && status.label === 'Play · keep streak' ? 'Play' : status.label;
    return `<a class="library-daily-link${status.complete ? ' is-done' : ''}${status.pending ? ' is-loading' : ''}" href="${game.url}">
      ${graphic(game.art, 'sticker')}<span><strong>${game.name}</strong><small${status.pending ? ' aria-busy="true"' : ''}>${label}</small></span></a>`;
  }).join('');
}

function dailyBoxDone(daily, user) {
  return user && homeDailyGames.every(id => homeDailyStatus(daily?.[id], false).known)
    ? `${homeDailyGames.filter(id => daily[id].done).length} of 2 done` : '';
}

function homeDescription(game) {
  return game.id === 'va' ? 'Match uncommon Swedish words to their meanings.' : game.description;
}

function homeFeatured() {
  const game = featuredGames.find(item => item.id === homeFeaturedGame.id) ?? featuredGames[0];
  if (!game) return '';
  const category = categories.find(item => item.id === game.category);
  return `<a class="home-featured home-${game.category}" href="${game.url}" data-featured-game="${game.id}">
    <div><span class="home-featured-badge">${game.newRelease === true ? 'NEW · Try it first' : 'Featured game'}</span>
      <h2>${escapeRankingText(game.name)}</h2><p>${escapeRankingText(homeDescription(game))}</p>
      <span class="home-label">${category.name}</span></div>${graphic(game.art, 'home-featured-art')}
  </a>`;
}

function homeFooter() {
  return `<footer class="profile-policy-links"><a class="inline-link" href="#about">About</a>
      <a class="inline-link" href="#faq">FAQ</a><a class="inline-link" href="/privacy">Privacy</a>
      <a class="inline-link" href="/terms">Terms</a><a class="inline-link" href="/credits">Credits</a>
      <a class="inline-link" href="#contact">Contact</a></footer>`;
}

function homeWeekly() {
  return `<section class="home-weekly" aria-labelledby="home-weekly-title">
    <h2 id="home-weekly-title">Weekly</h2>
    <a class="home-continue-card home-logic" href="/play/sudoku">
      <span class="home-continue-icon">${graphic('sudoku', 'sticker')}</span>
      <span class="home-continue-info"><strong>Sudoku</strong><span class="home-meta" data-sudoku-weekly-status>Loading…</span></span>
      <span class="home-play-icon">${graphic('play', 'icon')}</span>
    </a>
  </section>`;
}

function paintSudokuWeekly(root, snapshot, loading = false) {
  const target = root.querySelector('[data-sudoku-weekly-status]');
  if (!target) return;
  const labels = { play: 'Play', continue: 'Continue', solved: 'Solved', unavailable: 'Puzzle unavailable' };
  target.textContent = labels[snapshot?.weekly?.sudoku?.status] || (loading ? 'Loading…' : 'Open game');
}

function home() {
  return `<div class="home-returning">
    <section aria-labelledby="home-greeting"><h1 id="home-greeting">${homeGreeting(new Date().getHours())}</h1>
      <p class="home-intro" data-home-intro>Pick a game and give it a go.</p></section>
    ${dailyBoxMarkup('home')}
    ${homeWeekly()}
    <section aria-labelledby="home-continue"><h2 id="home-continue">Continue</h2><div class="home-continue" data-home-continue></div></section>
    ${homeFeatured()}
    <a class="home-week" href="${homeWeekRoute}">
      <span class="home-week-icon">${graphic('trophy', 'sticker')}</span>
      <span><span class="home-label">Your week</span><strong data-home-week>Sign in to see your rank</strong></span>
      <span class="home-week-link">Leaderboard</span></a>
    <section aria-labelledby="home-discover"><h2 id="home-discover">Discover games</h2><div class="home-grid" data-home-discover></div></section>
    <section id="home-game-search" aria-labelledby="all-games"><h2 id="all-games"><label for="home-search">All ${games.length} games</label></h2>
      <div class="home-search">
        <svg viewBox="0 0 18 18" aria-hidden="true"><circle cx="7.5" cy="7.5" r="5.5"/><path d="m12 12 4 4"/></svg>
        <input id="home-search" type="search" placeholder="Search games" autocomplete="off">
      </div>
      <div class="home-search-results" data-home-search-results hidden><p role="status"></p><div></div></div>
      <nav class="home-categories" aria-label="Game categories">${categories.map(category => `<a class="home-${category.id}" href="${libraryHref(category.id)}">${category.name}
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
  const changedView = masthead.classList.toggle('home-masthead', !!root);
  masthead.querySelector('.brand span').innerHTML = changedView ? 'Disco Games' : 'Disco<br>Games';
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
  return `<a class="home-continue-card home-${game.category}" href="${game.url}" data-home-game="${game.id}">
    <span class="home-continue-icon">${graphic(game.art, 'sticker')}</span>
    <span class="home-continue-info"><strong>${escapeRankingText(game.name)}</strong>
      ${note ? `<span class="home-meta">${note}</span>` : ''}
      ${total ? `<progress max="${total}" value="${count}" aria-label="${escapeRankingText(score)}"></progress>` : ''}
      ${score ? `<span class="home-meta">${escapeRankingText(score)}</span>` : ''}</span>
    <span class="home-play-icon">${graphic('play', 'icon')}</span>
  </a>`;
}

function homeDiscoveryCard(game) {
  const category = categories.find(item => item.id === game.category);
  return `<a class="home-discover-card home-${game.category}" href="${game.url}" data-home-game="${game.id}">
    <span class="home-discover-top"><span class="home-discover-heading"><span class="home-label">${category.name}</span>
      <strong>${escapeRankingText(game.name)}</strong></span>${graphic(game.art, 'home-discover-art')}</span>
    <span class="home-discover-description">${escapeRankingText(homeDescription(game))}</span></a>`;
}

function pickHomeDiscovery(choices, exclude, untried, previous, random = Math.random) {
  const shuffled = choices.filter(game => !exclude.has(game.id));
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  // Prefer unseen suggestions, then verified untried games. Never repeat a category.
  shuffled.sort((a, b) => Number(previous.has(a.id)) - Number(previous.has(b.id)) ||
    Number(untried.has(b.id)) - Number(untried.has(a.id)));
  const seen = new Set();
  return shuffled.filter(game => {
    if (seen.has(game.category)) return false;
    seen.add(game.category);
    return true;
  }).slice(0, 4);
}

function homePaint(element, markup) {
  if (element.homeMarkup === markup) return;
  element.homeMarkup = markup;
  element.innerHTML = markup;
}

function renderHomeGames(state) {
  const { root, snapshot } = state;
  const rows = new Map((snapshot?.games || []).map(row => [row.game, row]));
  const featured = root.querySelector('[data-featured-game]')?.dataset.featuredGame;
  const choices = games.filter(game => !homeDailyGames.includes(game.id) && game.id !== 'sudoku');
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

  // Choose only once after the first snapshot (or its fallback) for this Home visit.
  // Refreshes, clock rollovers and the optional Flag board must not shuffle visible cards.
  const discover = root.querySelector('[data-home-discover]');
  if (!state.discovery && !state.dailyLoading) {
    const exclude = new Set([featured, ...homeDailyGames, ...(recent.length ? recent : starters).map(game => game.id)]);
    const untried = new Set(choices.filter(game => {
      const row = rows.get(game.id);
      return row?.history_complete && row.tried === false && row.score === 0;
    }).map(game => game.id));
    const picks = pickHomeDiscovery(choices, exclude, untried, new Set(lastHomeDiscover));
    state.discovery = { picks, title: picks.length && picks.every(game => untried.has(game.id))
      ? "Haven’t tried yet" : 'Discover games' };
    lastHomeDiscover = picks.map(game => game.id);
    // Persist only catalogue IDs in this tab, never identity or progress.
    try { sessionStorage.setItem(homeDiscoverStorage, JSON.stringify(lastHomeDiscover)); } catch {}
  }
  root.querySelector('#home-discover').textContent = state.discovery?.title || 'Discover games';
  homePaint(discover, state.discovery
    ? state.discovery.picks.map(homeDiscoveryCard).join('')
    : '<p class="home-meta home-discover-loading" role="status">Loading games…</p>');
}

function renderHomeSummary(state) {
  const { root, snapshot, week, activity } = state;
  root.querySelector('#home-greeting').textContent = homeGreeting(new Date().getHours());
  homeHeader(root, activity?.day_streak);
  const daily = homeDailyGames.map(id => snapshot?.daily?.[id]);
  const remaining = daily.every(item => item?.available && typeof item.done === 'boolean')
    ? daily.filter(item => !item.done).length : null;
  const summary = remaining === 2 ? ['Two daily games left.']
    : remaining === 1 ? ['One daily game left.'] : remaining === 0 ? ['Both daily games are complete.'] : [];
  const rank = week?.status === 'ok' ? rankingEntry(week.me) : null;
  const above = rankingEntry(week?.above);
  const rankLabel = root.querySelector('[data-home-week]');
  if (rank && progressCount(week.total) !== null) {
    rankLabel.textContent = `#${rankingScores.format(rank.pos)} of ${rankingScores.format(week.total)} · ${rank.score} pts`;
    const gap = above && above.pos < rank.pos && above.scoreValue > rank.scoreValue
      ? rankingScores.format(above.scoreValue - rank.scoreValue) : null;
    const player = typeof week.above?.username === 'string' && week.above.username.trim() || 'the next player';
    summary.push(rank.pos === 1 ? 'You’re in the lead this week!' : gap
      ? `#${rankingScores.format(rank.pos)} this week, ${gap} pts behind ${player}.`
      : `#${rankingScores.format(rank.pos)} this week.`);
  } else {
    rankLabel.textContent = !state.user || state.user.is_anonymous ? 'Sign in to see your rank'
      : week?.status === 'ok' ? 'No rank this week yet' : week ? 'Weekly ranking unavailable' : 'Loading your week…';
  }
  root.querySelector('[data-home-intro]').textContent = summary.join(' ') || 'Pick a game and give it a go.';
}

function homeClockText(daily, now) {
  const clocks = homeDailyGames.map(id => daily?.[id]);
  const stamps = clocks.map(clock => Date.parse(clock?.reset_at));
  const available = clocks.map((clock, i) => clock?.next_available === true && stamps[i] > now ? stamps[i] : null);
  const format = reset => {
    const minutes = Math.ceil((reset - now) / 60000);
    return minutes >= 60 ? `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')} min` : `${minutes} min`;
  };
  if (available[0] && available[0] === available[1]) return `New words in ${format(available[0])}`;
  return available.map((stamp, i) => stamp ? `${i === 0 ? 'Swe' : 'Eng'} in ${format(stamp)}` : '').filter(Boolean).join(' · ');
}

async function homeRead(client, rpc, args, signal) {
  if (!client) return null;
  try {
    const { data, error } = await client.rpc(rpc, args, { get: true }).abortSignal(signal);
    return error ? null : data;
  } catch { return null; }
}

function homeTick(state, refresh = true) {
  if (homeState !== state || !state.root.isConnected) return;
  const now = Date.now() + state.clockOffset;
  const daily = state.snapshot?.daily;
  state.root.querySelector('[data-home-clock]').textContent = homeClockText(daily, now);
  const crossed = homeDailyGames.filter(id => Date.parse(daily?.[id]?.reset_at) <= now);
  const utcDay = new Date(now).toISOString().slice(0, 10);
  if (crossed.length) {
    state.dailyLoading = true;
    for (const id of crossed) delete daily[id];
    renderHomeDaily(state);
  }
  const clockExpired = state.utcDay && state.utcDay !== utcDay;
  if (refresh && (crossed.length || clockExpired) && !document.hidden) refreshHome(state);
}

function renderHomeDaily(state) {
  paintSudokuWeekly(state.root, state.snapshot, state.dailyLoading);
  const daily = state.snapshot?.daily;
  homePaint(state.root.querySelector('[data-home-day-cards]'), dailyBoxCards(daily, state.dailyLoading, true));
  state.root.querySelector('[data-home-done]').textContent = dailyBoxDone(daily, state.user);
  renderHomeSummary(state);
}

function refreshHome(state) {
  state.request?.abort();
  state.request = new AbortController();
  const { signal } = state.request;
  if (shellAuth.loading) return;
  if (!shellAuth.enabled) {
    state.dailyLoading = false;
    renderHomeDaily(state);
    renderHomeGames(state);
    return;
  }
  state.dailyLoading = true;
  renderHomeDaily(state);
  const { user, privateClient } = shellAuth;
  const client = user ? privateClient : authClient;
  const current = () => !signal.aborted && state === homeState && state.root.isConnected && shellAuth.user?.id === user?.id;
  state.utcDay = new Date(Date.now() + state.clockOffset).toISOString().slice(0, 10);

  void homeRead(client, 'disco_home_snapshot', {}, signal).then(async data => {
    if (!current()) return;
    state.dailyLoading = false;
    if (data?.daily && Array.isArray(data.games)) {
      state.snapshot = data;
      const serverTime = Date.parse(data.server_now);
      if (Number.isFinite(serverTime)) {
        state.clockOffset = serverTime - Date.now();
        state.utcDay = new Date(serverTime).toISOString().slice(0, 10);
      }
    }
    renderHomeDaily(state);
    renderHomeGames(state);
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
  const discovery = homeState?.user?.id === shellAuth.user?.id ? homeState?.discovery : null;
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
  root.querySelector('[data-home-clock]').textContent = '';
  state.timer = setInterval(() => { if (!document.hidden) homeTick(state); }, 1000);
  refreshHome(state);
}

document.addEventListener('visibilitychange', () => {
  if (homeState && !document.hidden) {
    homeTick(homeState, false);
    refreshHome(homeState);
  }
});
window.addEventListener('pageshow', event => {
  if (event.persisted && homeState) {
    // Returning from a game through the back-forward cache is a new visit.
    homeState.discovery = null;
    renderHomeGames(homeState);
    refreshHome(homeState);
  }
});

document.addEventListener('input', event => {
  if (event.target.id !== 'home-search' || !homeState) return;
  const query = event.target.value.trim().toLocaleLowerCase('en');
  const results = homeState.root.querySelector('[data-home-search-results]');
  results.hidden = query.length === 0;
  const matches = query ? games.filter(game => {
    const category = categories.find(item => item.id === game.category);
    return [game.name, category.name, game.description, homeDescription(game)].some(text => text.toLocaleLowerCase('en').includes(query));
  }) : [];
  results.querySelector('p').textContent = matches.length
    ? `${matches.length} ${matches.length === 1 ? 'game' : 'games'} found` : 'No games match your search.';
  results.querySelector('div').innerHTML = matches.length ? gameList(matches.map(game => ({ ...game, description: homeDescription(game) }))) : '';
});
