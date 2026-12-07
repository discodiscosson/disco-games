// The same RPC signatures and global scope as the existing homepage.
const publicRankingsPreviewHost = 'disco-games-git-disco-20-disco8.vercel.app';
const leaderboardSources = {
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

function rankingIdentity(entry, unit) {
  const title = 'US States completed (50/50)';
  const award = unit === 'states' && entry.scoreValue === 50
    ? '<span class="ranking-award ranking-completed"><span aria-hidden="true">⭐</span> Completed</span>'
    : unit === 'points' && entry.profileId
      ? `<span class="ranking-award ranking-overall-award" data-us-states-award="${entry.profileId}" role="img" aria-label="${title}" title="${title}" hidden>⭐</span>`
      : '';
  return `<div class="ranking-identity"><strong class="ranking-name">${rankingName(entry)}</strong>${award}</div>`;
}

async function loadRankingAwards(results, signal) {
  // Read only public game stats using opaque profile IDs, never display names.
  // Awards load independently so an unavailable profile cannot block rankings.
  if (location.origin !== 'https://www.disco.games' || SUPABASE_URL !== productionAuthOrigin) return;
  await Promise.all(Array.from(results.querySelectorAll('[data-us-states-award]'), async badge => {
    const id = badge.dataset.usStatesAward;
    if (!/^[0-9a-f]{32}$/.test(id)) return;
    try {
      const url = new URL('/rest/v1/rpc/disco_public_player', productionAuthOrigin);
      url.searchParams.set('p_profile_id', id);
      const response = await fetch(url, {
        method: 'GET', headers: { apikey: SUPABASE_ANON_KEY },
        credentials: 'omit', redirect: 'error', cache: 'no-store', signal
      });
      if (!response.ok) return;
      const data = await response.json();
      if (!signal.aborted && badge.isConnected && data?.profile_id === id
        && Array.isArray(data.games) && data.games.some(game => game?.game_id === 'us-states' && game.completed === 50)) {
        badge.hidden = false;
      }
    } catch { /* Leave unverified awards hidden. */ }
  }));
}

function rankingResults(data, user, unit, publicPreview) {
  const entries = data.entries.map(rankingEntry).filter(Boolean).sort((a, b) => a.pos - b.pos);
  const registered = user && !user.is_anonymous;
  const mine = registered && data.me?.user_id === user.id ? rankingEntry(data.me) : null;
  const podium = entries[0]?.pos === 1 && entries[1]?.pos === 2 && entries[2]?.pos === 3 && entries[3]?.pos !== 3;
  const remaining = podium ? entries.slice(3) : entries;
  const overall = unit === 'points';
  const scoreLabel = overall ? 'points' : unit === 'words' ? 'words solved' : `${unit} found`;
  const personal = publicPreview ? 'Sign in to see your personal rank.' : !registered
    ? 'Sign in to see your personal rank.'
    : mine ? `#${mine.pos} · ${mine.score} ${scoreLabel}` : overall ? 'No overall rank yet. Play any game to earn points.' : 'No personal rank is available for this game.';
  return `
    <section aria-labelledby="ranking-scope">
      <h2 id="ranking-scope">${overall ? 'Overall Leaderboard' : 'Global leaderboard'}</h2>
      <p class="ranking-note">${overall ? 'Ranked by total points across all games' : `Ranked by ${scoreLabel}`}</p>
      ${podium ? `<ol class="podium" aria-label="Top three placements">
        ${entries.slice(0, 3).map(entry => `
          <li class="podium-place place-${entry.pos}">
            <span class="medal" aria-label="Place ${entry.pos}">${entry.pos}</span>
            ${rankingIdentity(entry, unit)}<span>${entry.country}</span>
            <strong class="podium-score">${entry.score}</strong>
          </li>`).join('')}
      </ol>` : ''}
      ${remaining.length ? `${podium ? '<h3 class="other-placements">Other placements</h3>' : ''}
        <ol class="rank-list" aria-label="Placements">${remaining.map(entry => `
          <li value="${entry.pos}"><span class="rank-position">#${entry.pos}</span>${rankingIdentity(entry, unit)}
            <span class="rank-country">${entry.country}</span><strong>${entry.score}</strong></li>`).join('')}</ol>` : ''}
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
    && location.hash === '#rankings'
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
  const { rpc, filters, unit } = leaderboardSources[rankingGame];
  const user = publicPreview ? null : shellAuth.user;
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
  if (rankingGame === 'us-states' && !user) {
    results.innerHTML = '<p>Sign in to view the US States leaderboard.</p><a class="inline-link" href="#profile">Go to Profile</a>';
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
    if (publicPreview) {
      data = await readPublicPreviewLeaderboard(rpc, signal);
    } else {
      const client = typeof previewGoogleReadOnly !== 'undefined' && previewGoogleReadOnly ? shellAuth.privateClient : authClient;
      if (!client) throw new Error('Ranking service unavailable');
      const response = await client.rpc(rpc, { ...filters, p_limit: 10 }).abortSignal(signal);
      if (response.error) throw new Error('Could not load leaderboard');
      data = response.data;
    }
    if (data !== null && !Array.isArray(data?.entries)) throw new Error('Could not load leaderboard');
    if (!signal.aborted) {
      results.innerHTML = rankingResults(data ?? { entries: [] }, user, unit, publicPreview);
      if (unit === 'points') void loadRankingAwards(results, signal);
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
  loadRankings();
});

document.addEventListener('click', event => {
  if (!event.target.closest('[data-ranking-retry]')) return;
  if (authClient || isPublicRankingsPreview()) loadRankings();
  else location.reload();
});
