// The same RPC signatures and global scope as the existing homepage.
const publicRankingsPreviewHost = 'disco-games-git-disco-20-disco8.vercel.app';
const leaderboardSources = {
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
  return {
    pos, scoreValue: score, score: rankingScores.format(score),
    profileId: typeof row.profile_id === 'string' && /^[0-9a-f]{32}$/.test(row.profile_id) ? row.profile_id : null,
    name: escapeRankingText(typeof row.username === 'string' && row.username.trim() ? row.username : 'Player'),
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

function rankingIdentity(entry, gameId, onPodium = true) {
  const completed = isCompletedGame(gameId, entry.scoreValue, knownCompletionTotals());
  const award = gameId === 'overall'
    ? (onPodium ? rankingOverallAward(entry) : '')
    : completed || dynamicCompletionGames.includes(gameId)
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

function rankingResults(data, user, unit, publicPreview, gameId) {
  const entries = data.entries.map(rankingEntry).filter(Boolean).sort((a, b) => a.pos - b.pos);
  const registered = user && !user.is_anonymous;
  const mine = registered && data.me?.user_id === user.id ? rankingEntry(data.me) : null;
  const podium = entries[0]?.pos === 1 && entries[1]?.pos === 2 && entries[2]?.pos === 3 && entries[3]?.pos !== 3;
  const remaining = podium ? entries.slice(3) : entries;
  const overall = unit === 'points';
  const scoreLabel = overall || unit === 'play-off points' ? 'points' : unit === 'words' ? 'words solved' : `${unit} found`;
  const personal = publicPreview ? 'Sign in to see your personal rank.' : !registered
    ? 'Sign in to see your personal rank.'
    : mine ? `#${mine.pos} · ${mine.score} ${scoreLabel}` : overall ? 'No overall rank yet. Play any game to earn points.' : 'No personal rank is available for this game.';
  return `
    <section aria-labelledby="ranking-scope">
      <h2 id="ranking-scope">${overall ? 'Overall Leaderboard' : 'Global leaderboard'}</h2>
      <p class="ranking-note">${overall ? 'Ranked by total points across all games' : unit === 'play-off points' ? '1 point per perfect play-off' : `Ranked by ${scoreLabel}`}</p>
      ${podium ? `<ol class="podium" aria-label="Top three placements">
        ${entries.slice(0, 3).map(entry => `
          <li class="podium-place place-${entry.pos}">
            <span class="medal" aria-label="Place ${entry.pos}">${entry.pos}</span>
            ${rankingIdentity(entry, gameId)}<span>${entry.country}</span>
            <strong class="podium-score">${entry.score}</strong>
          </li>`).join('')}
      </ol>` : ''}
      ${remaining.length ? `${podium ? '<h3 class="other-placements">Other placements</h3>' : ''}
        <ol class="rank-list${overall ? ' rank-list-overall' : ''}" aria-label="Placements">${remaining.map(entry => `
          <li value="${entry.pos}"><span class="rank-position">#${entry.pos}</span>${rankingIdentity(entry, gameId, false)}
            ${overall ? `<div class="rank-awards">${rankingOverallAward(entry)}</div>` : ''}<span class="rank-country">${entry.country}</span><strong class="rank-score">${entry.score}</strong></li>`).join('')}</ol>` : ''}
      ${entries.length ? '' : '<p class="ranking-note">No scores have been posted yet.</p>'}
    </section>
    <section class="empty personal-rank" aria-labelledby="personal-title">
      <h2 id="personal-title">Your rank</h2>
      <p>${personal}</p>
      ${registered ? '' : '<a class="inline-link" href="#profile">Go to Profile</a>'}
    </section>`;
}

function rankingsPage(games, graphic) {
  return `
    <div class="ranking-heading">
      <div><h1>Leaderboards</h1><p class="welcome">Compare scores across all games or by game.</p></div>
      ${graphic('trophy', 'ranking-sticker sticker')}
    </div>
    <form class="rank-filters" aria-label="Leaderboard filters">
      <label>Game
        <select name="game">${[{ id: 'overall', name: 'Overall Leaderboard' }, ...games, ...(!games.some(item => item.id === 'war') && location.hostname === 'disco-games-git-guess-the-war-disco8.vercel.app' ? [{ id: 'war', name: 'Guess the War' }] : [])].filter(item => Object.hasOwn(leaderboardSources, item.id)).map(item => `
          <option value="${item.id}" ${item.id === rankingGame ? 'selected' : ''}>${item.name}</option>`).join('')}</select>
      </label>
    </form>
    <div id="ranking-results" aria-live="polite"></div>`;
}

function isPublicRankingsPreview() {
  return location.protocol === 'https:'
    && location.hostname === publicRankingsPreviewHost
    && (location.hash === '#rankings' || location.hash.startsWith('#rankings/'))
    && SUPABASE_URL === productionAuthOrigin
    && (!shellAuth.enabled || !shellAuth.user);
}

async function readPublicPreviewLeaderboard(rpc, signal) {
  // GET uses PostgREST's read-only transaction. Omitted filters use global defaults.
  const url = new URL(`/rest/v1/rpc/${rpc}`, productionAuthOrigin);
  url.searchParams.set('p_limit', '10');
  const response = await fetch(url, {
    method: 'GET',
    headers: { apikey: SUPABASE_ANON_KEY },
    credentials: 'omit',
    redirect: 'error',
    signal
  });
  if (!response.ok) throw new Error('Could not load leaderboard');
  return response.json();
}

async function loadRankings() {
  rankingRequest?.abort();
  const results = document.getElementById('ranking-results');
  if (!results) return;
  const publicPreview = isPublicRankingsPreview();
  if (!shellAuth.enabled && !publicPreview) {
    results.textContent = 'Live rankings are disabled in this preview.';
    return;
  }
  if (shellAuth.loading && shellAuth.enabled) {
    results.textContent = 'Loading leaderboard…';
    return;
  }
  const controller = new AbortController();
  const { signal } = controller;
  rankingRequest = controller;
  const gameId = rankingGame;
  const { rpc, filters, unit } = leaderboardSources[gameId];
  const user = publicPreview ? null : shellAuth.user;
  if (['what', 'va'].includes(rankingGame) && !user) {
    results.innerHTML = '<p>Sign in to view the vocabulary leaderboard.</p><a class="inline-link" href="#profile">Go to Profile</a>';
    return;
  }
  if (['mumla', 'mumla-eng'].includes(rankingGame) && !user) {
    results.innerHTML = '<p>Sign in to view the Mumla leaderboard.</p><a class="inline-link" href="#profile">Go to Profile</a>';
    return;
  }
  if (leaderboardSources[rankingGame].rpc === 'tc_get_leaderboard' && !user) {
    results.innerHTML = '<p>Sign in to view the Team Colors leaderboard.</p><a class="inline-link" href="#profile">Go to Profile</a>';
    return;
  }
  if (rankingGame === 'mlb-ballparks' && !user) {
    results.innerHTML = '<p>Sign in to view the MLB Ballparks leaderboard.</p><a class="inline-link" href="#profile">Go to Profile</a>';
    return;
  }
  if (rankingGame === 'elements' && !user) {
    results.innerHTML = '<p>Sign in to view the Elements leaderboard.</p><a class="inline-link" href="#profile">Go to Profile</a>';
    return;
  }
  if (['us-states', 'countries', 'football-stadiums'].includes(rankingGame) && !user) {
    results.innerHTML = `<p>Sign in to view the ${completionGameNames[rankingGame]} leaderboard.</p><a class="inline-link" href="#profile">Go to Profile</a>`;
    return;
  }
  if (rankingGame === 'f1' && !user) {
    results.innerHTML = '<p>Sign in to view the F1 Tracks leaderboard.</p><a class="inline-link" href="#profile">Go to Profile</a>';
    return;
  }
  if (rankingGame === 'elections' && !user) {
    results.innerHTML = '<p>Sign in to view the US Elections leaderboard.</p><a class="inline-link" href="#profile">Go to Profile</a>';
    return;
  }
  if (rankingGame === 'war' && !user) {
    results.innerHTML = '<p>Sign in to view the Guess the War leaderboard.</p><a class="inline-link" href="#profile">Go to Profile</a>';
    return;
  }
  results.textContent = 'Loading leaderboard…';

  try {
    let data;
    let client = null;
    let totalsPromise;
    if (publicPreview) {
      totalsPromise = Promise.resolve(knownCompletionTotals());
      data = await readPublicPreviewLeaderboard(rpc, signal);
    } else {
      client = typeof previewGoogleReadOnly !== 'undefined' && previewGoogleReadOnly ? shellAuth.privateClient : authClient;
      if (!client) throw new Error('Ranking service unavailable');
      totalsPromise = readCompletionTotals(client, signal, gameId);
      const response = await client.rpc(rpc, { ...filters, p_limit: 10 }).abortSignal(signal);
      if (response.error) throw new Error('Could not load leaderboard');
      data = response.data;
    }
    if (data !== null && !Array.isArray(data?.entries)) throw new Error('Could not load leaderboard');
    if (!signal.aborted) {
      results.innerHTML = rankingResults(data ?? { entries: [] }, user, unit, publicPreview, gameId);
      if (gameId === 'overall' || dynamicCompletionGames.includes(gameId)) void loadRankingAwards(results, signal, gameId, totalsPromise);
    }
  } catch {
    if (signal.aborted) return;
    results.innerHTML = `<p>Could not load the leaderboard. Check your connection and try again.</p>
      <button class="ranking-retry" data-ranking-retry type="button">Try again</button>`;
  }
}

document.addEventListener('change', event => {
  const input = event.target;
  if (!input.matches('.rank-filters select[name="game"]') || !Object.hasOwn(leaderboardSources, input.value)) return;
  rankingGame = input.value;
  if (location.hash.startsWith('#rankings/')) history.replaceState(null, '', '#rankings/' + rankingGame);
  loadRankings();
});

document.addEventListener('click', event => {
  if (!event.target.closest('[data-ranking-retry]')) return;
  if (authClient || isPublicRankingsPreview()) loadRankings();
  else location.reload();
});
