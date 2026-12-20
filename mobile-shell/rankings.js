// The same RPC signatures and global scope as the existing homepage.
const publicRankingsPreviewHost = 'disco-games-git-disco-20-disco8.vercel.app';
const leaderboardSources = {
  sudoku: { rpc: 'disco_leaderboard_page', filters: { p_game: 'sudoku' }, unit: 'puzzles' },
  what: { rpc: 'vocab_get_leaderboard', filters: { p_game: 'what' }, unit: 'words' },
  va: { rpc: 'vocab_get_leaderboard', filters: { p_game: 'va' }, unit: 'words' },
  'basketball-play-offs': { rpc: 'bpo_get_leaderboard', filters: {}, unit: 'play-off points' },
  'hockey-play-offs': { rpc: 'hpo_get_leaderboard', filters: {}, unit: 'play-off points' },
  'football-play-offs': { rpc: 'fpo_get_leaderboard', filters: {}, unit: 'play-off points' },
  'football-stadiums': { rpc: 'stadiums_get_leaderboard', filters: {}, unit: 'clubs' },
  countries: { rpc: 'countries_get_leaderboard', filters: {}, unit: 'countries' },
  capitals: { rpc: 'capitals_get_leaderboard', filters: {}, unit: 'countries' },
  'football-kits': { rpc: 'fk_get_leaderboard', filters: {}, unit: 'clubs' },
  artist: { rpc: 'ar_get_leaderboard', filters: {}, unit: 'artists' },
  movie: { rpc: 'mv_get_leaderboard', filters: {}, unit: 'movies' },
  overall: { rpc: 'disco_overall_leaderboard', filters: {}, unit: 'points' },
  career: { rpc: 'get_leaderboard', filters: { p_league_id: null, p_club_id: null }, unit: 'players' },
  airport: { rpc: 'ap_get_leaderboard', filters: { p_continent: null }, unit: 'airports' },
  flag: { rpc: 'get_flag_leaderboard', filters: { p_continent: null, p_subcategory: null }, unit: 'flags' },
  war: { rpc: 'gw_get_leaderboard', filters: {}, unit: 'wars' },
  elections: { rpc: 'ue_get_leaderboard', filters: {}, unit: 'elections' },
  mumla: { rpc: 'mumla_get_leaderboard', filters: {}, unit: 'words' },
  'mumla-eng': { rpc: 'mumla_eng_get_leaderboard', filters: {}, unit: 'words' },
  f1: { rpc: 'f1_get_leaderboard', filters: {}, unit: 'tracks' },
  'us-states': { rpc: 'us_state_get_leaderboard', filters: {}, unit: 'states' },
  'nhl-team-colors': { rpc: 'tc_get_leaderboard', filters: { p_league: 'NHL' }, unit: 'teams' },
  'nba-team-colors': { rpc: 'tc_get_leaderboard', filters: { p_league: 'NBA' }, unit: 'teams' },
  'nfl-team-colors': { rpc: 'tc_get_leaderboard', filters: { p_league: 'NFL' }, unit: 'teams' },
  'mlb-team-colors': { rpc: 'tc_get_leaderboard', filters: { p_league: 'MLB' }, unit: 'teams' },
  elements: { rpc: 'el_get_leaderboard', filters: {}, unit: 'elements' },
  'mlb-ballparks': { rpc: 'bp_get_leaderboard', filters: {}, unit: 'ballparks' }
};
// A completion award requires every item in the game's global catalog.
const fixedCompletionTotals = Object.freeze({
  'basketball-play-offs': 99,
  'hockey-play-offs': 199,
  'football-play-offs': 145,
  capitals: 195,
  'football-stadiums': 202,
  countries: 197,
  'football-kits': 200, artist: 293, movie: 249, airport: 294, elections: 60, f1: 51, 'us-states': 50,
  'nhl-team-colors': 32, 'nba-team-colors': 30, 'nfl-team-colors': 32,
  'mlb-team-colors': 30, elements: 118, 'mlb-ballparks': 30
});
const dynamicCompletionGames = ['career', 'flag', 'war'];
const completionGameNames = Object.freeze({
  'basketball-play-offs': 'Basketball Play-offs',
  'hockey-play-offs': 'Hockey Play-offs',
  'football-play-offs': 'Football Play-offs',
  capitals: 'Capitals',
  'football-stadiums': 'Football Stadiums',
  countries: 'Countries',
  'football-kits': 'Football Kits', artist: 'Guess the Artist', movie: 'Guess the Movie', career: 'Guess the Career', flag: 'Flag Quiz', airport: 'Guess the Airport',
  war: 'Guess the War', elections: 'US Elections', f1: 'F1 Tracks',
  'us-states': 'US States', 'nhl-team-colors': 'NHL Team Colors',
  'nba-team-colors': 'NBA Team Colors', 'nfl-team-colors': 'NFL Team Colors',
  'mlb-team-colors': 'MLB Team Colors', elements: 'Elements', 'mlb-ballparks': 'MLB Ballparks'
});
function isCompletedGame(gameId, score, totals) {
  return Object.hasOwn(totals, gameId) && Number.isSafeInteger(totals[gameId])
    && totals[gameId] > 0 && score === totals[gameId];
}
// Cache public completion counts briefly within this browser tab.
const awardCacheTTL = 120000;
const awardCache = new Map();
function readAwardCache(key) {
  let item = awardCache.get(key);
  if (!item) {
    try { item = JSON.parse(sessionStorage.getItem('disco-awards-v1:' + key)); } catch {}
  }
  if (!item || !Number.isFinite(item.at) || Date.now() - item.at >= awardCacheTTL || item.at > Date.now()) {
    awardCache.delete(key);
    try { sessionStorage.removeItem('disco-awards-v1:' + key); } catch {}
    return null;
  }
  return item.value;
}
function writeAwardCache(key, value) {
  const item = { at: Date.now(), value };
  awardCache.set(key, item);
  try { sessionStorage.setItem('disco-awards-v1:' + key, JSON.stringify(item)); } catch {}
}
function knownCompletionTotals() {
  const totals = { ...fixedCompletionTotals };
  for (const id of dynamicCompletionGames) {
    const count = readAwardCache('total:' + id);
    if (Number.isSafeInteger(count) && count > 0) totals[id] = count;
  }
  return totals;
}
function cachedAwardProfile(id, score) {
  const item = readAwardCache('profile:' + id);
  return item?.score === score && Array.isArray(item.games) ? item : null;
}
async function readCompletionTotals(client, signal, gameId) {
  const totals = knownCompletionTotals();
  if (!client) return totals;
  const readers = {
    career: async () => {
      const { count, error } = await client.from('players').select('id', { count: 'exact', head: true }).abortSignal(signal);
      if (error) throw error;
      return count;
    },
    flag: async () => {
      const { data, error } = await client.rpc('get_flag_list').abortSignal(signal);
      if (error || !Array.isArray(data) || !data.every(row => row?.id != null)) throw Error('Catalog unavailable');
      return new Set(data.map(row => row.id)).size;
    },
    war: async () => {
      const { data, error } = await client.rpc('gw_my_progress').abortSignal(signal);
      if (error) throw error;
      return data?.total;
    }
  };
  await Promise.all(dynamicCompletionGames.filter(id => (gameId === 'overall' || id === gameId) && !Object.hasOwn(totals, id)).map(async id => {
    try {
      const count = await readers[id]();
      if (!signal.aborted && Number.isSafeInteger(count) && count > 0) {
        totals[id] = count;
        writeAwardCache('total:' + id, count);
      }
    } catch { /* No guessed completion totals. */ }
  }));
  return totals;
}
const rankingCountryNames = new Intl.DisplayNames(['en'], { type: 'region' });
const rankingScores = new Intl.NumberFormat('en');
let rankingGame = 'overall';
let rankingRequest;

