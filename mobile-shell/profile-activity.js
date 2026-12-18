const profileCalendarDate = new Intl.DateTimeFormat('en', { dateStyle: 'long', timeZone: 'UTC' });

function profileInitials(name) {
  const words = name.match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*/gu) ?? [];
  return words.slice(0, 2).map(word => [...word][0].toLocaleUpperCase('en')).join('') || 'DG';
}

function profileDates() {
  const now = new Date();
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Array.from({ length: 28 }, (_, i) => new Date(today - (27 - i) * 86400000).toISOString().slice(0, 10));
}

function profileActivityMarkup() {
  return `<dl class="profile-summary" aria-label="Player statistics">
    ${[['week', 'This week'], ['points', 'All-time pts'], ['streak', 'Day streak'], ['games', 'Games tried']]
      .map(([key, label]) => `<div class="profile-summary-card"><dt>${label}</dt><dd data-metric="${key}" aria-label="Unavailable">—</dd></div>`).join('')}
  </dl>
  <section class="profile-calendar" aria-labelledby="profile-calendar-title">
    <header><h2 id="profile-calendar-title">Last 4 weeks</h2><strong data-profile-days></strong></header>
    <ol class="profile-calendar-grid" aria-label="28 calendar days in UTC, oldest first"></ol>
    <p class="profile-calendar-detail" data-profile-day-detail role="status"></p>
    <div class="profile-calendar-legend"><span>No play</span><span>Played</span></div>
  </section>`;
}

function paintProfileCalendar(panel, days = null, dates = profileDates(), knownFrom = null) {
  const grid = panel.querySelector('.profile-calendar-grid');
  const detail = panel.querySelector('[data-profile-day-detail]');
  const active = days ? new Set(days) : null;
  const complete = active && knownFrom && knownFrom <= dates[0];
  panel.querySelector('[data-profile-days]').textContent = complete ? `${active.size} of 28 days played`
    : active?.size ? `${active.size} days confirmed` : 'Activity unavailable';
  const fallback = complete ? 'Dates use UTC.' : 'Complete point history is unavailable.';
  detail.textContent = fallback;
  grid.replaceChildren(...dates.map(day => {
    const item = document.createElement('li');
    const button = document.createElement('button');
    const state = active?.has(day) ? 'played' : active && knownFrom && day >= knownFrom ? 'idle' : 'unknown';
    const label = profileCalendarDate.format(new Date(day + 'T00:00:00Z')) + ' · ' +
      ({ played: 'Played', idle: 'No play', unknown: 'Activity unavailable' })[state];
    button.type = 'button';
    button.dataset.state = state;
    button.setAttribute('aria-label', label);
    button.title = label;
    const show = () => { detail.textContent = label; };
    button.addEventListener('focus', show);
    button.addEventListener('pointerenter', show);
    button.addEventListener('click', show);
    item.append(button);
    return item;
  }));
}

async function loadProfileActivity() {
  const panel = document.querySelector('.profile-redesign');
  if (!panel) return;
  paintProfileCalendar(panel);
  const { user, privateClient } = shellAuth;
  if (!user || !privateClient || shellAuth.loading) return;
  function set(key, number, prefix = '', minimum = 0) {
    if (!panel.isConnected || shellAuth.user?.id !== user.id ||
        !Number.isSafeInteger(number) || number < minimum) return;
    const cell = panel.querySelector(`[data-metric="${key}"]`);
    cell.textContent = prefix + number.toLocaleString('en');
    cell.removeAttribute('aria-label');
  }
  if (!user.is_anonymous) void (async () => {
    try {
      const { data, error } = await privateClient.rpc('disco_overall_leaderboard', { p_limit: 1 });
      if (!error && data?.me?.user_id === user.id) set('points', data.me.score);
    } catch { /* Leave unavailable values explicit. */ }
  })();
  try {
    const { data, error } = await privateClient.rpc('disco_profile_activity');
    if (error || !panel.isConnected || shellAuth.user?.id !== user.id) return;
    if (!user.is_anonymous) set('week', data.week_rank, '#', 1);
    set('games', data.games_tried);
    if (data.games_tried == null && Number.isSafeInteger(data.confirmed_games_tried) && data.confirmed_games_tried > 0) {
      set('games', data.confirmed_games_tried, '≥');
      panel.querySelector('[data-metric="games"]').setAttribute('aria-label',
        'At least ' + data.confirmed_games_tried + ' games tried; earlier attempts may be missing');
    }

    set('streak', data.day_streak);
    if (data.active_dates === null) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data.today)) return;
    const today = new Date(data.today + 'T00:00:00Z').getTime();
    if (!Number.isFinite(today)) return;
    const dates = Array.from({ length: 28 }, (_, i) =>
      new Date(today - (27 - i) * 86400000).toISOString().slice(0, 10));
    if (!Array.isArray(data.active_dates) || !data.active_dates.every(day => dates.includes(day))) return;
    const knownFrom = typeof data.known_from === 'string' && dates.includes(data.known_from)
      ? data.known_from : null;
    paintProfileCalendar(panel, data.active_dates, dates, knownFrom);
  } catch { /* Unavailable stays distinct from a verified zero. */ }
}
