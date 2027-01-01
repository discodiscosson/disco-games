const libraryCategoryOrder = ['sport', 'geography', 'words', 'history', 'entertainment', 'science', 'logic'];
// Categories displayed as full card sections in the default Games view.
const libraryOpenCategories = ['sport', 'geography', 'logic'];
const libraryPreviewLimit = 4;
let libraryState;

function libraryHref(category, tag) {
  return '#games' + (category ? '/' + category : '') + (tag ? '/' + tag : '');
}

function categoryPageHref(category) {
  return category ? '/games/' + category : '/games';
}

function availableSubcategories(category, items) {
  const playable = new Set(items.flatMap(game => game.tags));
  return category.subcategories.filter(item => playable.has(item.id));
}

function libraryRoute(route) {
  if (route === 'games/daily') return { hash:'#games/daily', dailyOnly:true };
  const parts = route.split('/');
  const prefix = ['games', 'categories'].includes(parts[0]);
  const category = categories.find(item => item.id === parts[prefix ? 1 : 0]);
  if (!prefix && !category) return null;
  const items = category ? games.filter(game => game.category === category.id) : [];
  const tag = category ? availableSubcategories(category, items).find(item => item.id === parts[prefix ? 2 : 1]) : null;
  return { category, tag, hash: libraryHref(category?.id, tag?.id) };
}

function libraryMarkup(categoryPage = null, intro = '', initialResults = '', guideLinks = '', initialIndex = false) {
  const count = categoryPage ? games.filter(game => game.category === categoryPage.id).length : games.length;
  const title = categoryPage ? escapeRankingText(categoryPage.name) + ' games' : 'Games';
  return `<div class="games-library">
    <div><h1>${title}</h1><p class="library-summary">${count} ${count === 1 ? 'game' : 'games'}<span data-library-untried></span></p>${intro ? `<p class="library-category-intro">${escapeRankingText(intro)}</p>` : ''}</div>
    <div class="library-controls">
      <div class="library-search"><svg viewBox="0 0 18 18" aria-hidden="true"><circle cx="7.5" cy="7.5" r="5.5"/><path d="m12 12 4 4"/></svg>
        <input id="library-search" type="search" aria-label="Search games" placeholder="Search games, e.g. flags, NHL, movies" autocomplete="off"></div>
      <nav class="library-categories" aria-label="Game categories">
        ${[{ id: '', name: 'All' }, ...libraryCategoryOrder.map(id => categories.find(item => item.id === id))].map(item =>
          `<a href="${categoryPageHref(item.id)}" data-library-category="${item.id}"${(categoryPage?.id || '') === item.id ? ' aria-current="page"' : ''}>${item.name}
            <span>${games.filter(game => !item.id || game.category === item.id).length}</span></a>`).join('')}
      </nav>
      <nav class="library-subcategories" aria-label="Game subcategories" hidden></nav>
      <div class="library-filter-row">
        <label class="library-sort">Sort <select aria-label="Sort games" data-library-sort>
          <option value="default">Default</option><option value="alphabetical">A–Z</option></select></label>
        <button type="button" data-library-not-played aria-pressed="false" hidden>Not played</button>
        <button type="button" data-library-daily-filter aria-pressed="false">Daily</button>
      </div>
    </div>
    ${dailyBoxMarkup('library', initialIndex ? homeCarouselGames.map(id => dailyCard(games.find(g => g.id === id), 'Open game', false, false)).join('') : '').replace('<section ', categoryPage ? '<section hidden ' : '<section ')}
    ${weeklyBoxMarkup(initialIndex ? libraryWeeklyGames.map(id => dailyCard(games.find(g => g.id === id), 'Open game', false, false)).join('') : '').replace('<section ', categoryPage ? '<section hidden ' : '<section ')}
    <p class="library-announcement" role="status" data-library-announcement></p>
    <div class="library-results" data-library-results>${initialResults}</div>
    ${guideLinks}
  </div>`;
}

function libraryGameData(game, state) {
  const row = state.progress.get(game.id);
  const daily = game.id==='mumla' ? mumlaDaily(state.daily) : dualDailyGames.includes(game.id) ? dualDaily(state.daily,game.id) : state.daily?.[game.id];
  const dailyGame = homeDailyGames.includes(game.id) || libraryWeeklyGames.includes(game.id);
  const score = progressCount(row?.score);
  const total = dailyGame ? null : (progressCount(row?.total) ?? state.totals[game.id]);
  const tried = row?.tried === true || score > 0 || row?.active_run === true ||
    (state.user && daily?.available === true && (daily.started || daily.attempts > 0 || daily.done === true));
  const untried = row?.history_complete === true && row.tried === false && score === 0;
  const complete = tried && Object.hasOwn(completionGameNames, game.id) &&
    isCompletedGame(game.id, score, { [game.id]: total });
  const comparable = tried && score !== null && Number.isSafeInteger(total) && total > 0 && score <= total;
  const status = complete ? 'Complete' : game.newRelease === true ? 'New' : tried ? 'Played' : untried ? 'Not played' : '';
  return { score, total, status, tried, untried, ratio: comparable ? score / total : null };
}