function escapeRankingText(text) {
  return String(text).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
}

function rankingEntry(row) {
  const pos = Number(row?.pos);
  const score = Number(row?.score);
  if (!Number.isSafeInteger(pos) || pos < 1 || !Number.isFinite(score) || score <= 0) return null;
  const code = typeof row.country_code === 'string' ? row.country_code.toUpperCase() : '';
  const name = typeof row.username === 'string' && row.username.trim() ? row.username.trim() : 'Player';
  const initials = name.split(/\s+/u).slice(0, 2).map(word => Array.from(word)[0].toLocaleUpperCase('en')).join('');
  return {
    initials,
    pos, scoreValue: score, score: rankingScores.format(score),
    profileId: typeof row.profile_id === 'string' && /^[0-9a-f]{32}$/.test(row.profile_id) ? row.profile_id : null,
    name: escapeRankingText(name),
    country: /^[A-Z]{2}$/.test(code) ? escapeRankingText(rankingCountryNames.of(code)) : ''
  };
}

function rankingName(entry) {
  return entry.profileId ? `<a class="ranking-player-link" href="#player/${entry.profileId}">${entry.name}</a>` : entry.name;
}

function rankingOverallAward(entry) {
  if (!entry.profileId) return '';
  const cached = cachedAwardProfile(entry.profileId, entry.scoreValue);
  const ids = completedAwardGames(cached, knownCompletionTotals());
  return `<span class="ranking-overall-award" data-game-awards="${entry.profileId}" data-award-score="${entry.scoreValue}" ${ids.length ? '' : 'hidden'}>${awardStars(ids)}</span>`;
}

