const guestQuickGames = ['flag', 'movie', 'football-kits'];
const guestCategoryOrder = ['sport', 'geography', 'words', 'history', 'entertainment', 'science', 'logic'];
// Each listed game has an existing guest entry point, including shared Play-offs.
const guestPlayableGames = new Set([
  'sudoku', 'killer-sudoku', 'nonogram', 'kakuro', 'discodoku', 'battleships', 'slitherlink', 'queens-star-battle', 'tango', 'zip', 'minesweeper', 'hashi', 'skyscrapers', 'akari', 'car-plates', 'cities',
  'basketball-play-offs', 'hockey-play-offs', 'football-play-offs', 'football-stadiums', 'football-kits',
  'artist', 'movie', 'what', 'va', 'mumla', 'career', 'flag', 'capitals', 'airport',
  'war', 'elections', 'f1', 'countries', 'us-states', 'team-colors', 'elements', 'mlb-ballparks'
]);
let guestHomeState;

function homeViewKind() {
  if (shellAuth.loading && shellAuth.enabled) return 'loading';
  return shellAuth.user && !shellAuth.user.is_anonymous ? 'registered' : 'guest';
}

function guestRandomGame() {
  const available = games.filter(game => game.url && guestPlayableGames.has(game.id));
  return available[Math.floor(Math.random() * available.length)];
}

function guestQuickCard(game) {
  return `<a class="guest-home-quick-card home-${game.category}" href="${game.url}">
    <span class="guest-home-quick-icon">${graphic(game.art, 'sticker')}</span>
    <strong>${escapeRankingText(game.name)}</strong>
    <span>${escapeRankingText(game.description)}</span>
    <span class="guest-home-quick-play">Play ›</span>
  </a>`;
}

function guestDailyLink(id, language) {
  const game = games.find(item => item.id === id);
  return `<a href="${game.url}" class="guest-home-language">
    ${graphic(game.art, 'guest-home-language-art')}<span class="daily-card-copy"><strong>${language}</strong>
    <small data-guest-daily-status="${id}" hidden></small></span>${dailyCompletionCheck(true)}</a>`;
}

function guestHomeMarkup() {
  return `<div class="guest-home" data-home-kind="guest">
    <section class="guest-home-hero" aria-labelledby="guest-home-title">
      <div class="guest-home-hero-art" aria-hidden="true"><span>${graphic('flag', 'sticker')}</span><span>${graphic('mumla', 'sticker')}</span></div>
      <h1 id="guest-home-title">${games.length} free quiz games.</h1>
      <p>Sport, maps, words and history. Start in seconds, no account needed.</p>
      <div class="guest-home-actions">
        <button type="button" class="guest-home-button guest-home-primary" data-guest-random>Play a random game</button>
        <button type="button" class="guest-home-button" data-guest-mumla>Today's Mumla</button>
      </div>
      <ul class="guest-home-benefits"><li>✓ Free</li><li>✓ No ads</li><li>✓ No download</li></ul>
    </section>
    <section aria-labelledby="guest-home-quick-title">
      <div class="guest-home-heading"><h2 id="guest-home-quick-title">Quick start</h2><span>Jump right in</span></div>
      <div class="guest-home-quick" tabindex="0" role="region" aria-label="Quick start games">
        ${guestQuickGames.map(id => games.find(game => game.id === id)).filter(Boolean).map(guestQuickCard).join('')}
      </div>
    </section>
    <section class="guest-home-daily" id="guest-home-mumla" tabindex="-1" aria-labelledby="guest-home-daily-title">
      <div class="guest-home-daily-intro">
        <div class="guest-home-tiles" aria-hidden="true">${'<span></span>'.repeat(6)}</div>
        <div><p class="home-label">Daily · new puzzles every day</p><h2 id="guest-home-daily-title">Daily puzzles</h2>
          <p>Guess a word, place disco balls or balance stars and disco balls.</p></div>
      </div>
      ${dailyCarouselMarkup('guest-home-grid', '', homeDailyGames.map(id => guestDailyLink(id, ({mumla:'Mumla','queens-star-battle':'Queens Star Battle',tango:'Tango',zip:'Zip',minesweeper:'Minesweeper',hashi:'Hashi',skyscrapers:'Skyscrapers',akari:'Akari'})[id])).join(''))}
    </section>
    ${weeklyBoxMarkup()}
    <section aria-labelledby="guest-home-categories-title">
      <h2 id="guest-home-categories-title">Pick a category</h2>
      <div class="guest-home-grid">${guestCategoryOrder.map(id => {
        const category = categories.find(item => item.id === id);
        const count = games.filter(game => game.category === id).length;
        return `<a class="guest-home-category home-${id}" href="${libraryHref(id)}">
          <strong>${category.name}</strong><span>${count} ${count === 1 ? 'game' : 'games'}</span><p>${escapeRankingText(category.description)}</p></a>`;
      }).join('')}</div>
    </section>
    <section class="guest-home-week" aria-labelledby="guest-home-week-title">
      <div class="guest-home-heading"><h2 id="guest-home-week-title">Top this week</h2><a href="${homeWeekRoute}">See all</a></div>
      <div data-guest-week aria-live="polite"><p class="guest-home-week-status">Loading this week’s leaderboard…</p></div>
      <div class="guest-home-race"><strong>Sign in to join the race.</strong>
        <p>Save your progress, build streaks and join the weekly leaderboard.</p></div>
      <button type="button" class="guest-home-button guest-home-google" data-guest-home-google>
        <svg class="icon" aria-hidden="true"><use href="/mobile-shell/stickers.svg?v=guesthome1#google-color"></use></svg> Sign in with Google</button>
      <p class="guest-home-auth-status" data-guest-home-auth-status role="status" hidden></p>
    </section>
    ${homeFooter()}
  </div>`;
}

