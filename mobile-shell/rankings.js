// The same RPC signatures and global scope as the existing homepage.
const publicRankingsPreviewHost = 'disco-games-git-disco-20-disco8.vercel.app';
const leaderboardSources = {
  cities: { rpc: 'disco_leaderboard_page', filters: { p_game: 'cities' }, unit: 'cities' },
  'car-plates': { rpc: 'disco_leaderboard_page', filters: { p_game: 'car-plates' }, unit: 'countries' },
  hashi: { rpc: 'disco_leaderboard_page', filters: { p_game: 'hashi' }, unit: 'puzzles' },
  skyscrapers: { rpc: 'disco_leaderboard_page', filters: { p_game: 'skyscrapers' }, unit: 'puzzles' },
  akari: { rpc: 'disco_leaderboard_page', filters: { p_game: 'akari' }, unit: 'puzzles' },
  minesweeper: { rpc: 'disco_leaderboard_page', filters: { p_game: 'minesweeper' }, unit: 'puzzles' },
  zip: { rpc: 'disco_leaderboard_page', filters: { p_game: 'zip' }, unit: 'puzzles' },
  tango: { rpc: 'disco_leaderboard_page', filters: { p_game: 'tango' }, unit: 'puzzles' },
  'queens-star-battle': { rpc: 'disco_leaderboard_page', filters: { p_game: 'queens-star-battle' }, unit: 'puzzles' },
  'killer-sudoku': { rpc: 'disco_leaderboard_page', filters: { p_game: 'killer-sudoku' }, unit: 'puzzles' },
  'killer-sudoku-daily': { rpc: 'disco_leaderboard_page', filters: { p_game: 'killer-sudoku-daily' }, unit: 'puzzles' },
  'sudoku-daily': { rpc: 'disco_leaderboard_page', filters: { p_game: 'sudoku-daily' }, unit: 'puzzles' },
  nonogram: { rpc: 'disco_leaderboard_page', filters: { p_game: 'nonogram' }, unit: 'puzzles' },
  kakuro: { rpc: 'disco_leaderboard_page', filters: { p_game: 'kakuro' }, unit: 'puzzles' },
  discodoku: { rpc: 'disco_leaderboard_page', filters: { p_game: 'discodoku' }, unit: 'puzzles' },
  battleships: { rpc: 'disco_leaderboard_page', filters: { p_game: 'battleships' }, unit: 'puzzles' },
  slitherlink: { rpc: 'disco_leaderboard_page', filters: { p_game: 'slitherlink' }, unit: 'puzzles' },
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
  'daily-disco': { rpc: 'disco_leaderboard_page', filters: { p_game: 'daily-disco' }, unit: 'points' },
  'daily-flags': { rpc: 'disco_leaderboard_page', filters: { p_game: 'daily-flags' }, unit: 'perfect rounds' },
  flag: { rpc: 'get_flag_leaderboard', filters: { p_continent: null, p_subcategory: null }, unit: 'flags' },
  war: { rpc: 'gw_get_leaderboard', filters: {}, unit: 'wars' },
  elections: { rpc: 'ue_get_leaderboard', filters: {}, unit: 'elections' },
  mumla: { rpc: 'disco_mumla_board', filters: {}, unit: 'words' },
  f1: { rpc: 'f1_get_leaderboard', filters: {}, unit: 'tracks' },
  'us-states': { rpc: 'us_state_get_leaderboard', filters: {}, unit: 'states' },
  'team-colors': { rpc: 'disco_leaderboard_page', unit: 'teams' },
  elements: { rpc: 'el_get_leaderboard', filters: {}, unit: 'elements' },
  'mlb-ballparks': { rpc: 'bp_get_leaderboard', filters: {}, unit: 'ballparks' }
};
// A completion award requires every item in the game's global catalog.
const fixedCompletionTotals = Object.freeze({
  cities: 1000,
  'car-plates': 146,
  'basketball-play-offs': 99,
  'hockey-play-offs': 199,
  'football-play-offs': 145,
  capitals: 197,
  'football-stadiums': 202,
  countries: 197,
  'football-kits': 200, artist: 293, movie: 249, airport: 294, elections: 60, f1: 51, 'us-states': 50,
  'team-colors': 124, 'nhl-team-colors': 32, 'nba-team-colors': 30, 'nfl-team-colors': 32,
  'mlb-team-colors': 30, elements: 118, 'mlb-ballparks': 30
});
const dynamicCompletionGames = ['career', 'flag', 'war'];
const completionGameNames = Object.freeze({
  cities: 'Cities',
  'car-plates': 'Car Plates',
  'basketball-play-offs': 'Basketball Play-offs',
  'hockey-play-offs': 'Hockey Play-offs',
  'football-play-offs': 'Football Play-offs',
  capitals: 'Capitals',
  'football-stadiums': 'Football Stadiums',
  countries: 'Countries',
  'football-kits': 'Football Kits', artist: 'Guess the Artist', movie: 'Guess the Movie', career: 'Careers', flag: 'Flags', airport: 'Airports',
  war: 'Guess the War', elections: 'US Elections', f1: 'F1 Tracks',
  'us-states': 'US States', 'team-colors': 'Team Colors', elements: 'Elements', 'mlb-ballparks': 'MLB Ballparks'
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
    flag: /^[A-Z]{2}$/.test(code) ? String.fromCodePoint(...Array.from(code, c => 0x1F1E6 + c.charCodeAt(0) - 65)) : '',
    pos, scoreValue: score, score: rankingScores.format(score),
    profileId: typeof row.profile_id === 'string' && /^[0-9a-f]{32}$/.test(row.profile_id) ? row.profile_id : null,
    name: escapeRankingText(name),
    country: /^[A-Z]{2}$/.test(code) ? escapeRankingText(rankingCountryNames.of(code)) : ''
  };
}