function rankingIdentity(entry, gameId) {
  const completed = isCompletedGame(gameId, entry.scoreValue, knownCompletionTotals());
  const award = completed || dynamicCompletionGames.includes(gameId)
    ? `<span class="ranking-award ranking-completed" data-completion-score="${entry.scoreValue}" ${completed ? '' : 'hidden'}><span aria-hidden="true">⭐</span> Completed</span>`
    : '';
  return `<div class="ranking-identity"><strong class="ranking-name">${rankingName(entry)}</strong>${award}</div>`;
}

function completedAwardGames(data, totals) {
  if (!Array.isArray(data?.games)) return [];
  const completed = new Set(data.games.filter(game => game && Object.hasOwn(completionGameNames, game.game_id)
    && isCompletedGame(game.game_id, game.completed, totals)).map(game => game.game_id));
  return Object.keys(completionGameNames).filter(id => completed.has(id));
}

function awardStars(ids) {
  return ids.map(id => {
    const title = escapeRankingText(completionGameNames[id] + ' completed');
    return `<span class="ranking-star" role="img" aria-label="${title}" title="${title}">⭐</span>`;
  }).join('');
}

async function loadRankingAwards(results, signal, gameId, totalsPromise) {
  if (gameId !== 'overall') {
    const totals = await totalsPromise;
    if (signal.aborted) return;
    for (const badge of results.querySelectorAll('[data-completion-score]')) {
      if (badge.isConnected) badge.hidden = !isCompletedGame(gameId, Number(badge.dataset.completionScore), totals);
    }
    return;
  }
  // Existing public stats endpoint: no private data or display-name matching.
  if (location.origin !== 'https://www.disco.games' || SUPABASE_URL !== productionAuthOrigin) return;
  await Promise.all(Array.from(results.querySelectorAll('[data-game-awards]'), async badge => {
    const id = badge.dataset.gameAwards;
    if (!/^[0-9a-f]{32}$/.test(id)) return;
    try {
      const score = Number(badge.dataset.awardScore);
      if (!Number.isSafeInteger(score) || score <= 0) return;
      let profile = cachedAwardProfile(id, score);
      if (!profile) {
        const url = new URL('/rest/v1/rpc/disco_public_player', productionAuthOrigin);
        url.searchParams.set('p_profile_id', id);
        const response = await fetch(url, {
          method: 'GET', headers: { apikey: SUPABASE_ANON_KEY },
          credentials: 'omit', redirect: 'error', cache: 'no-store', signal
        });
        if (!response.ok) return;
        const data = await response.json();
        if (signal.aborted || data?.profile_id !== id || !Array.isArray(data.games)) return;
        profile = { score, games: data.games.filter(game => game && Object.hasOwn(completionGameNames, game.game_id)
          && Number.isSafeInteger(game.completed) && game.completed >= 0)
          .map(({ game_id, completed }) => ({ game_id, completed })) };
        writeAwardCache('profile:' + id, profile);
      }
      const show = totals => {
        if (signal.aborted || !badge.isConnected) return;
        const ids = completedAwardGames(profile, totals);
        badge.innerHTML = awardStars(ids);
        badge.hidden = !ids.length;
      };
      // Fixed awards must not wait for a slow dynamic catalog.
      show(knownCompletionTotals());
      show(await totalsPromise);
    } catch { /* Leave unverified awards hidden. */ }
  }));
}

function isPublicRankingsPreview() {
  return location.protocol === 'https:'
    && location.hostname === publicRankingsPreviewHost
    && (location.hash === '#rankings' || location.hash.startsWith('#rankings/'))
    && SUPABASE_URL === productionAuthOrigin
    && (!shellAuth.enabled || !shellAuth.user);
}