function guestHomeWeek(data) {
  if (data?.status === 'unavailable') return '<p class="guest-home-week-status">Weekly ranking unavailable until complete point history covers this week.</p>';
  if (data?.status !== 'ok' || !Array.isArray(data.entries)) return '<p class="guest-home-week-status">Could not load this week’s leaderboard.</p><button class="guest-home-retry" type="button" data-guest-week-retry>Try again</button>';
  const entries = data.entries.map(rankingEntry).filter(Boolean).slice(0, 3);
  if (!entries.length) return '<p class="guest-home-week-status">No scores have been posted this week yet.</p>';
  return `<ol class="guest-home-leaders" aria-label="Leading players this week">${entries.map((entry, index) =>
    `<li class="guest-home-leader-${index + 1}" value="${entry.pos}">${boardAvatar(entry)}
      <span class="guest-home-player">#${rankingScores.format(entry.pos)} · ${rankingName(entry)}</span>
      <strong>${entry.score} pts</strong></li>`).join('')}</ol>`;
}

function updateGuestHomeControls() {
  if (!guestHomeState) return;
  const disabled = !authClient || shellAuth.loading || shellAuth.busy;
  for (const button of document.querySelectorAll('[data-guest-home-google]')) button.disabled = disabled;
  const status = guestHomeState.root.querySelector('[data-guest-home-auth-status]');
  const message = shellAuth.error || shellAuth.notice || (shellAuth.busy ? 'Connecting to Google…' : '');
  status.hidden = !message;
  status.textContent = message;
}