function libraryProgressText(game, data) {
  const unit = leaderboardSources[game.id]?.unit;
  if (!unit || data.score === null || !data.tried) return '';
  const label = unit === 'play-off points' ? 'perfect' : unit;
  return data.ratio === null ? `${rankingScores.format(data.score)} ${label}`
    : `${rankingScores.format(data.score)} / ${rankingScores.format(data.total)} ${label}`;
}

function libraryGameCard(game, data) {
  const text = libraryProgressText(game, data);
  return `<a class="library-card home-${game.category}" data-library-game="${game.id}" href="${game.url}">
    <div class="library-card-top"><span class="library-art">${graphic(game.art, 'sticker')}</span>
      ${data.status ? `<span class="library-badge" data-status="${data.status.toLowerCase().replace(' ', '-')}">${data.status}</span>` : ''}</div>
    <h3>${escapeRankingText(game.name)}</h3><p>${escapeRankingText(homeDescription(game))}</p>
    ${text ? `<div class="library-progress">${data.ratio !== null ? `<progress max="${data.total}" value="${data.score}" aria-label="${escapeRankingText(text)}"></progress>` : ''}<span>${text}</span></div>` : ''}
  </a>`;
}

function libraryDaily(state) {
  const root = state.root;
  dailyPaint(root.querySelector('[data-library-day-cards]'), dailyBoxCards(state.daily, state.loading));
  paintWeeklyBox(state);
}

function librarySection(category, entries, state, collapse) {
  const expanded = state.expandedCategories.has(category.id);
  const subset = collapse && !expanded ? entries.slice(0, libraryPreviewLimit) : entries;
  const remaining = entries.length - subset.length;
  const exact = state.user && entries.every(({ data }) => data.tried || data.untried);
  return `<section class="library-section home-${category.id}" aria-labelledby="library-heading-${category.id}">
    <div class="library-section-heading"><h2 id="library-heading-${category.id}"><span></span>${category.name}</h2>
      ${exact ? `<small>${entries.filter(({ data }) => data.tried).length} of ${entries.length} played</small>` : ''}</div>
    <div class="library-grid" id="library-grid-${category.id}">${subset.map(({ game, data }) => libraryGameCard(game, data)).join('')}</div>
    ${collapse && entries.length > libraryPreviewLimit ? `<button class="library-more" type="button" aria-controls="library-grid-${category.id}" aria-expanded="${expanded}" data-library-more="${category.id}">
      ${remaining ? `Show ${remaining} more ${category.name.toLowerCase()} games` : `Show fewer ${category.name.toLowerCase()} games`}</button>` : ''}
  </section>`;
}

function libraryMoreCategories() {
  return `<section class="library-section" aria-labelledby="library-more-heading"><h2 id="library-more-heading">More categories</h2>
    ${libraryCategoryOrder.filter(id => !libraryOpenCategories.includes(id)).map(id => {
      const category = categories.find(item => item.id === id);
      const count = games.filter(game => game.category === id).length;
      return `<a class="library-category-row home-${id}" href="${categoryPageHref(id)}">
        ${graphic(category.art, 'sticker')}<strong>${category.name}</strong><small>${count} ${count === 1 ? 'game' : 'games'}</small><span aria-hidden="true">›</span>
      </a>`;
    }).join('')}
  </section>`;
}