const boardPeriods = { week: 'This week', month: 'Month', all: 'All time' };
const boardSessionGames = new Set([
  'what', 'va', 'mumla', 'mumla-eng', 'war', 'mlb-ballparks', 'elements', 'us-states',
  'countries', 'football-stadiums', 'f1', 'elections', 'nhl-team-colors',
  'nba-team-colors', 'nfl-team-colors', 'mlb-team-colors'
]);
const boardPageSize = 12;
const gameBoardLimit = 10;
const boardRoute = game => game === 'overall' ? '#rankings' : '#rankings/' + game;

function boardAvatar(entry) {
  return `<span class="boards-avatar" aria-hidden="true">${escapeRankingText(entry.initials)}</span>`;
}

function boardScore(entry, unit) {
  return `<strong>${entry.score}</strong>${unit === 'points' ? ' <small>pts</small>' : ''}`;
}

function boardPodium(entries, showAwards, gameId = 'overall', mine = null) {
  const leaders = entries.filter(row => row.pos <= 3);
  // A three-step podium is only possible if all three places are unshared.
  if (leaders.length !== 3 || leaders.some((row, i) => row.pos !== i + 1)) return '';
  const crown = '<svg class="boards-crown" viewBox="0 0 34 22" aria-hidden="true"><path d="M3 19 5 5l7 7 5-10 5 10 7-7 2 14z"/></svg>';
  return `<ol class="boards-podium" aria-label="Top three places">${[1, 0, 2].map(index => {
    const entry = leaders[index];
    const individual = gameId !== 'overall';
    const own = individual && entry.profileId && entry.profileId === mine?.profileId;
    const sourceUnit = leaderboardSources[gameId].unit;
    const unit = sourceUnit === 'play-off points' ? 'points' : sourceUnit;
    const name = individual && Object.hasOwn(completionGameNames, gameId)
      ? rankingIdentity(entry, gameId) : rankingName(entry);
    return `<li class="boards-place boards-place-${entry.pos}">${entry.pos === 1 ? crown : ''}${boardAvatar(entry)}
      <div class="boards-podium-name">${name}${showAwards ? rankingOverallAward(entry) : ''}${own ? '<span class="boards-you">You</span>' : ''}</div>
      <div class="boards-podium-score">${entry.country ? entry.country + ' · ' : ''}${boardScore(entry, unit)}${individual && unit !== 'points' ? ' <small>' + escapeRankingText(unit) + '</small>' : ''}</div>
      <div class="boards-step" aria-label="Place ${entry.pos}">${entry.pos}</div>
    </li>`;
  }).join('')}</ol>`;
}

function boardRow(entry, { gameId, mine, leader, showAwards }) {
  const own = entry.profileId && entry.profileId === mine?.profileId;
  const individual = gameId !== 'overall';
  const unit = leaderboardSources[gameId].unit;
  const ratio = leader ? Math.min(1, entry.scoreValue / leader.scoreValue) : 0;
  const completion = individual && Object.hasOwn(completionGameNames, gameId)
    ? rankingIdentity(entry, gameId) : `<strong class="ranking-name">${rankingName(entry)}</strong>`;
  return `<li value="${entry.pos}" class="boards-row${own ? ' boards-own' : ''}">
    <span class="boards-position${individual && entry.pos <= 3 ? ' boards-medal-' + entry.pos : ''}" aria-label="Place ${entry.pos}">#${entry.pos}</span>
    ${individual ? '' : boardAvatar(entry)}
    <div class="boards-identity"><div class="boards-row-heading">${completion}${showAwards ? rankingOverallAward(entry) : ''}${own ? '<span class="boards-you">You</span>' : ''}</div>
      ${entry.country ? `<div class="boards-country">${entry.country}</div>` : ''}
      ${individual ? `<progress class="boards-meter" aria-hidden="true" max="1" value="${ratio}"></progress>` : ''}</div>
    <div class="boards-score">${boardScore(entry, unit)}</div>
  </li>`;
}