function rankingName(entry) {
  return entry.profileId ? `<a class="ranking-player-link" href="#player/${entry.profileId}">${entry.name}</a>` : entry.name;
}

function boardName(entry) {
  const flag = entry.flag ? `<span aria-hidden="true">${entry.flag}</span> ` : '';
  return flag + rankingName(entry);
}

function rankingOverallAward(entry) {
  if (!entry.profileId) return '';
  const cached = cachedAwardProfile(entry.profileId, entry.scoreValue);
  const ids = completedAwardGames(cached, knownCompletionTotals());
  return `<span class="ranking-overall-award" data-game-awards="${entry.profileId}" data-award-score="${entry.scoreValue}" ${ids.length ? '' : 'hidden'}>${awardStars(ids)}</span>`;
}

function rankingIdentity(entry, gameId) {
  const completed = boardView?.period === 'all' && isCompletedGame(gameId, entry.scoreValue, knownCompletionTotals());
  const award = completed || (boardView?.period === 'all' && dynamicCompletionGames.includes(gameId))
    ? `<span class="ranking-award ranking-completed" data-completion-score="${entry.scoreValue}" ${completed ? '' : 'hidden'}><span aria-hidden="true">⭐</span> Completed</span>`
    : '';
  return `<div class="ranking-identity"><strong class="ranking-name">${boardName(entry)}</strong>${award}</div>`;
}