function renderLibrary(state) {
  const { root, route } = state;
  const category = route.category;
  const entries = games.map(game => ({ game, data: libraryGameData(game, state) }));
  const untried = root.querySelector('[data-library-untried]');
  untried.textContent = !document.body.dataset.libraryCategoryPage && Number.isSafeInteger(state.mumlaDuplicates) && Number.isSafeInteger(state.gamesTried) && state.gamesTried >= 0 && state.gamesTried <= games.length + ((state.teamDuplicates || 0)+state.mumlaDuplicates)
    ? ` · ${games.length - state.gamesTried + ((state.teamDuplicates || 0)+state.mumlaDuplicates)} you haven't tried` : '';
  const sort = root.querySelector('[data-library-sort]');
  const progress = entries.some(({ data }) => data.ratio !== null);
  const option = sort.querySelector('[value="progress"]');
  if (progress && !option) sort.add(new Option('Progress', 'progress'));
  else if (!progress) {
    option?.remove();
    if (state.sort === 'progress') state.sort = 'default';
  }
  sort.value = state.sort;
  const notPlayed = root.querySelector('[data-library-not-played]');
  notPlayed.hidden = !entries.some(({ data }) => data.untried);
  if (notPlayed.hidden) state.notPlayed = false;
  notPlayed.setAttribute('aria-pressed', String(state.notPlayed));
  root.querySelector('[data-library-daily-filter]').setAttribute('aria-pressed', String(state.dailyOnly));

  const matches = entries.filter(({ game, data }) => (!category || game.category === category.id) &&
    (!route.tag || game.tags.includes(route.tag.id)) && (!state.notPlayed || data.untried) &&
    (!state.dailyOnly || homeDailyGames.includes(game.id)) && Number.isFinite(gameSearchRank(game, state.words)));
  if (state.sort === 'alphabetical') {
    matches.sort((a, b) => a.game.name.localeCompare(b.game.name, 'en'));
  } else if (state.sort === 'progress') {
    matches.sort((a, b) => (b.data.ratio ?? -1) - (a.data.ratio ?? -1));
  } else if (state.words.length) {
    matches.sort((a, b) => gameSearchRank(a.game, state.words) - gameSearchRank(b.game, state.words) ||
      a.game.name.localeCompare(b.game.name, 'en'));
  }
  const browse = !category && state.sort === 'default' && !state.words.length && !state.notPlayed && !state.dailyOnly;
  const hasFilters = category || state.words.length || state.notPlayed || state.dailyOnly;
  root.querySelector('.library-daily-box').hidden = !browse;
  root.querySelector('.library-weekly-box').hidden = !browse;
  const announcement = root.querySelector('[data-library-announcement]');
  announcement.textContent = !browse ? `${matches.length} ${matches.length === 1 ? 'game' : 'games'} found` : '';
  const results = !matches.length
    ? `<div class="library-empty"><h2>${hasFilters ? 'No games match' : 'No games available'}</h2><p>Try a different search or category.</p>
         ${hasFilters ? '<button class="library-more" type="button" data-library-reset>Clear filters</button>' : ''}</div>`
    : browse ? libraryOpenCategories.map(id => librarySection(
      categories.find(item => item.id === id), matches.filter(({ game }) => game.category === id), state, true
    )).join('') + libraryMoreCategories()
      : category ? librarySection(category, matches, state, false)
        : `<div class="library-grid">${matches.map(({ game, data }) => libraryGameCard(game, data)).join('')}</div>`;
  homePaint(root.querySelector('[data-library-results]'), results);
  libraryDaily(state);
}

