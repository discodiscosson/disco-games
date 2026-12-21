// Public player cards use only opaque profile IDs. The server derives the comparison viewer from the session.
let publicPlayerRequest;

const publicPlayerCount = value => Number.isSafeInteger(value) && value >= 0 ? value : null;

function publicPlayerGames(rows) {
  const reported = new Map(teamRows(rows).filter(row => row && typeof row.game_id === 'string').map(row => [row.game_id, row]));
  return games.map(game => ({
    ...game,
    points: publicPlayerCount(reported.get(game.id)?.completed),
    best: publicPlayerCount(reported.get(game.id)?.best_streak),
    rank: publicPlayerCount(reported.get(game.id)?.rank) || null
  }));
}

function publicPlayerCategories(scores) {
  const totals = new Map();
  for (const { category, points } of scores) {
    if (points > 0) totals.set(category, (totals.get(category) ?? 0) + points);
  }
  return categories.map(category => ({ ...category, points: totals.get(category.id) ?? 0 }))
    .filter(category => category.points > 0).sort((a, b) => b.points - a.points);
}

function comparePublicPlayer(scores, viewerRows) {
  const viewer = new Map(publicPlayerGames(viewerRows).map(game => [game.id, game.points]));
  const compared = { you: 0, player: 0, tied: 0, unknown: 0, closest: null };
  for (const game of scores) {
    const yours = viewer.get(game.id);
    if (yours === null || game.points === null) {
      compared.unknown++;
      continue;
    }
    const gap = Math.abs(yours - game.points);
    if (yours > game.points) compared.you++;
    if (yours < game.points) compared.player++;
    if (yours > 0 && game.points > 0) {
      if (!gap) compared.tied++;
      else if (!compared.closest || gap < compared.closest.gap) compared.closest = { game, gap };
    }
  }
  return compared;
}

function publicPlayerPage(profileId) {
  return `<a class="public-player-back back" href="#rankings"><span aria-hidden="true">‹</span> Leaderboards</a>
    <div id="public-player" class="public-player" data-profile-id="${profileId}">
      <p class="ranking-note" role="status">Loading player profile…</p>
    </div>`;
}

function publicPlayerComparison(viewer, scores, name) {
  const callToAction = '<p>Sign in to compare your scores.</p><a class="inline-link" href="#profile">Go to Profile</a>';
  let body = callToAction;
  if (viewer?.state === 'unavailable') body = '<p>Comparison scores are unavailable.</p>';
  if (viewer?.state === 'ready' && Array.isArray(viewer.games)) {
    const { you, player, tied, unknown, closest } = comparePublicPlayer(scores, viewer.games);
    if (you + player + tied) {
      const unit = closest && leaderboardSources[closest.game.id]?.unit;
      const gapUnit = closest?.gap === 1 ? ({
        countries: 'country', matches: 'match', 'play-off points': 'play-off point'
      }[unit] ?? unit?.replace(/s$/, '') ?? 'point') : unit ?? 'points';
      body = `<div class="public-player-comparison-grid">
        <dl><dt>Games you lead</dt><dd>${rankingScores.format(you)}</dd></dl>
        <span aria-hidden="true">vs</span>
        <dl><dt>Games ${name} leads</dt><dd>${rankingScores.format(player)}</dd></dl>
      </div>${tied ? `<p>${rankingScores.format(tied)} tied ${tied === 1 ? 'game' : 'games'}.</p>` : ''}
      ${closest ? `<p>Closest fight: <strong>${escapeRankingText(closest.game.name)}</strong>, ${rankingScores.format(closest.gap)} ${gapUnit} apart.</p>` : ''}`;
    } else {
      body = unknown === scores.length ? '<p>Comparison scores are unavailable.</p>' : '<p>No scored games to compare yet.</p>';
    }
    if (unknown && unknown !== scores.length) body += '<p>Only games with verified scores for both players are counted.</p>';
  }
  return `<section class="public-player-comparison" aria-labelledby="public-player-compare-title">
    <h2 id="public-player-compare-title" tabindex="-1">You vs ${name}</h2>${body}
  </section>`;
}

