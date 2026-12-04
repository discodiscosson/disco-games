import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../flag-quiz/public-config.js';

const sessionKey = 'disco-preview-google-auth-v1';
const runwayOrigin = 'https://airports.disco.games';

async function readJson(url, headers) {
  const response = await fetch(url, {
    method: 'GET', headers, credentials: 'omit', redirect: 'error',
    cache: 'no-store', signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) throw new Error('Read failed');
  return response.json();
}

async function readProgress() {
  const raw = sessionStorage.getItem(sessionKey);
  if (!raw) return null;
  const session = JSON.parse(raw);
  const isCurrent = () => raw === sessionStorage.getItem(sessionKey) &&
    session?.expires_at > Date.now() / 1000;
  if (!session?.access_token || !session.user?.id || !isCurrent()) throw new Error('Session expired');
  const headers = { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + session.access_token };
  const user = await readJson(new URL('/auth/v1/user', SUPABASE_URL), headers);
  if (user.id !== session.user.id || !isCurrent()) throw new Error('Session changed');
  const data = await readJson(new URL('/rest/v1/rpc/ap_my_progress', SUPABASE_URL), headers);
  if (!isCurrent() || !Array.isArray(data?.completed) ||
      !Number.isInteger(data.longest_streak) || data.longest_streak < 0) throw new Error('Invalid progress');
  return { completed: new Set(data.completed.filter(id => typeof id === 'string')), best: data.longest_streak };
}

export async function startReadPreview() {
  const byId = id => document.getElementById(id);
  const filters = byId('filters');
  const photo = byId('airport-photo');
  const empty = byId('airport-empty');
  const next = byId('airport-next');
  const enlarge = byId('airport-enlarge');
  const sessionLink = byId('airport-session');
  const inputs = new Map();
  let selected = [];
  let index = 0;
  let revision = 0;
  let catalog = [];
  let progress;
  let progressText = 'Reading saved progress…';

  photo.closest('.airport-game').classList.add('airport-read-mode');
  byId('airport-mode').textContent = 'Read-only';
  byId('runways').hidden = true;
  byId('answer-keyboard').hidden = true;
  byId('airport-read-controls').hidden = false;
  byId('timer').hidden = true;
  byId('career-clock').hidden = true;
  addEventListener('pageshow', event => { if (event.persisted) location.reload(); });

  function renderProgress() {
    byId('metrics').textContent = progress
      ? `${progress.completed.size} ${progress.completed.size === 1 ? 'airport' : 'airports'} found · Best streak ${progress.best}`
      : progressText;
    byId('progress-details').textContent = progress
      ? `${progress.completed.size} / ${catalog.length} airports · Best streak ${progress.best}`
      : progressText;
    const earned = [[3, 'Ball'], [5, 'Flame'], [7, 'Star'], [10, 'Crown']]
      .filter(([goal]) => progress?.best >= goal).map(([, name]) => name);
    byId('streak-badge').textContent = earned.length ? 'Badges: ' + earned.join(', ') : '';
    for (const [code, { count }] of inputs) {
      const group = catalog.filter(airport => airport.continent === code);
      count.textContent = progress ? `${group.filter(airport => progress.completed.has(airport.id)).length}/${group.length}`
        : String(group.length);
    }
  }

  async function showAirport() {
    const request = ++revision;
    const airport = selected[index];
    next.disabled = true;
    if (!airport) {
      photo.hidden = enlarge.hidden = true;
      empty.textContent = 'No airports in this selection.';
      empty.hidden = false;
      return;
    }
    const url = new URL('/runways/' + airport.id + '.svg', runwayOrigin);
    const image = new Image();
    image.src = url.href;
    try {
      await image.decode();
      if (request !== revision) return;
      photo.src = image.src;
      enlarge.href = image.src;
      photo.hidden = enlarge.hidden = false;
      empty.hidden = true;
    } catch {
      if (request !== revision) return;
      photo.hidden = enlarge.hidden = true;
      empty.textContent = 'Could not load this runway image.';
      empty.hidden = false;
    }
    next.disabled = selected.length < 2;
  }

  function applyFilters() {
    const enabled = [...inputs].filter(([, { input }]) => input.checked).map(([code]) => code);
    selected = catalog.filter(airport => !enabled.length || enabled.includes(airport.continent));
    index = 0;
    showAirport();
  }

  byId('open-filters').addEventListener('click', () => filters.showModal());
  byId('reset-filters').addEventListener('click', () => {
    for (const { input } of inputs.values()) input.checked = false;
  });
  byId('apply-filters').addEventListener('click', () => { filters.close(); applyFilters(); });
  next.addEventListener('click', () => { index = (index + 1) % selected.length; showAirport(); });

  renderProgress();
  const progressRead = readProgress().then(value => {
    progress = value;
    progressText = 'Sign in to view saved progress.';
  }).catch(() => {
    progressText = 'Saved progress unavailable. Check your Preview session.';
  }).finally(() => {
    sessionLink.hidden = Boolean(progress);
    renderProgress();
  });

  try {
    const data = await readJson(new URL('./airports.json', import.meta.url));
    catalog = data.airports.filter(airport => /^[a-f0-9]{12}$/.test(airport.id) &&
      Object.hasOwn(data.continents, airport.continent));
    for (const [code, name] of Object.entries(data.continents)) {
      const label = document.createElement('label');
      const input = document.createElement('input');
      input.type = 'checkbox';
      const count = document.createElement('small');
      label.append(input, document.createTextNode(name + ' '), count);
      byId('continents').append(label);
      inputs.set(code, { input, count });
    }
    renderProgress();
    applyFilters();
  } catch {
    empty.textContent = 'Airport catalog unavailable.';
    empty.hidden = false;
    byId('open-filters').disabled = true;
  }
  await progressRead;
}