function paintLibraryRoute(state) {
  const { route, root } = state;
  for (const link of root.querySelectorAll('[data-library-category]')) {
    if (link.dataset.libraryCategory === (route.category?.id || '')) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  const strip = root.querySelector('.library-categories');
  const current = strip.querySelector('[aria-current]');
  if (current.offsetLeft < strip.scrollLeft || current.offsetLeft + current.offsetWidth > strip.scrollLeft + strip.clientWidth) {
    strip.scrollLeft = Math.max(0, current.offsetLeft - 8);
  }
  const sub = root.querySelector('.library-subcategories');
  const tags = route.category ? availableSubcategories(route.category, games.filter(game => game.category === route.category.id)) : [];
  sub.hidden = tags.length < 2;
  homePaint(sub, sub.hidden ? '' : [{ id: '', name: 'All' }, ...tags].map(tag => {
    const selected = (route.tag?.id || '') === tag.id;
    return `<a href="${libraryHref(route.category.id, tag.id)}"${selected ? ' aria-current="page"' : ''}>${escapeRankingText(tag.name)}</a>`;
  }).join(''));
  const currentTag = sub.querySelector('[aria-current]');
  if (currentTag && currentTag.offsetLeft + currentTag.offsetWidth > sub.scrollLeft + sub.clientWidth) {
    sub.scrollLeft = Math.max(0, currentTag.offsetLeft - 8);
  }
}

function readLibrary(state, refreshDailyOnly = false) {
  state.request?.abort();
  state.request = new AbortController();
  const { signal } = state.request;
  state.loading = true;
  libraryDaily(state);
  if (shellAuth.loading && shellAuth.enabled) return;
  const { user, privateClient } = shellAuth;
  const client = shellAuth.enabled ? user ? privateClient : authClient : null;
  const current = () => libraryState === state && !signal.aborted && state.user === shellAuth.user;
  void homeRead(client, 'disco_mumla_snapshot', {}, signal).then(data => {
    if (!current()) return;
    state.loading = false;
    state.daily = data?.daily || null;
    state.weekly = data?.weekly || null;
    const time = Date.parse(data?.server_now);
    state.offset = Number.isFinite(time) ? time - Date.now() : 0;
    state.weeklyReset = libraryWeeklyReset(Date.now() + state.offset);
    const rows = user && Array.isArray(data?.games) ? data.games : [];
    state.teamDuplicates = extraTeamGames(rows);
    state.mumlaDuplicates = mumlaAttemptDuplicates(rows);
    state.progress = new Map(displayRows(rows, 'game').map(row => [row.game, row]));
    renderLibrary(state);
    void homeWarTotal(client, user, rows, signal).then(updated => {
      if (!current() || updated === rows) return;
      state.progress = new Map(displayRows(updated, 'game').map(row => [row.game, row]));
      renderLibrary(state);
    });
  });
  if (client && user && !user.is_anonymous && !refreshDailyOnly) {
    void homeRead(client, 'disco_profile_activity', {}, signal).then(data => {
      if (!current()) return;
      state.gamesTried = progressCount(data?.games_tried);
      renderLibrary(state);
    });
  }
}

function updateLibraryAccount() {
  if (!libraryState) return;
  libraryState.user = shellAuth.user;
  libraryState.progress = new Map();
  libraryState.mumlaDuplicates = null;
  libraryState.gamesTried = null;
  libraryState.teamDuplicates = 0;
  libraryState.daily = null;
  libraryState.weekly = null;
  libraryState.weeklyReset = null;
  libraryState.loading = true;
  renderLibrary(libraryState);
  readLibrary(libraryState);
}

function libraryTick(state) {
  const now = Date.now() + state.offset;
  const crossed = dailyPuzzles.filter(id => Date.parse(state.daily?.[id]?.reset_at) <= now);
  const weekCrossed = state.weeklyReset != null && now >= state.weeklyReset;
  if (weekCrossed) { state.weekly = null; state.weeklyReset = null; }
  if (crossed.length || weekCrossed) {
    for (const id of crossed) delete state.daily[id];
    readLibrary(state, true);
  }
}

function mountLibrary(route) {
  const root = document.querySelector('.games-library');
  if (libraryState?.root !== root && libraryState) {
    libraryState.request?.abort();
    clearInterval(libraryState.timer);
    libraryState = null;
  }
  if (!root || !route) return;
  if (libraryState) {
    if (route.dailyOnly || libraryState.route.dailyOnly) libraryState.dailyOnly = Boolean(route.dailyOnly);
    libraryState.route = route;
    paintLibraryRoute(libraryState);
    renderLibrary(libraryState);
    return;
  }
  const state = { root, route, words: [], sort: 'default', notPlayed: false, dailyOnly: Boolean(route.dailyOnly),
    expandedCategories: new Set(), totals: knownCompletionTotals(), progress: new Map(), offset: 0 };
  libraryState = state;
  paintLibraryRoute(state);
  updateLibraryAccount();
  state.timer = setInterval(() => { if (!document.hidden) libraryTick(state); }, 1000);
}

document.addEventListener('visibilitychange', () => {
  if (libraryState && !document.hidden) libraryTick(libraryState);
});

document.addEventListener('input', event => {
  if (event.target.id !== 'library-search' || !libraryState) return;
  libraryState.words = gameSearchTerms(event.target.value);
  renderLibrary(libraryState);
});

document.addEventListener('change', event => {
  if (!libraryState || !event.target.matches('[data-library-sort]')) return;
  libraryState.sort = event.target.value;
  renderLibrary(libraryState);
});

document.addEventListener('click', event => {
  const state = libraryState;
  const button = event.target.closest('.games-library button');
  if (!state || !button) return;
  if (button.hasAttribute('data-library-more')) {
    const category = button.dataset.libraryMore;
    if (!libraryOpenCategories.includes(category)) return;
    const expanded = !state.expandedCategories.has(category);
    if (expanded) state.expandedCategories.add(category);
    else state.expandedCategories.delete(category);
    renderLibrary(state);
    const target = expanded ? state.root.querySelector(`#library-grid-${category} a:nth-child(${libraryPreviewLimit + 1})`)
      : state.root.querySelector(`[data-library-more="${category}"]`);
    target?.focus({ preventScroll: true });
    if (!expanded) target?.scrollIntoView({ block: 'nearest' });
    return;
  }
  if (button.hasAttribute('data-library-not-played')) state.notPlayed = !state.notPlayed;
  else if (button.hasAttribute('data-library-daily-filter')) state.dailyOnly = !state.dailyOnly;
  else if (button.hasAttribute('data-library-reset')) {
    const search = document.getElementById('library-search');
    search.value = '';
    state.words = [];
    state.notPlayed = false;
    state.dailyOnly = false;
    state.sort = 'default';
    if (document.body.dataset.libraryCategoryPage) { location.assign('/games'); return; }
    if (!document.body.hasAttribute('data-library-index-page') && location.hash !== '#games') location.hash = '#games';
    search.focus();
  } else return;
  renderLibrary(state);
});