function readGuestHome(state) {
  clearTimeout(state.weeklyTimer);
  state.request?.abort();
  state.request = new AbortController();
  const { signal } = state.request;
  const current = () => !signal.aborted && guestHomeState === state && state.root.isConnected
    && state.user === shellAuth.user;
  const weekly = state.root.querySelector('[data-guest-week]');
  void homeRead(authClient, 'disco_leaderboard_page', { p_game: 'overall', p_period: 'week', p_limit: 3 }, signal).then(data => {
    if (current()) homePaint(weekly, guestHomeWeek(data));
  });
  const snapshotClient = state.user?.is_anonymous ? shellAuth.privateClient : authClient;
  void homeRead(snapshotClient, 'disco_mumla_snapshot', {}, signal).then(data => {
    if (!current()) return;
    const observed = Date.parse(data?.server_now);
    state.offset = Number.isFinite(observed) ? observed - Date.now() : 0;
    paintWeeklyBox({ root: state.root, weekly: data?.weekly, user: state.user, offset: state.offset, loading: false });
    const week = Date.parse(data?.weekly?.sudoku?.week + 'T00:00:00Z');
    const weekMs = 7 * 86400000;
    const reset = Math.min(...dailyPuzzles.map(id=>Date.parse(data?.daily?.[id]?.reset_at)).filter(Number.isFinite));
    const delay = Math.min(week + weekMs, Number.isFinite(reset) ? reset : Infinity) - observed;
    state.weeklyTimer = setTimeout(() => { if (current()) readGuestHome(state); },
      delay > 0 && delay <= weekMs ? delay : 60000);
    if (!state.user?.is_anonymous) return;
    for (const label of state.root.querySelectorAll('[data-guest-daily-status]')) {
      const game = dailyGameStatus(data?.daily,false,label.dataset.guestDailyStatus);
      const status = game.label;
      const card = label.closest('.guest-home-language');
      const terminal = status === 'Solved' || status === 'Not solved today';
      label.hidden = terminal || !status;
      label.textContent = terminal ? '' : status;
      card.querySelector('.daily-completion-check').toggleAttribute('hidden',status !== 'Solved');
      card.setAttribute('aria-label',card.querySelector('strong').textContent + ', ' + status);
      card.classList.toggle('is-done',terminal);
    }
  });
}

function mountGuestHome() {
  const previous = guestHomeState;
  clearTimeout(guestHomeState?.weeklyTimer);
  clearInterval(guestHomeState?.weeklyClock);
  guestHomeState?.request?.abort();
  guestHomeState = null;
  const root = document.querySelector('.guest-home');
  const masthead = document.querySelector('.masthead');
  masthead.classList.toggle('guest-home-masthead', Boolean(root));
  masthead.querySelector('.guest-home-sign-in')?.remove();
  if (!root) return;
  masthead.classList.add('home-masthead');
  masthead.insertAdjacentHTML('beforeend', '<button type="button" class="guest-home-sign-in guest-home-button" data-guest-home-google>Sign in</button>');
  if (previous?.user?.id === shellAuth.user?.id) carryPuzzleStarts(root, previous?.root);
  const dailyTrack = root.querySelector('.guest-home-daily .daily-carousel-track');
  if (previous?.root !== root) dailyInitialStart(dailyTrack);
  guestHomeState = { root, user: shellAuth.user, offset: 0 };
  const state = guestHomeState;
  paintWeeklyBox({ ...state, loading: true });
  state.weeklyClock = setInterval(() => {
    if (guestHomeState === state && root.isConnected && !document.hidden) {
      root.querySelector('[data-library-weekly-clock]').textContent = libraryWeeklyClock(Date.now() + state.offset);
    }
  }, 1000);
  updateGuestHomeControls();
  readGuestHome(guestHomeState);
}

window.addEventListener('pageshow', event => {
  if (event.persisted && guestHomeState) readGuestHome(guestHomeState);
});

document.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button || !guestHomeState) return;
  if (button.hasAttribute('data-guest-home-google')) {
    void signInWithGoogle('/', Boolean(shellAuth.user?.is_anonymous));
  } else if (button.hasAttribute('data-guest-random')) {
    const game = guestRandomGame();
    if (game) location.assign(game.url);
  } else if (button.hasAttribute('data-guest-mumla')) {
    const daily = document.getElementById('guest-home-mumla');
    daily.focus({ preventScroll: true });
    daily.scrollIntoView({ block: 'start' });
  } else if (button.hasAttribute('data-guest-week-retry')) {
    if (authClient) readGuestHome(guestHomeState);
    else location.reload();
  }
});
