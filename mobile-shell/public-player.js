// Public player cards use only opaque profile IDs. The server derives the comparison viewer from the session.
let publicPlayerRequest;

const publicPlayerCount = value => Number.isSafeInteger(value) && value >= 0 ? value : null;

function publicPlayerGames(rows, mumlaRank = null) {
  const reported = new Map(displayRows(rows).filter(row => row && typeof row.game_id === 'string').map(row => [row.game_id, row]));
  const entries = reported.has('daily-disco') ? [...games,dailyDiscoBoard] : games;
  return entries.map(game => ({
    ...game,
    points: publicPlayerCount(reported.get(game.id)?.completed),
    best: publicPlayerCount(reported.get(game.id)?.best_streak),
    rank: publicPlayerCount(game.id === 'mumla' ? mumlaRank : reported.get(game.id)?.rank) || null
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

function publicPlayerMix(categories) {
  const total = categories.reduce((sum, category) => sum + category.points, 0);
  return total > 0 ? categories.map(category => {
    const share = category.points / total * 100;
    return { ...category, share, percent: share < 1 ? '<1%' : Math.round(share) + '%' };
  }) : [];
}

function categoryMixMarkup(scores, titleId) {
  const mix = publicPlayerMix(publicPlayerCategories(scores));
  const completeMix = scores.every(game => game.points !== null);
  return mix.length ? `<section class="public-player-categories" aria-labelledby="${titleId}">
      <h2 id="${titleId}">Category mix</h2>
      <p class="public-player-mix-help">Share of ${completeMix ? 'total' : 'known'} points by category.</p>
      <div class="public-player-mix-bar" aria-hidden="true">${mix.map(category =>
        `<span class="${category.id}" data-mix-share="${category.share}"></span>`).join('')}</div>
      <ul class="public-player-mix-legend">${mix.map(category => `<li class="${category.id}">
        <span class="public-player-mix-swatch" aria-hidden="true"></span><strong>${escapeRankingText(category.name)} ${escapeRankingText(category.percent)}</strong>
      </li>`).join('')}</ul>
    </section>` : '';
}
function sizeCategoryMix(panel) {
  panel.querySelectorAll('[data-mix-share]').forEach(segment => {
    segment.style.flexGrow = segment.dataset.mixShare;
  });
}
function publicPlayerPage(profileId) {
  return `<a class="public-player-back back" href="#rankings"><span aria-hidden="true">‹</span> Leaderboards</a>
    <div id="public-player" class="public-player" data-profile-id="${profileId}">
      <p class="ranking-note" role="status">Loading player profile…</p>
    </div>`;
}

// Only accept the public, day-level aggregate returned for the requested profile.
function paintPublicPlayerActivity(panel, activity) {
  const section = panel.querySelector('.profile-calendar');
  const unavailable = () => {
    paintProfileCalendar(section);
    section.querySelector('.public-player-calendar-note').hidden = false;
  };
  if (!activity || typeof activity.today !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(activity.today)) return unavailable();
  const today = Date.parse(activity.today + 'T00:00:00Z');
  if (!Number.isFinite(today) || new Date(today).toISOString().slice(0, 10) !== activity.today) return unavailable();
  const dates = Array.from({ length: 28 }, (_, i) =>
    new Date(today - (27 - i) * 86400000).toISOString().slice(0, 10));
  if (!Array.isArray(activity.active_dates) || !activity.active_dates.every(day => dates.includes(day))) return unavailable();
  const coverage = typeof activity.known_from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(activity.known_from)
    ? Date.parse(activity.known_from + 'T00:00:00Z') : NaN;
  const knownFrom = Number.isFinite(coverage) && coverage <= today &&
    new Date(coverage).toISOString().slice(0, 10) === activity.known_from ? activity.known_from : null;
  paintProfileCalendar(section, activity.active_dates, dates, knownFrom, activity.daily_points, panel.dataset.profileId || '');
  section.querySelector('.public-player-calendar-note').hidden = true;
}

function renderPublicPlayer(panel, data) {
  const rawName = data.username.trim() || 'Player';
  const code = typeof data.country_code === 'string' ? data.country_code.toUpperCase() : '';
  const country = profileCountries.includes(code) ? escapeRankingText(profileCountryNames.of(code)) : '';
  const scores = publicPlayerGames(data.games, data.mumla_rank);
  const scored = scores.filter(game => game.points > 0).sort((a, b) => b.points - a.points);
  const overall = publicPlayerCount(data.overall_rank) || null;
  const since = data.best_day_complete_from;
  const sinceDate = typeof since === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(since)
    ? new Date(since + 'T00:00:00Z') : null;
  const hasCoverage = sinceDate && Number.isFinite(sinceDate.getTime()) && sinceDate.toISOString().slice(0, 10) === since;
  const bestDay = hasCoverage ? publicPlayerCount(data.best_day_points) : null;
  const bestDayHelp = hasCoverage
    ? 'Highest UTC day total since ' + new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' }).format(sinceDate) + ', including today.'
    : 'Best day is unavailable until complete point history is verified.';
  const scoredCount = rankingScores.format(scored.filter(g=>g.id!=='daily-disco').length);
  const gamesScored = scores.every(g => g.points !== null) ? scoredCount : scored.length ? '≥' + scoredCount : null;
  const metric = (label, value, description) => `<div><dt>${label}</dt><dd${description ? ' aria-describedby="' + description + '"' : ''}>${value ?? '<span aria-label="Unavailable">—</span>'}</dd></div>`;

  panel.innerHTML = `<section class="public-player-card" aria-label="Public player profile">
      <span class="public-player-avatar" aria-hidden="true"></span>
      <h1></h1>
      ${country ? `<span class="public-player-country">${country}</span>` : ''}
      <dl class="public-player-summary">
        ${metric('Overall', overall ? '#' + rankingScores.format(overall) : null)}
        ${metric('Games scored', gamesScored)}
        ${metric('Best day', bestDay === null ? null : rankingScores.format(bestDay) + ' pts', 'public-player-best-day-help')}
      </dl>
      <p class="public-player-stat-help" id="public-player-best-day-help" hidden>${bestDayHelp}</p>
    </section>
    ${profileCalendarMarkup('public-player-calendar-title', '<p class="ranking-note public-player-calendar-note" hidden>Activity history is unavailable.</p>')}
    ${categoryMixMarkup(scores, "public-player-category-title")}
    <section class="public-player-games" aria-labelledby="public-player-game-title">
      <h2 id="public-player-game-title">Game by game</h2>
      ${scored.length ? `<ul id="public-player-game-list">${scored.map((game, index) => {
        const medal = game.rank && game.rank <= 3 ? ` data-rank="${game.rank}"` : '';
        const showBest = game.best > 0 && !game.id.endsWith('-play-offs');
        return `<li class="${game.category}"${index >= 10 ? ' hidden data-extra-game' : ''}>
          <span class="public-player-game-dot" aria-hidden="true"></span>
          <strong>${escapeRankingText(game.name)}</strong>
          <span class="public-player-best">${showBest ? 'Best run ' + rankingScores.format(game.best) : ''}</span>
          <span class="public-player-points" aria-label="${game.points} points">${rankingScores.format(game.points)}</span>
          <span class="public-player-rank"${medal} aria-label="${game.rank ? 'Global rank ' + game.rank : 'Global rank unavailable'}">${game.rank ? '#' + rankingScores.format(game.rank) : '—'}</span>
        </li>`;
      }).join('')}</ul>${scored.length > 10 ? `<button type="button" class="profile-button public-player-show-games" data-public-player-expand aria-controls="public-player-game-list" aria-expanded="false" data-game-count="${scored.length}">Show all ${scored.length} games</button>` : ''}` : '<p class="ranking-note">No scored games to display.</p>'}
    </section>`;
  // Keep member-supplied strings out of the HTML parser.
  panel.querySelector('.public-player-card h1').textContent = rawName;
  panel.querySelector('.public-player-avatar').textContent = profileInitials(rawName);
  sizeCategoryMix(panel);
  paintPublicPlayerActivity(panel, data.activity);
  document.title = 'Disco Games · ' + rawName;
}

async function fetchPublicPlayer(id, signal) {
  const registered = shellAuth.user && !shellAuth.user.is_anonymous && shellAuth.privateClient;
  if (registered) {
    const { data, error } = await registered.rpc('disco_mumla_player_card', { p_profile_id: id }).abortSignal(signal);
    if (error) throw new Error('Public player card unavailable');
    return data;
  }
  const url = new URL('/rest/v1/rpc/disco_mumla_player_card', productionAuthOrigin);
  url.searchParams.set('p_profile_id', id);
  const response = await fetch(url, {
    method: 'GET', headers: { apikey: SUPABASE_ANON_KEY }, credentials: 'omit',
    redirect: 'error', cache: 'no-store', signal
  });
  if (!response.ok) throw new Error('Public player profile unavailable');
  return response.json();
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
  try {
    const data = await fetchPublicPlayer(id, signal);
    if (signal.aborted || !panel.isConnected) return;
    if (data === null) {
      panel.innerHTML = '<h1>Player profile</h1><p class="ranking-note">This player profile is no longer available.</p>';
      return;
    }
    if (data.profile_id !== id || !Array.isArray(data.games) || typeof data.username !== 'string') throw new Error('Invalid public profile');
    renderPublicPlayer(panel, data);
    const card = panel.querySelector('.public-player-card');
    const styles = await readPublicProfileStyles([id], signal);
    if (!signal.aborted && card?.isConnected && Object.hasOwn(styles, id)) {
      setProfileStyle(card.querySelector('.public-player-avatar'), card, styles[id], profileInitials(data.username));
    }
  } catch {
    if (signal.aborted || !panel.isConnected) return;
    panel.innerHTML = '<h1>Player profile</h1><p class="ranking-note" role="status">Could not load this player profile. Check your connection and try again.</p><button class="profile-button" type="button" data-public-player-retry>Try again</button>';
  }
}

document.addEventListener('click', event => {
  if (event.target.closest('[data-public-player-retry]')) loadPublicPlayer();
  const toggle = event.target.closest('[data-public-player-expand]');
  if (toggle) {
    const section = toggle.closest('.public-player-games');
    const expanded = toggle.getAttribute('aria-expanded') === 'true';
    section.querySelectorAll('[data-extra-game]').forEach(row => { row.hidden = expanded; });
    toggle.setAttribute('aria-expanded', String(!expanded));
    toggle.textContent = expanded ? 'Show all ' + toggle.dataset.gameCount + ' games' : 'Show top 10';
    if (expanded) toggle.scrollIntoView({ block: 'nearest' });
  }
});
