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
    ${[['week', 'This week'], ['points', 'All-time pts'], ['streak', 'Day streak'], ['games', 'Games played']]
      .map(([key, label]) => `<div class="profile-summary-card"><dt>${label}</dt><dd data-metric="${key}" aria-label="Unavailable">—</dd></div>`).join('')}
  </dl>
  ${profileCalendarMarkup()}
  <div data-own-category-mix hidden></div>`;
}

function profileCalendarMarkup(titleId = 'profile-calendar-title', note = '') {
  return `<section class="profile-calendar" aria-labelledby="${titleId}">
    <header><h2 id="${titleId}">Last 4 weeks</h2></header>${note}
    <ol class="profile-calendar-grid" aria-label="28 calendar days in UTC, oldest first"></ol>
    <div class="profile-calendar-legend"><span>No play</span><span>Played</span><span title="More than 10 points earned in one UTC day">Perfect day</span></div>
  </section>`;
}

function calendarPoints(text) {
  // Scale long values inside the existing cell rather than letting them widen the grid.
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const label = document.createElementNS(svg.namespaceURI, 'text');
  const width = Math.max(26, text.length * 11 + 4);
  svg.setAttribute('class', 'profile-calendar-points');
  svg.setAttribute('viewBox', `0 0 ${width} 22`);
  svg.setAttribute('aria-hidden', 'true');
  label.setAttribute('x', String(width / 2));
  label.setAttribute('y', '16');
  label.setAttribute('text-anchor', 'middle');
  label.textContent = text;
  svg.append(label);
  return svg;
}

function profileCalendarState(active, covered, points) {
  if (Number.isSafeInteger(points) && points > 10) return 'perfect';
  return active === true ? 'played' : active === false && covered ? 'idle' : 'unknown';
}

function paintProfileCalendar(panel, days = null, dates = profileDates(), knownFrom = null, pointsByDay = null, profileId = null) {
  const grid = panel.querySelector('.profile-calendar-grid');
  if (profileDayPopup?.anchor.closest('.profile-calendar') === grid.closest('.profile-calendar')) closeProfileDayPopup();
  const cache = new Map();
  const totals = new Map(dates.flatMap(day => {
    const points = pointsByDay?.[day];
    return Number.isSafeInteger(points) && points > 0 ? [[day, points]] : [];
  }));
  const active = days ? new Set([...days, ...totals.keys()]) : null;
  grid.replaceChildren(...dates.map(day => {
    const item = document.createElement('li');
    const cell = document.createElement(active?.has(day) ? 'button' : 'span');
    const covered = Boolean(knownFrom && day >= knownFrom);
    const points = totals.get(day);
    const state = profileCalendarState(active?.has(day), covered, points);
    let status = state === 'idle' ? 'No play · No points earned' : 'Activity unavailable';
    if (state === 'played' || state === 'perfect') {
      const kind = state === 'perfect' ? 'Perfect day' : 'Played';
      if (points === undefined) status = 'Played · Point total unavailable';
      else {
        const amount = points.toLocaleString('en');
        const unit = points === 1 ? 'point' : 'points';
        status = covered ? `${kind} · ${amount} ${unit}` : `${kind} · At least ${amount} ${unit} (incomplete history)`;
        cell.append(calendarPoints((covered ? '' : '≥') + amount));
      }
    }
    const label = profileCalendarDate.format(new Date(day + 'T00:00:00Z')) + ' · ' + status;
    cell.className = 'profile-calendar-cell';
    cell.dataset.state = state;
    if (cell.tagName === 'BUTTON') {
      cell.type = 'button';
      cell.setAttribute('aria-expanded', 'false');
      const details = { day, points, covered, profileId, cache };
      cell.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse') openProfileDayPopup(cell, details); });
      cell.addEventListener('pointerleave', event => { if (event.pointerType === 'mouse') scheduleProfileDayClose(cell); });
      cell.addEventListener('focus', () => { if (cell.matches(':focus-visible')) openProfileDayPopup(cell, details); });
      cell.addEventListener('blur', () => scheduleProfileDayClose(cell));
      cell.addEventListener('click', () => {
        if (profileDayPopup?.anchor === cell && profileDayPopup.pinned) closeProfileDayPopup();
        else openProfileDayPopup(cell, details, true);
      });
    } else cell.setAttribute('role', 'img');
    cell.setAttribute('aria-label', label);
    item.append(cell);
    return item;
  }));
}

// A known run of consecutive active UTC dates remains useful even if older history is incomplete.
function profileConfirmedStreak(data, dates) {
  const reported = progressCount(data.day_streak);
  if (reported !== null) return { count: reported, exact: true };
  const active = new Set(data.active_dates);
  for (const date of dates) if (Number.isSafeInteger(data.daily_points?.[date]) && data.daily_points[date] > 0) active.add(date);
  let i = dates.length - 1;
  if (!active.has(dates[i])) {
    // Yesterday anchors a live streak only if today is known and has not been played yet.
    if (!data.known_from || dates[i] < data.known_from) return null;
    i--;
  }
  let count = 0;
  while (i >= 0 && active.has(dates[i])) { count++; i--; }
  return count ? { count, exact: i >= 0 && Boolean(data.known_from && dates[i] >= data.known_from) } : null;
}

function profileGamesPlayed(data, snapshot, catalogue = games) {
  const ids = new Set(catalogue.map(game => game.id));
  const duplicateMumla = mumlaAttemptDuplicates(snapshot?.games || []);
  if (duplicateMumla === null) return null;
  const rows = new Map(displayRows(snapshot?.games || [], 'game')
    .filter(row => row && ids.has(row.game)).map(row => [row.game, row]));
  const played = [...rows.values()].filter(row => row.tried === true || progressCount(row.score) > 0 || row.active_run === true).length;
  const known = [...rows.values()].filter(row => row.tried === true || progressCount(row.score) > 0 || row.active_run === true ||
    (row.history_complete === true && row.tried === false && row.score === 0)).length;
  const duplicates = extraTeamGames(snapshot?.games || []) + duplicateMumla;
  const adjusted = n => progressCount(n) === null ? null : progressCount(n - duplicates);
  const exact = adjusted(data?.games_tried);
  const confirmed = adjusted(data?.confirmed_games_tried);
  const counts = [exact, confirmed, rows.size ? played : null].filter(n => n !== null && n <= ids.size);
  if (!counts.length) return null;
  const count = Math.max(...counts);
  return { count, exact: count === ids.size || exact === count || (known === ids.size && played === count) };
}

async function loadProfileActivity() {
  const panel = document.querySelector('.profile-redesign');
  if (!panel?.querySelector('.profile-calendar') || !panel.querySelector('.profile-summary')) return;
  panel.querySelector('.disco-stats')?.remove();
  paintProfileCalendar(panel);
  const { user, privateClient } = shellAuth;
  if (!user || user.is_anonymous || !privateClient || shellAuth.loading) return;
  const current = () => panel.isConnected && shellAuth.user?.id === user.id;
  const mixHost = panel.querySelector('[data-own-category-mix]');
  if (mixHost) { mixHost.hidden = true; mixHost.replaceChildren(); }
  function set(key, number, prefix = '', minimum = 0, explanation = '') {
    if (!current() || !Number.isSafeInteger(number) || number < minimum) return;
    const cell = panel.querySelector(`[data-metric="${key}"]`);
    const value = prefix + number.toLocaleString('en');
    cell.textContent = value;
    // Use card-relative sizing, not viewport width; keep the complete value on one line.
    cell.style.setProperty('--metric-size', Math.min(37, 100 / (value.length * .85)) + 'cqi');
    cell.removeAttribute('aria-label');
    cell.removeAttribute('title');
    if (explanation) {
      cell.setAttribute('aria-label', explanation);
      cell.title = explanation;
    }
  }
  let activity = null;
  let snapshot = null;
  function updatePlayed() {
    const result = profileGamesPlayed(activity, snapshot);
    if (!result) return;
    const explanation = result.exact ? '' : result.count + ' confirmed games played; earlier attempts may be missing';
    set('games', result.count, '', 0, explanation);
  }
  // Existing account-bound read-only snapshot supplies evidence for each catalogue game,
  // including new releases that may not be reflected in an older aggregate.
  void (async () => {
    try {
      const { data, error } = await privateClient.rpc('disco_mumla_snapshot', {}, { get: true });
      if (!error && current()) {
        snapshot = data;
        if (mixHost && data.daily_disco) mixHost.insertAdjacentHTML('afterend',discoStats(data.daily_disco));
        updatePlayed();
        if (mixHost && Array.isArray(data?.games)) {
          const scores = publicPlayerGames(data.games.map(row => ({
            game_id: row.game, completed: row.score
          })));
          mixHost.innerHTML = categoryMixMarkup(scores, 'own-profile-category-title');
          sizeCategoryMix(mixHost);
          mixHost.hidden = !mixHost.firstElementChild;
        }
      }
    } catch { /* The activity aggregate still supplies confirmed counts. */ }
  })();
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
    activity = data;
    updatePlayed();

    set('streak', data.day_streak);
    if (data.active_dates === null) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data.today)) return;
    const today = new Date(data.today + 'T00:00:00Z').getTime();
    if (!Number.isFinite(today)) return;
    const dates = Array.from({ length: 28 }, (_, i) =>
      new Date(today - (27 - i) * 86400000).toISOString().slice(0, 10));
    if (!Array.isArray(data.active_dates) || !data.active_dates.every(day => dates.includes(day))) return;
    const coverageTime = typeof data.known_from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(data.known_from)
      ? new Date(data.known_from + 'T00:00:00Z').getTime() : NaN;
    const knownFrom = Number.isFinite(coverageTime) && coverageTime <= today &&
      new Date(coverageTime).toISOString().slice(0, 10) === data.known_from ? data.known_from : null;
    const streak = profileConfirmedStreak({ ...data, known_from: knownFrom }, dates);
    if (streak) set('streak', streak.count, '', 0, streak.exact ? '' :
      streak.count + ' consecutive confirmed days; earlier history may be missing');
    paintProfileCalendar(panel, data.active_dates, dates, knownFrom, data.daily_points);
  } catch { /* Unavailable stays distinct from a verified zero. */ }
}


// Read-only breakdown for a single visible day; never derive game points from all-time scores.
let profileDayPopup = null;
function profileDayRows(payload, day, catalogue = games) {
  if (!payload || payload.day !== day || !Array.isArray(payload.games)) return null;
  const grouped = new Map();
  let total = 0;
  for (const row of payload.games) {
    if (!row || typeof row.game_id !== 'string' || !/^[a-z0-9-]{1,80}$/.test(row.game_id) ||
        !Number.isSafeInteger(row.points) || row.points <= 0) return null;
    const id = row.game_id === 'mumla-eng' ? 'mumla' : row.game_id;
    grouped.set(id, (grouped.get(id) || 0) + row.points);
    total += row.points;
    if (!Number.isSafeInteger(total)) return null;
  }
  const names = new Map(catalogue.map(game => [game.id, game.name]));
  const rows = [...grouped].map(([id, points]) => ({
    name: names.get(id) || id.split('-').map(part => part.charAt(0).toUpperCase() + part.slice(1)).join(' '), points
  })).sort((a, b) => b.points - a.points || a.name.localeCompare(b.name, 'en'));
  return { rows, total };
}

async function fetchProfileDay(details) {
  const { day, profileId } = details;
  if (profileId !== null) {
    if (!sharesGameSession || SUPABASE_URL !== productionAuthOrigin || !/^[0-9a-f]{32}$/.test(profileId)) return null;
    const url = new URL('/rest/v1/rpc/disco_profile_day_games', productionAuthOrigin);
    url.searchParams.set('p_day', day);
    url.searchParams.set('p_profile_id', profileId);
    const response = await fetch(url, { method: 'GET', headers: { apikey: SUPABASE_ANON_KEY },
      credentials: 'omit', redirect: 'error', cache: 'no-store' });
    if (!response.ok) return null;
    return profileDayRows(await response.json(), day);
  }
  const { user, privateClient } = shellAuth;
  if (!user || user.is_anonymous || !privateClient) return null;
  const { data, error } = await privateClient.rpc('disco_profile_day_games', { p_day: day }, { get: true });
  if (error || shellAuth.user?.id !== user.id) return null;
  return profileDayRows(data, day);
}

function closeProfileDayPopup() {
  const current = profileDayPopup;
  if (!current) return;
  profileDayPopup = null;
  clearTimeout(current.closeTimer);
  clearTimeout(current.loadTimer);
  current.anchor.setAttribute('aria-expanded', 'false');
  current.anchor.removeAttribute('aria-controls');
  current.popup.remove();
}

function scheduleProfileDayClose(anchor) {
  const current = profileDayPopup;
  if (current?.anchor !== anchor || current.pinned) return;
  clearTimeout(current.closeTimer);
  current.closeTimer = setTimeout(() => {
    if (profileDayPopup === current && !current.pinned &&
        !current.anchor.matches(':hover, :focus-visible') && !current.popup.matches(':hover')) closeProfileDayPopup();
  }, 180);
}

function placeProfileDayPopup(current) {
  if (!current.anchor.isConnected) { if (profileDayPopup === current) closeProfileDayPopup(); return; }
  const { popup, anchor } = current;
  const rect = anchor.getBoundingClientRect();
  const width = popup.offsetWidth;
  const height = popup.offsetHeight;
  const vw = document.documentElement.clientWidth;
  const vh = document.documentElement.clientHeight;
  const left = Math.max(8, Math.min(rect.left + (rect.width - width) / 2, vw - width - 8));
  const top = rect.top >= height + 12 ? rect.top - height - 6 :
    Math.max(8, Math.min(rect.bottom + 6, vh - height - 8));
  popup.style.left = left + 'px';
  popup.style.top = top + 'px';
}

function renderProfileDay(current, result) {
  if (profileDayPopup !== current || !current.anchor.isConnected) return;
  const { body, details } = current;
  const { points, covered } = details;
  body.replaceChildren();
  const note = message => {
    const p = document.createElement('p'); p.className = 'profile-day-note'; p.textContent = message; body.append(p);
  };
  if (!result || (points !== undefined && result.total > points)) {
    note('Point breakdown unavailable.');
  } else {
    if (result.rows.length) {
      const list = document.createElement('dl');
      list.className = 'profile-day-games';
      for (const row of result.rows) {
        const name = document.createElement('dt'); name.textContent = row.name;
        const value = document.createElement('dd'); value.textContent = '+' + row.points.toLocaleString('en');
        list.append(name, value);
      }
      body.append(list);
    } else note('No itemized points available.');
    if (points !== undefined && result.total < points) note('Some recorded points cannot be attributed to a game.');
    if (!covered || points === undefined) note('History is incomplete; only known points are shown.');
  }
  const total = points ?? result?.total;
  if (Number.isSafeInteger(total)) {
    const footer = document.createElement('p');
    footer.className = 'profile-day-total';
    footer.textContent = (covered && points !== undefined ? 'Total: ' : 'Known points: ') +
      (covered && points !== undefined ? '' : '≥') + total.toLocaleString('en') + ' pts';
    body.append(footer);
  }
  placeProfileDayPopup(current);
}

function openProfileDayPopup(anchor, details, pinned = false) {
  if (profileDayPopup?.anchor === anchor) {
    clearTimeout(profileDayPopup.closeTimer);
    if (pinned) profileDayPopup.pinned = true;
    return;
  }
  closeProfileDayPopup();
  const popup = document.createElement('div');
  popup.className = 'profile-day-popup';
  popup.id = 'profile-day-popup';
  popup.setAttribute('role', 'region');
  const date = profileCalendarDate.format(new Date(details.day + 'T00:00:00Z'));
  popup.setAttribute('aria-label', 'Points on ' + date);
  const title = document.createElement('strong'); title.textContent = date;
  const body = document.createElement('div'); body.setAttribute('aria-live', 'polite'); body.textContent = 'Loading points…';
  popup.append(title, body);
  anchor.closest('.profile-calendar').append(popup);
  anchor.setAttribute('aria-expanded', 'true');
  anchor.setAttribute('aria-controls', popup.id);
  const current = { anchor, popup, body, details, pinned };
  profileDayPopup = current;
  popup.addEventListener('pointerenter', () => clearTimeout(current.closeTimer));
  popup.addEventListener('pointerleave', event => { if (event.pointerType === 'mouse') scheduleProfileDayClose(anchor); });
  placeProfileDayPopup(current);
  current.loadTimer = setTimeout(async () => {
    if (profileDayPopup !== current || !anchor.isConnected) return;
    let pending = details.cache.get(details.day);
    if (!pending) {
      pending = fetchProfileDay(details).catch(() => null);
      details.cache.set(details.day, pending);
    }
    const result = await pending;
    if (!result) details.cache.delete(details.day);
    renderProfileDay(current, result);
  }, 120);
}

document.addEventListener('pointerdown', event => {
  const current = profileDayPopup;
  if (current && !current.anchor.contains(event.target) && !current.popup.contains(event.target)) closeProfileDayPopup();
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && profileDayPopup) closeProfileDayPopup();
});
window.addEventListener('resize', () => { if (profileDayPopup) placeProfileDayPopup(profileDayPopup); });
document.addEventListener('scroll', event => {
  const current = profileDayPopup;
  if (current && !current.popup.contains(event.target)) closeProfileDayPopup();
}, true);
window.addEventListener('hashchange', closeProfileDayPopup);