function completedAwardGames(data, totals) {
  if (!Array.isArray(data?.games)) return [];
  const completed = new Set(teamRows(data.games).filter(game => game && Object.hasOwn(completionGameNames, game.game_id)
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
        profile = { score, games: teamRows(data.games).filter(game => game && Object.hasOwn(completionGameNames, game.game_id)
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

const boardPeriods = { all: 'All time', month: 'Monthly', day: 'Daily' };
const boardSessionGames = new Set([
  'what', 'va', 'mumla', 'mumla-eng', 'war', 'mlb-ballparks', 'elements', 'us-states',
  'countries', 'football-stadiums', 'f1', 'elections', 'team-colors'
]);
const boardLimit = 10;
const boardRoute = game => game === 'overall' ? '#rankings' : '#rankings/' + game;

// Christmas 2026: decorate every visible podium avatar, not individual accounts.
function boardChristmasHat(now = Date.now()) {
  // December 24–26 inclusive, Stockholm time.
  return now >= Date.parse('2026-12-23T23:00:00Z') &&
    now < Date.parse('2026-12-26T23:00:00Z');
}

function boardAvatar(entry, christmasHat = false) {
  return `<span class="boards-avatar" aria-hidden="true"${entry.profileId ? ' data-board-profile-style="' + entry.profileId + '"' : ''}${christmasHat ? ' data-christmas-hat' : ''}>${escapeRankingText(entry.initials)}</span>`;
}

function boardUnit(id) {
  return leaderboardSources[id.endsWith('team-colors') ? 'team-colors' : id].unit;
}

function boardScore(entry, unit) {
  return `<strong>${entry.score}</strong>${unit === 'points' ? ' <small>pts</small>' : ''}`;
}

function boardPodium(entries, showAwards, gameId = 'overall', mine = null) {
  const christmasHat = boardChristmasHat();
  const leaders = entries.filter(row => row.pos <= 3);
  // Keep the real server ranks. Two or three shared leaders can occupy equal gold steps.
  if (!leaders.length || leaders.length > 3) return '';
  const sharedFirst = leaders.length >= 2 && leaders[0].pos === 1 && leaders[1].pos === 1;
  const validSharedFirst = sharedFirst && (leaders.length === 2 ||
    leaders[2].pos === 1 || leaders[2].pos === 3);
  if (!validSharedFirst && leaders.some((row, i) => row.pos !== i + 1)) return '';
  const order = validSharedFirst ? leaders.map((_, index) => index) :
    [1, 0, 2].filter(index => index < leaders.length);
  const crown = '<svg class="boards-crown" viewBox="0 0 34 22" aria-hidden="true"><path d="M3 19 5 5l7 7 5-10 5 10 7-7 2 14z"/></svg>';
  return `<ol class="boards-podium" data-size="${leaders.length}" aria-label="Top places">${order.map(index => {
    const entry = leaders[index];
    const individual = gameId !== 'overall';
    const own = individual && entry.profileId && entry.profileId === mine?.profileId;
    const sourceUnit = boardUnit(gameId);
    const unit = sourceUnit === 'play-off points' ? 'points' : sourceUnit;
    const name = individual && (gameId.endsWith('team-colors') || Object.hasOwn(completionGameNames, gameId))
      ? rankingIdentity(entry, gameId) : boardName(entry);
    return `<li class="boards-place boards-place-${entry.pos}">${entry.pos === 1 ? crown : ''}${boardAvatar(entry, christmasHat)}
      <div class="boards-podium-name">${name}${showAwards ? rankingOverallAward(entry) : ''}${own ? '<span class="boards-you">You</span>' : ''}</div>
      <div class="boards-podium-score">${entry.country ? entry.country + ' · ' : ''}${boardScore(entry, unit)}${individual && unit !== 'points' ? ' <small>' + escapeRankingText(unit) + '</small>' : ''}</div>
      <div class="boards-step" aria-label="${sharedFirst && entry.pos === 1 ? 'Shared first place' : 'Place ' + entry.pos}">${entry.pos}</div>
    </li>`;
  }).join('')}</ol>`;
}

function boardTopEntries(entries) {
  return entries.map(rankingEntry).filter(entry => entry && entry.pos <= boardLimit).slice(0, boardLimit);
}

function boardListEntries(entries, podium) {
  return podium ? entries.filter(entry => entry.pos > 3) : entries;
}

function boardRow(entry, { gameId, mine, leader, showAwards }) {
  const own = entry.profileId && entry.profileId === mine?.profileId;
  const individual = gameId !== 'overall';
  const unit = boardUnit(gameId);
  const ratio = leader ? Math.min(1, entry.scoreValue / leader.scoreValue) : 0;
  const completion = individual && (gameId.endsWith('team-colors') || Object.hasOwn(completionGameNames, gameId))
    ? rankingIdentity(entry, gameId) : `<strong class="ranking-name">${boardName(entry)}</strong>`;
  return `<li value="${entry.pos}" class="boards-row${own ? ' boards-own' : ''}">
    <span class="boards-position${individual && entry.pos <= 3 ? ' boards-medal-' + entry.pos : ''}" aria-label="Place ${entry.pos}">#${entry.pos}</span>
    ${boardAvatar(entry)}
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
      <div><p class="boards-eyebrow">Your rank · ${period === 'week' ? 'This week' : boardPeriods[period]}</p><strong class="boards-personal-rank">#${rankingScores.format(mine.pos)}</strong></div>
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
  const unit = boardUnit(gameId) === 'play-off points' ? 'points' : boardUnit(gameId);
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

// Sort by the same all-time point breakdown as the public player card, not game ranks.
let boardPickerSession = null;

function boardPickerAccount() {
  const user = shellAuth.user;
  return !shellAuth.loading && user && !user.is_anonymous && shellAuth.privateClient ? user.id : null;
}

const dailyDiscoBoard = {id:'daily-disco',name:'Daily Disco',category:'logic',art:'trophy',url:'#home'};
function boardPickerGames(catalogue) {
  return [{ id: 'overall', name: 'Overall', category: 'overall' },
    ...catalogue.filter(game => Object.hasOwn(leaderboardSources, game.id)), dailyDiscoBoard];
}

function boardPickerPoints(rows, catalogue) {
  if (!Array.isArray(rows)) return null;
  const ids = new Set(catalogue.filter(game => game.id !== 'overall').map(game => game.id));
  const points = new Map();
  for (const row of displayRows(rows)) {
    if (!ids.has(row?.game_id)) continue;
    if (points.has(row.game_id) || !Number.isSafeInteger(row.completed) || row.completed < 0) return null;
    points.set(row.game_id, row.completed);
  }
  if (ids.has('daily-disco') && !points.has('daily-disco')) points.set('daily-disco',0);
  return points.size === ids.size ? points : null;
}

function boardPickerOrder(catalogue, points) {
  if (!points) return catalogue;
  const overall = catalogue.filter(game => game.id === 'overall');
  const rest = catalogue.filter(game => game.id !== 'overall');
  return [...overall, ...rest.sort((a, b) => points.get(b.id) - points.get(a.id))];
}

function boardPicker(boardGames, selected) {
  return boardGames.map(game => `<a href="${boardRoute(game.id)}" class="boards-chip boards-${game.category}" data-board-game="${game.id}"
    ${selected === game.id ? 'aria-current="page"' : ''}><span aria-hidden="true"></span>${escapeRankingText(game.name)}</a>`).join('');
}

function rankingsPage(games, graphic) {
  const points = boardPickerSession?.account === boardPickerAccount() ? boardPickerSession?.points : null;
  const boardGames = boardPickerOrder(boardPickerGames(games), points);
  const game = boardGames.find(item => item.id === rankingGame);
  const overall = rankingGame === 'overall';
  const category = categories.find(item => item.id === game.category);
  const period = initialBoardPeriod();
  return `<div class="boards boards-${game.category}" data-board="${game.id}">
    <div class="boards-title"><h1>Leaderboard</h1><span>${graphic('trophy', 'sticker')}</span></div>
    <div class="boards-periods" role="group" aria-label="Period">${Object.entries(boardPeriods).map(([key, label]) =>
      `<button type="button" data-board-period="${key}" aria-pressed="${key === period}">${label}</button>`).join('')}</div>
    <nav class="boards-picker" aria-label="Switch leaderboard">${boardPicker(boardGames, game.id)}</nav>
    ${period === 'week' ? '<h2 data-week-heading>This week</h2>' : ''}
    ${overall ? '' : `
      <section class="boards-hero">
        <div class="boards-hero-meta"><span>${category.name}</span><span class="boards-player-count"></span></div>
        <div class="boards-hero-title"><h2>${escapeRankingText(game.name)}</h2>${graphic(game.art, 'sticker')}</div>
        <div class="boards-hero-stats"></div>
        <a class="boards-play" href="${game.url}">${game.id==="daily-disco"?"View":"Play"} ${escapeRankingText(game.name)}</a>
      </section>
      ${game.id === 'team-colors' ? `<div class="boards-periods team-filter" role="group" aria-label="League">
        ${['All', ...Object.keys(teamLimits)].map(key => `<button type="button" data-team-league="${key}" aria-pressed="${key === 'All'}">${key}</button>`).join('')}
      </div>` : ''}`}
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
  // Home links to a weekly snapshot. Keep that view until a standard filter is chosen.
  return location.hash === '#rankings/overall/week' ? 'week' : boardView?.period ?? 'all';
}

let boardView;

function resetBoardPickerSession() {
  boardPickerSession?.controller?.abort();
  boardPickerSession = null;
}

function applyBoardPickerOrder(points) {
  const strip = document.querySelector('.boards-picker:not([hidden])');
  if (!strip) return;
  const links = [...strip.querySelectorAll('[data-board-game]')];
  const order = boardPickerOrder(boardPickerGames(games), points);
  if (links.length !== order.length || links.every((link, index) => link.dataset.boardGame === order[index].id)) return;
  const byId = new Map(links.map(link => [link.dataset.boardGame, link]));
  if (!order.every(game => byId.has(game.id))) return;
  const left = strip.scrollLeft;
  const active = strip.querySelector('[aria-current]');
  const focused = links.includes(document.activeElement) ? document.activeElement : null;
  const anchor = active && active.offsetLeft + active.offsetWidth > left &&
    active.offsetLeft < left + strip.clientWidth && rankingGame !== 'overall'
    ? active : left > 0 ? links.find(link => link.offsetLeft + link.offsetWidth > left) : null;
  const relative = anchor ? anchor.offsetLeft - left : 0;
  strip.replaceChildren(...order.map(game => byId.get(game.id)));
  strip.scrollLeft = anchor ? Math.max(0, anchor.offsetLeft - relative) : boardPickerScroll(strip, null);
  if (focused) focused.focus({ preventScroll: true });
}

function prepareBoardPickerOrder() {
  const account = boardPickerAccount();
  if (boardPickerSession?.account === account) return;
  const hadPersonalOrder = Boolean(boardPickerSession?.points);
  resetBoardPickerSession();
  if (hadPersonalOrder) applyBoardPickerOrder(null);
  const session = { account, points: null, controller: new AbortController() };
  boardPickerSession = session;
  if (!account) return;
  const client = shellAuth.privateClient;
  const { signal } = session.controller;
  const current = () => !signal.aborted && boardPickerSession === session && boardPickerAccount() === account;
  void (async () => {
    try {
      const overall = await client.rpc('disco_leaderboard_page',
        { p_game: 'overall', p_period: 'all', p_offset: 0, p_limit: 1 }, { get: true }).abortSignal(signal);
      if (!current() || overall.error || overall.data?.status !== 'ok') return;
      const mine = rankingEntry(overall.data.me);
      if (!mine?.profileId) return;
      const card = await client.rpc('disco_public_player_card', { p_profile_id: mine.profileId }).abortSignal(signal);
      if (!current() || card.error || card.data?.profile_id !== mine.profileId) return;
      const points = boardPickerPoints(card.data.games, boardPickerGames(games));
      if (!points) return;
      session.points = points;
      applyBoardPickerOrder(points);
    } catch { /* Keep the original catalogue order when score data is unavailable. */ }
  })();
}

function boardPickerScroll(strip, previousScroll) {
  if (previousScroll !== null && Number.isFinite(previousScroll)) return previousScroll;
  const active = strip.querySelector('[aria-current]');
  if (!active) return strip.scrollLeft;
  // Only a newly opened leaderboard needs to reveal an offscreen active chip.
  if (active.offsetLeft < strip.scrollLeft) return active.offsetLeft;
  return Math.max(strip.scrollLeft, active.offsetLeft + active.offsetWidth - strip.clientWidth);
}
function loadRankings(previousPickerScroll = null) {
  rankingRequest?.abort();
  const results = document.getElementById('ranking-results');
  if (!results) {
    boardView = null;
    resetBoardPickerSession();
    return;
  }
  const newView = boardView?.results !== results;
  if (newView) boardView = { results, period: initialBoardPeriod() };
  const strip = results.closest('.boards').querySelector('.boards-picker:not([hidden])');
  if (strip && newView) strip.scrollLeft = boardPickerScroll(strip, previousPickerScroll);
  prepareBoardPickerOrder();
  void fetchBoard();
}

async function fetchBoard() {
  rankingRequest?.abort();
  const state = boardView;
  const { results, period } = state;
  const gameId = rankingGame === 'team-colors' && state.league ? state.league + '-team-colors' : rankingGame;
  const overall = gameId === 'overall';
  const user = shellAuth.user;
  const publicPreview = isPublicRankingsPreview();
  results.setAttribute('aria-busy', 'true');
  results.innerHTML = '<p class="boards-status" role="status">Loading leaderboard…</p>';
  if (shellAuth.loading && shellAuth.enabled) return;
  results.setAttribute('aria-busy', 'false');
  if (!shellAuth.enabled && !publicPreview) {
    results.innerHTML = '<p class="boards-status" role="status">Live leaderboards are disabled in this preview.</p>';
    return;
  }
  if (boardSessionGames.has(rankingGame) && !user) {
    results.innerHTML = '<p class="boards-status"><a class="inline-link" href="#profile">Sign in</a> to view this leaderboard.</p>';
    boardStats({}, gameId);
    return;
  }

  const controller = new AbortController();
  const { signal } = controller;
  rankingRequest = controller;
  results.setAttribute('aria-busy', 'true');
  const client = user ? shellAuth.privateClient : authClient;
  const args = { p_game: gameId, p_period: period, p_offset: 0, p_limit: boardLimit };

  try {
    let data;
    if (publicPreview) data = await readPublicPreviewLeaderboard(args, signal);
    else {
      if (!client) throw new Error('Ranking service unavailable');
      const rpc = gameId === 'mumla' ? 'disco_mumla_board' : 'disco_leaderboard_page';
      const request = gameId === 'mumla' ? {p_period:period,p_offset:0,p_limit:boardLimit} : args;
      const response = await client.rpc(rpc, request, { get: true }).abortSignal(signal);
      if (response.error) throw response.error;
      data = response.data;
    }
    if (signal.aborted) return;
    if (data?.status === 'unavailable') {
      if (!overall) boardStats({}, gameId);
      results.innerHTML = '<p class="boards-status" role="status">This period is unavailable because complete point history does not cover it yet.</p>';
      return;
    }
    if (data?.status !== 'ok' || !Array.isArray(data.entries)) throw new Error('Invalid leaderboard');
    const page = boardTopEntries(data.entries);
    const mine = user && !user.is_anonymous ? rankingEntry(data.me) : null;
    const leader = rankingEntry(data.leader);
    const showAwards = overall && period === 'all';
    const podium = boardPodium(page, showAwards, gameId, mine);
    const options = { gameId, mine, leader, showAwards };
    const rows = boardListEntries(page, podium);
    results.innerHTML = `${overall ? boardPersonal(mine, rankingEntry(data.above), user, period) : ''}${podium}
      ${rows.length ? '<div class="boards-list"><ol aria-label="Placements">' + rows.map(entry => boardRow(entry, options)).join('') + '</ol></div>'
        : !page.length ? '<p class="boards-status" role="status">No scores have been posted yet.</p>' : ''}`;
    void paintBoardProfileStyles(results, signal);
    if (!overall) boardStats(data, gameId);
    if (period === 'all' && (overall || dynamicCompletionGames.includes(gameId))) {
      const totals = client ? readCompletionTotals(client, signal, gameId) : Promise.resolve(knownCompletionTotals());
      void loadRankingAwards(results, signal, gameId, totals);
    }
  } catch {
    if (signal.aborted) return;
    const retryMarkup = `<div class="boards-status" role="status">Could not load the leaderboard.
      <button type="button" data-ranking-retry>Try again</button></div>`;
    results.innerHTML = retryMarkup;
  } finally {
    if (!signal.aborted) results.setAttribute('aria-busy', 'false');
  }
}

document.addEventListener('click', event => {
  const button = event.target.closest('.boards button');
  if (!button || !boardView) return;
  if (button.hasAttribute('data-ranking-retry') && !authClient && !isPublicRankingsPreview()) {
    location.reload();
    return;
  }
  if (button.hasAttribute('data-ranking-retry')) {
    void fetchBoard();
    return;
  }
  if (button.dataset.teamLeague) {
    boardView.league = button.dataset.teamLeague === 'All' ? '' : button.dataset.teamLeague.toLowerCase();
    button.parentElement.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed', 'false');
    button.setAttribute('aria-pressed', 'true');
    document.querySelector('.boards-play').href = '/play/team-colors' + (boardView.league ? '?league=' + boardView.league : '');
  } else if (button.dataset.boardPeriod) {
    if (boardView.period === button.dataset.boardPeriod) return;
    document.querySelector('[data-week-heading]')?.remove();
    if (location.hash === '#rankings/overall/week') history.replaceState(null, '', '#rankings');
    boardView.period = button.dataset.boardPeriod;
    button.parentElement.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed', 'false');
    button.setAttribute('aria-pressed', 'true');
  } else return;
  void fetchBoard();
});