function boardPersonal(mine, above, user, period) {
  if (!user || user.is_anonymous) return '';
  if (!mine) return '<div class="boards-status">No personal rank for this selection yet.</div>';
  const ratio = above ? mine.scoreValue / (above.scoreValue + 1) : 1;
  return `<section class="boards-personal" aria-label="Your rank">
    <div class="boards-personal-top">${boardAvatar(mine)}
      <div><p class="boards-eyebrow">Your rank · ${boardPeriods[period]}</p><strong class="boards-personal-rank">#${rankingScores.format(mine.pos)}</strong></div>
      <div class="boards-personal-score">${boardScore(mine, 'points')}</div>
    </div>
    ${mine.pos === 1 ? '<p>You\'re in the lead!</p>' : above
      ? `<p>${rankingScores.format(above.scoreValue - mine.scoreValue + 1)} pts to pass ${rankingName(above)}</p>
         <progress class="boards-meter" aria-hidden="true" max="1" value="${ratio}"></progress>` : ''}
  </section>`;
}

function boardStats(data, gameId) {
  const mine = shellAuth.user && !shellAuth.user.is_anonymous ? rankingEntry(data.me) : null;
  const leader = rankingEntry(data.leader);
  const stats = document.querySelector('.boards-hero-stats');
  if (!stats) return;
  const unit = leaderboardSources[gameId].unit === 'play-off points' ? 'points' : leaderboardSources[gameId].unit;
  const gap = mine && leader ? leader.scoreValue - mine.scoreValue : null;
  stats.innerHTML = [
    [mine?.score, `Your score · ${unit}`],
    [mine && '#' + rankingScores.format(mine.pos), 'Your rank'],
    [gap === null ? null : mine.pos === 1 ? 'Leading' : rankingScores.format(gap === 0 ? 1 : gap),
      mine?.pos === 1 ? 'First place' : gap === 0 ? 'To pass #1' : 'To match #1']
  ].map(([value, title]) => `<div><strong>${value ?? '—'}</strong><span>${title}</span></div>`).join('');
  const count = document.querySelector('.boards-player-count');
  count.textContent = Number.isSafeInteger(data.total) ? `${rankingScores.format(data.total)} ${data.total === 1 ? 'player' : 'players'}` : '';
}

function boardPicker(boardGames, selected) {
  return boardGames.map(game => `<a href="${boardRoute(game.id)}" class="boards-chip boards-${game.category}"
    ${selected === game.id ? 'aria-current="page"' : ''}><span aria-hidden="true"></span>${escapeRankingText(game.name)}</a>`).join('');
}

function rankingsPage(games, graphic) {
  const boardGames = [{ id: 'overall', name: 'Overall', category: 'overall' }, ...games.filter(game => Object.hasOwn(leaderboardSources, game.id))];
  const game = boardGames.find(item => item.id === rankingGame);
  const overall = rankingGame === 'overall';
  const category = categories.find(item => item.id === game.category);
  return `<div class="boards boards-${game.category}" data-board="${game.id}">
    ${overall ? `<div class="boards-title"><h1>Leaderboards</h1><span>${graphic('trophy', 'sticker')}</span></div>
      <div class="boards-periods" role="group" aria-label="Period">${Object.entries(boardPeriods).map(([period, label]) =>
        `<button type="button" data-board-period="${period}" aria-pressed="${period === initialBoardPeriod()}">${label}</button>`).join('')}</div>
      <div class="boards-scope"${shellAuth.loading || !shellAuth.user || shellAuth.user.is_anonymous ? ' hidden' : ''}><button class="boards-chip" type="button" data-board-country="" aria-pressed="true">Global</button>
        <button class="boards-chip" type="button" data-board-country hidden></button>
        <button class="boards-chip" type="button" aria-expanded="false" aria-controls="boards-picker" data-board-picker>By game</button>
      </div>
      <nav class="boards-picker" id="boards-picker" aria-label="By game" hidden>${boardPicker(boardGames, game.id)}</nav>`
    : `<a class="boards-back" href="#rankings">‹ All leaderboards</a>
      <nav class="boards-picker" aria-label="Switch leaderboard">${boardPicker(boardGames, game.id)}</nav>
      <section class="boards-hero">
        <div class="boards-hero-meta"><span>${category.name}</span><span class="boards-player-count"></span></div>
        <div class="boards-hero-title"><h1>${escapeRankingText(game.name)}</h1>${graphic(game.art, 'sticker')}</div>
        <div class="boards-hero-stats"></div>
        <a class="boards-play" href="${game.url}">Play ${escapeRankingText(game.name)}</a>
      </section>`}
    <div id="ranking-results" aria-busy="true"><p class="boards-status" role="status">Loading leaderboard…</p></div>
  </div>`;
}

