// Public-only player profiles: use the opaque leaderboard profile ID, never an auth user ID.
let publicPlayerRequest;

function publicPlayerPage(profileId) {
  return `<a class="back" href="#rankings"><span aria-hidden="true">‹</span> Leaderboards</a>
    <div id="public-player" aria-live="polite" data-profile-id="${profileId}">
      <p class="ranking-note">Loading player profile…</p>
    </div>`;
}

async function loadPublicPlayer() {
  publicPlayerRequest?.abort();
  const panel = document.getElementById('public-player');
  if (!panel) return;
  const id = panel.dataset.profileId;
  if (!/^[0-9a-f]{32}$/.test(id)) return;
  // This public endpoint never needs session tokens, cookies or access to private tables.
  if (location.origin !== 'https://www.disco.games' || SUPABASE_URL !== productionAuthOrigin) {
    panel.textContent = 'Public player profiles are unavailable in this preview.';
    return;
  }
  const controller = new AbortController();
  publicPlayerRequest = controller;
  const { signal } = controller;
  panel.innerHTML = '<p class="ranking-note">Loading player profile…</p>';
  try {
    const url = new URL('/rest/v1/rpc/disco_public_player', productionAuthOrigin);
    url.searchParams.set('p_profile_id', id);
    const response = await fetch(url, {
      method: 'GET', headers: { apikey: SUPABASE_ANON_KEY },
      credentials: 'omit', redirect: 'error', cache: 'no-store', signal
    });
    if (!response.ok) throw new Error('Public profile unavailable');
    const data = await response.json();
    if (signal.aborted || !panel.isConnected) return;
    if (data === null) {
      panel.innerHTML = '<h1>Player profile</h1><p class="ranking-note">This player profile is no longer available.</p>';
      return;
    }
    if (data.profile_id !== id || !Array.isArray(data.games) || typeof data.username !== 'string') throw new Error('Invalid public profile');
    const labels = {
      'football-play-offs': 'Perfect play-offs', 'hockey-play-offs': 'Perfect play-offs', 'basketball-play-offs': 'Perfect play-offs',
      career: 'Players identified', flag: 'Flags identified', airport: 'Airports identified', capitals: 'Countries identified',
      what: 'Words found', va: 'Words found', war: 'Wars identified', mumla: 'Words solved', 'mumla-eng': 'Words solved', elections: 'Elections identified',
      f1: 'Tracks identified', 'football-stadiums': 'Clubs found', countries: 'Countries identified', 'us-states': 'States identified',
      'nhl-team-colors': 'Teams identified', 'nba-team-colors': 'Teams identified',
      'nfl-team-colors': 'Teams identified', 'mlb-team-colors': 'Teams identified',
      elements: 'Elements identified', 'mlb-ballparks': 'Ballparks identified', movie: 'Movies found', artist: 'Artists found', 'football-kits': 'Clubs found'
    };
    const stats = new Map(data.games.filter(row => row && Object.hasOwn(labels, row.game_id)
      && Number.isSafeInteger(row.completed) && row.completed > 0
      && Number.isSafeInteger(row.best_streak) && row.best_streak >= 0)
      .map(row => [row.game_id, row]));
    const name = escapeRankingText(data.username.trim() || 'Player');
    const code = typeof data.country_code === 'string' ? data.country_code.toUpperCase() : '';
    const country = /^[A-Z]{2}$/.test(code) ? escapeRankingText(rankingCountryNames.of(code)) : '';
    panel.innerHTML = `<section class="profile-identity public-player-identity" aria-label="Public player profile">
        <span class="profile-avatar">${graphic('disco', 'sticker')}</span>
        <h1>${name}</h1>
        ${country ? `<p>${country}</p>` : ''}
      </section>
      <section class="section" aria-labelledby="public-player-stats-title">
        <h2 id="public-player-stats-title">Game stats</h2>
        ${stats.size ? `<ul class="profile-stats public-player-stats">${games.filter(game => stats.has(game.id)).map(game => {
          const row = stats.get(game.id);
          return `<li class="profile-stat-card ${game.category}">
            <div class="profile-stat-heading">${graphic(game.art, 'sticker')}<h3>${game.name}</h3></div>
            <dl><div><dt>${labels[game.id]}</dt><dd>${rankingScores.format(row.completed)}</dd></div>
            ${game.id.endsWith('-play-offs') || ['what', 'va'].includes(game.id) ? '' : `<div><dt>Longest streak</dt><dd>${rankingScores.format(row.best_streak)}</dd></div>`}</dl>
          </li>`;
        }).join('')}</ul>` : '<p class="ranking-note">No game stats to display yet.</p>'}
      </section>`;
    document.title = 'Disco Games · ' + (data.username.trim() || 'Player');
  } catch {
    if (signal.aborted || !panel.isConnected) return;
    panel.innerHTML = '<p class="ranking-note">Could not load this player profile. Check your connection and try again.</p><button class="profile-button" type="button" data-public-player-retry>Try again</button>';
  }
}

document.addEventListener('click', event => {
  if (event.target.closest('[data-public-player-retry]')) loadPublicPlayer();
});