function renderPublicPlayer(panel, data, registered) {
  const rawName = data.username.trim() || 'Player';
  const name = escapeRankingText(rawName);
  const initials = escapeRankingText(profileInitials(rawName));
  const code = typeof data.country_code === 'string' ? data.country_code.toUpperCase() : '';
  const country = profileCountries.includes(code) ? escapeRankingText(profileCountryNames.of(code)) : '';
  const scores = publicPlayerGames(data.games);
  const scored = scores.filter(game => game.points > 0).sort((a, b) => b.points - a.points);
  const strongest = publicPlayerCategories(scores);
  const leader = strongest[0];
  const overall = publicPlayerCount(data.overall_rank) || null;
  const since = data.best_day_complete_from;
  const sinceDate = typeof since === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(since)
    ? new Date(since + 'T00:00:00Z') : null;
  const hasCoverage = sinceDate && Number.isFinite(sinceDate.getTime()) && sinceDate.toISOString().slice(0, 10) === since;
  const bestDay = hasCoverage ? publicPlayerCount(data.best_day_points) : null;
  const bestDayHelp = hasCoverage
    ? 'Highest UTC day total since ' + new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' }).format(sinceDate) + ', including today.'
    : 'Best day is unavailable until complete point history is verified.';
  const scoredCount = rankingScores.format(scored.length);
  const gamesScored = scores.every(g => g.points !== null) ? scoredCount : scored.length ? '≥' + scoredCount : null;
  const viewer = data.viewer ?? (registered ? { state: 'unavailable' } : null);
  const comparable = viewer?.state !== 'self';
  const metric = (label, value, description) => `<div><dt>${label}</dt><dd${description ? ' aria-describedby="' + description + '"' : ''}>${value ?? '<span aria-label="Unavailable">—</span>'}</dd></div>`;

  panel.innerHTML = `<section class="public-player-card" aria-label="Public player profile">
      <span class="public-player-avatar" aria-hidden="true">${initials}</span>
      <h1>${name}</h1>
      ${country ? `<span class="public-player-country">${country}</span>` : ''}
      <dl class="public-player-summary">
        ${metric('Overall', overall ? '#' + rankingScores.format(overall) : null)}
        ${metric('Games scored', gamesScored)}
        ${metric('Best day', bestDay === null ? null : rankingScores.format(bestDay) + ' pts', 'public-player-best-day-help')}
      </dl>
      <p class="public-player-stat-help" id="public-player-best-day-help">${bestDayHelp}</p>
      ${comparable ? '<button class="public-player-compare-link" type="button" data-public-player-compare>Compare with me</button>' : ''}
    </section>
    ${strongest.length ? `<section class="public-player-categories" aria-labelledby="public-player-category-title">
      <h2 id="public-player-category-title">Strongest categories</h2>
      <ul>${strongest.map(category => `<li class="${category.id}">
        <div><strong>${escapeRankingText(category.name)}</strong><span>${rankingScores.format(category.points)} pts</span></div>
        <meter min="0" max="${leader.points}" value="${category.points}" aria-label="${escapeRankingText(category.name)} points relative to strongest category"></meter>
      </li>`).join('')}</ul>
    </section>` : ''}
    <section class="public-player-games" aria-labelledby="public-player-game-title">
      <h2 id="public-player-game-title">Game by game</h2>
      ${scored.length ? `<ul>${scored.map(game => {
        const medal = game.rank && game.rank <= 3 ? ` data-rank="${game.rank}"` : '';
        const showBest = game.best > 0 && !game.id.endsWith('-play-offs');
        return `<li class="${game.category}">
          <span class="public-player-game-dot" aria-hidden="true"></span>
          <strong>${escapeRankingText(game.name)}${game.id === 'team-colors' ? teamMeter(game.points) : ''}</strong>
          <span class="public-player-best">${showBest ? 'Best run ' + rankingScores.format(game.best) : ''}</span>
          <span class="public-player-points" aria-label="${game.points} points">${rankingScores.format(game.points)}</span>
          <span class="public-player-rank"${medal} aria-label="${game.rank ? 'Global rank ' + game.rank : 'Global rank unavailable'}">${game.rank ? '#' + rankingScores.format(game.rank) : '—'}</span>
        </li>`;
      }).join('')}</ul>` : '<p class="ranking-note">No scored games to display.</p>'}
    </section>
    ${comparable ? publicPlayerComparison(viewer, scores, name) : ''}`;
  document.title = 'Disco Games · ' + rawName;
}

async function fetchPublicPlayer(id, signal) {
  const registered = shellAuth.user && !shellAuth.user.is_anonymous && shellAuth.privateClient;
  if (registered) {
    const { data, error } = await registered.rpc('disco_public_player_card', { p_profile_id: id }).abortSignal(signal);
    if (!error) return data;
    if (error.code !== 'PGRST202') throw new Error('Public player card unavailable');
  }

  async function get(rpc) {
    const url = new URL('/rest/v1/rpc/' + rpc, productionAuthOrigin);
    url.searchParams.set('p_profile_id', id);
    const response = await fetch(url, {
      method: 'GET', headers: { apikey: SUPABASE_ANON_KEY },
      credentials: 'omit', redirect: 'error', cache: 'no-store', signal
    });
    if (response.ok) return response.json();
    if (response.status === 404 && (await response.json()).code === 'PGRST202') return undefined;
    throw new Error('Public player profile unavailable');
  }

  if (!registered) {
    const card = await get('disco_public_player_card');
    if (card !== undefined) return card;
  }
  return get('disco_public_player');
}

async function loadPublicPlayer() {
  publicPlayerRequest?.abort();
  const panel = document.getElementById('public-player');
  if (!panel) return;
  const id = panel.dataset.profileId;
  if (!/^[0-9a-f]{32}$/.test(id)) return;
  if (!sharesGameSession || SUPABASE_URL !== productionAuthOrigin) {
    panel.textContent = 'Public player profiles are unavailable in this preview.';
    return;
  }
  panel.innerHTML = '<p class="ranking-note" role="status">Loading player profile…</p>';
  if (shellAuth.loading) return;

  const controller = new AbortController();
  publicPlayerRequest = controller;
  const { signal } = controller;
  const registered = Boolean(shellAuth.user && !shellAuth.user.is_anonymous);
  try {
    const data = await fetchPublicPlayer(id, signal);
    if (signal.aborted || !panel.isConnected) return;
    if (data === null) {
      panel.innerHTML = '<h1>Player profile</h1><p class="ranking-note">This player profile is no longer available.</p>';
      return;
    }
    if (data.profile_id !== id || !Array.isArray(data.games) || typeof data.username !== 'string') throw new Error('Invalid public profile');
    renderPublicPlayer(panel, data, registered);
  } catch {
    if (signal.aborted || !panel.isConnected) return;
    panel.innerHTML = '<h1>Player profile</h1><p class="ranking-note" role="status">Could not load this player profile. Check your connection and try again.</p><button class="profile-button" type="button" data-public-player-retry>Try again</button>';
  }
}

document.addEventListener('click', event => {
  if (event.target.closest('[data-public-player-retry]')) loadPublicPlayer();
  if (event.target.closest('[data-public-player-compare]')) {
    document.getElementById('public-player-compare-title')?.focus();
  }
});