async function readPublicPreviewLeaderboard(args, signal) {
  const url = new URL('/rest/v1/rpc/disco_leaderboard_page', productionAuthOrigin);
  for (const [key, value] of Object.entries(args)) if (value !== null) url.searchParams.set(key, value);
  const response = await fetch(url, {
    method: 'GET', headers: { apikey: SUPABASE_ANON_KEY }, credentials: 'omit', redirect: 'error', cache: 'no-store', signal
  });
  if (!response.ok) throw new Error('Could not load leaderboard');
  return response.json();
}

function initialBoardPeriod() {
  return location.hash === '#rankings/overall/week' ? 'week' : 'all';
}

let boardView;
function loadRankings() {
  rankingRequest?.abort();
  const results = document.getElementById('ranking-results');
  if (!results) {
    boardView = null;
    return;
  }
  if (boardView?.results !== results) boardView = { results, period: initialBoardPeriod(), country: '', entries: [], offset: 0 };
  const strip = results.closest('.boards').querySelector('.boards-picker:not([hidden])');
  if (strip) {
    const active = strip.querySelector('[aria-current]');
    strip.scrollLeft = Math.max(0, active.offsetLeft + active.offsetWidth - strip.clientWidth);
  }
  void fetchBoard();
}

async function fetchBoard(append = false) {
  rankingRequest?.abort();
  const state = boardView;
  const { results, period } = state;
  const gameId = rankingGame;
  const overall = gameId === 'overall';
  if (!overall && append) return;
  const user = shellAuth.user;
  const publicPreview = isPublicRankingsPreview();
  const board = results.closest('.boards');
  const scope = board.querySelector('.boards-scope');
  const registered = !shellAuth.loading && user && !user.is_anonymous;
  if (scope) {
    scope.hidden = !registered;
    if (!registered) {
      state.country = '';
      board.querySelector('#boards-picker').hidden = true;
      scope.querySelector('[data-board-picker]').setAttribute('aria-expanded', 'false');
    }
  }
  const countryChip = board.querySelector('[data-board-country]:nth-child(2)');
  if (countryChip) {
    const code = registered ? shellAuth.profile?.country_code?.toUpperCase() : '';
    countryChip.hidden = !/^[A-Z]{2}$/.test(code || '');
    countryChip.dataset.boardCountry = countryChip.hidden ? '' : code;
    countryChip.textContent = countryChip.hidden ? '' : rankingCountryNames.of(code);
    if (state.country && state.country !== code) state.country = '';
    for (const button of results.closest('.boards').querySelectorAll('[data-board-country]')) {
      button.setAttribute('aria-pressed', String(!button.hidden && button.dataset.boardCountry === state.country));
    }
  }

  if (!append) {
    results.setAttribute('aria-busy', 'true');
    state.entries = [];
    state.offset = 0;
    results.innerHTML = '<p class="boards-status" role="status">Loading leaderboard…</p>';
  }
  if (shellAuth.loading && shellAuth.enabled) return;
  results.setAttribute('aria-busy', 'false');
  if (!shellAuth.enabled && !publicPreview) {
    results.innerHTML = '<p class="boards-status" role="status">Live leaderboards are disabled in this preview.</p>';
    return;
  }
  if (boardSessionGames.has(gameId) && !user) {
    results.innerHTML = '<p class="boards-status"><a class="inline-link" href="#profile">Sign in</a> to view this leaderboard.</p>';
    boardStats({}, gameId);
    return;
  }

  const controller = new AbortController();
  const { signal } = controller;
  rankingRequest = controller;
  results.setAttribute('aria-busy', 'true');
  const more = results.querySelector('[data-board-more]');
  const retry = results.querySelector('[data-ranking-retry]');
  if (more) more.disabled = true;
  if (retry) retry.disabled = true;
  const client = user ? shellAuth.privateClient : authClient;
  const args = { p_game: gameId, p_period: period, p_offset: state.offset, p_limit: overall ? boardPageSize : gameBoardLimit };
  if (state.country) args.p_country = state.country;

  try {
    let data;
    if (publicPreview) data = await readPublicPreviewLeaderboard(args, signal);
    else {
      if (!client) throw new Error('Ranking service unavailable');
      const response = await client.rpc('disco_leaderboard_page', args, { get: true }).abortSignal(signal);
      if (response.error) throw response.error;
      data = response.data;
    }
    if (signal.aborted) return;
    if (data?.status === 'unavailable') {
      results.innerHTML = '<p class="boards-status" role="status">This period is unavailable because complete point history does not cover it yet.</p>';
      return;
    }
    if (data?.status !== 'ok' || !Array.isArray(data.entries)) throw new Error('Invalid leaderboard');
    const entries = data.entries.map(rankingEntry).filter(Boolean);
    const page = overall ? entries : entries.filter(entry => entry.pos <= gameBoardLimit).slice(0, gameBoardLimit);
    const mine = user && !user.is_anonymous ? rankingEntry(data.me) : null;
    const leader = rankingEntry(data.leader);
    const showAwards = overall && period === 'all';
    const podium = boardPodium(append ? state.entries : page, showAwards, gameId, mine);
    const options = { gameId, mine, leader, showAwards };
    if (!append) {
      results.innerHTML = `${overall ? boardPersonal(mine, rankingEntry(data.above), user, period) : ''}${podium}
        ${page.length ? '<div class="boards-list"><ol aria-label="Placements"></ol><div class="boards-list-footer"></div></div>'
          : '<p class="boards-status" role="status">No scores have been posted yet.</p>'}`;
    }
    const list = results.querySelector('.boards-list ol');
    if (list) {
      const known = new Set(state.entries.map(entry => entry.profileId));
      const newRows = page.filter(entry => !entry.profileId || !known.has(entry.profileId));
      list.insertAdjacentHTML('beforeend', newRows.slice(!append && podium ? 3 : 0).map(entry => boardRow(entry, options)).join(''));
      const footer = results.querySelector('.boards-list-footer');
      footer.innerHTML = overall && data.has_more ? `<button type="button" data-board-more>${append ? 'Show more players' : `Show all ${rankingScores.format(data.total)} players`}</button>` : '';
      // Keep focus on the newly revealed content when the pagination button is replaced.
      if (append && document.activeElement === document.body && (more || retry)) {
        const firstNewLink = newRows.length ? Array.from(list.children).at(-newRows.length)?.querySelector('a') : null;
        (firstNewLink || footer.querySelector('button'))?.focus({ preventScroll: true });
      }
    }
    state.entries.push(...page);
    state.offset += data.entries.length;
    if (!overall) boardStats(data, gameId);
    if (showAwards || dynamicCompletionGames.includes(gameId)) {
      const totals = client ? readCompletionTotals(client, signal, gameId) : Promise.resolve(knownCompletionTotals());
      void loadRankingAwards(results, signal, gameId, totals);
    }
  } catch {
    if (signal.aborted) return;
    const retryMarkup = `<div class="boards-status" role="status">Could not load the leaderboard.
      <button type="button" data-ranking-retry ${append ? 'data-append' : ''}>Try again</button></div>`;
    if (append) results.querySelector('.boards-list-footer').innerHTML = retryMarkup;
    else results.innerHTML = retryMarkup;
  } finally {
    if (!signal.aborted) results.setAttribute('aria-busy', 'false');
  }
}

document.addEventListener('click', event => {
  const button = event.target.closest('.boards button');
  if (!button || !boardView) return;
  if (button.hasAttribute('data-board-picker')) {
    const picker = document.getElementById('boards-picker');
    picker.hidden = !picker.hidden;
    button.setAttribute('aria-expanded', String(!picker.hidden));
    return;
  }
  if (button.hasAttribute('data-ranking-retry') && !authClient && !isPublicRankingsPreview()) {
    location.reload();
    return;
  }
  if (button.hasAttribute('data-board-more') || button.hasAttribute('data-ranking-retry')) {
    void fetchBoard(button.hasAttribute('data-board-more') || button.hasAttribute('data-append'));
    return;
  }
  if (button.dataset.boardPeriod) {
    if (boardView.period === button.dataset.boardPeriod) return;
    boardView.period = button.dataset.boardPeriod;
    document.querySelector('.boards-periods [aria-pressed="true"]').setAttribute('aria-pressed', 'false');
    button.setAttribute('aria-pressed', 'true');
  } else if (button.hasAttribute('data-board-country')) {
    if (boardView.country === button.dataset.boardCountry) return;
    boardView.country = button.dataset.boardCountry;
  } else return;
  void fetchBoard();
});
