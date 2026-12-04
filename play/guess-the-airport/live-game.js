import { createDiscoKeyboard } from '../shared/keyboard.js?layout=airport-release-v5';
import { createRoundTimer } from '../shared/timer.js';
import { createRoundPool } from '../shared/rounds.js';
import { normaliseAnswer } from '../shared/suggestions.js';
import { guestChallenge } from '../flag-quiz/turnstile.js';
import { createAirportApi } from './live-api.js?layout=airport-release-v5';

const normalize = text => normaliseAnswer(text).replace(/þ/g, 'th').replace(/ð/g, 'd').replace(/æ/g, 'ae');
const words = text => text.split(/[\s\-()]+/).filter(Boolean);
const badges = [[3, 'Ball'], [5, 'Flame'], [7, 'Star'], [10, 'Crown']];

export async function startLiveGame() {
  const api = createAirportApi();
  const byId = id => document.getElementById(id);
  const filters = byId('filters');
  const filterButton = byId('open-filters');
  const photo = byId('airport-photo');
  const empty = byId('airport-empty');
  const controls = byId('airport-play-controls');
  const guest = byId('airport-guest');
  const retry = byId('airport-retry');
  const challenge = byId('guest-check');
  const inputs = new Map();
  let catalog;
  let names;
  let account;
  let completed = new Set();
  let best = 0;
  let streak = 0;
  let selected = [];
  let pool;
  let current;
  let state = 'idle';
  let advance;
  let nextImage;
  let pendingDelay;
  const rankRegion = byId('airport-rank-region');
  let rankRequest = 0;
  const keyboardRoot = byId('answer-keyboard');
  const timer = createRoundTimer(byId('timer'), byId('seconds'), expire);
  const keyboard = createDiscoKeyboard(keyboardRoot, {
    placeholder: 'Airport, city or code…',
    suggestionMount: byId('airport-suggestions'),
    suggestionLimit: 50,
    hideEmptySuggestions: true,
    submitOnSuggestion: true,
    suggest(text) {
      const query = normalize(text);
      const tokens = words(query);
      if (!tokens.length) return [];
      return names.filter(name => name.query.startsWith(query) ||
        tokens.every(token => name.words.some(word => word.startsWith(token))))
        .map(name => name.label);
    },
    onSubmit: submit,
    onSkip() {
      if (state !== 'active') return;
      if (timer.expired()) { expire(); return; }
      streak = 0;
      pool.retry(current);
      startNext();
    }
  });
  const field = keyboardRoot.querySelector('.disco-answer');
  const result = document.createElement('span');
  result.className = 'disco-answer-result';
  result.setAttribute('role', 'status');
  field.append(result);
  byId('runways').hidden = true;

  function lock(nextState) {
    state = nextState;
    timer.stop();
    keyboard.setEnabled(false);
    clearTimeout(advance);
    filterButton.disabled = !['active', 'result', 'finished'].includes(state);
  }

  function renderProgress() {
    byId('metrics').textContent = `Streak ${streak} · ${completed.size} airports found`;
    byId('progress-details').textContent = `${completed.size} / ${catalog.airports.length} airports · Best streak ${best}`;
    const earned = badges.filter(([goal]) => best >= goal).map(([, label]) => label);
    const next = badges.find(([goal]) => best < goal);
    byId('streak-badge').textContent = [
      earned.length ? 'Badges: ' + earned.join(', ') : '',
      next ? `${next[0]} in a row unlocks the ${next[1]} badge` : ''
    ].filter(Boolean).join(' · ');
    for (const [code, { count }] of inputs) {
      const group = catalog.airports.filter(airport => airport.continent === code);
      count.textContent = `${group.filter(airport => completed.has(airport.id)).length}/${group.length}`;
    }
  }

  function showGate(message, { canGuest = false, canRetry = false } = {}) {
    lock('idle');
    timer.reset();
    photo.hidden = true;
    empty.textContent = message;
    empty.hidden = false;
    guest.hidden = !canGuest;
    retry.hidden = !canRetry;
    controls.hidden = false;
    keyboardRoot.hidden = true;
  }

  function imageFor(airport) {
    const image = new Image();
    image.src = new URL('./runways/' + airport.id + '.svg', import.meta.url).href;
    return { id: airport.id, image, ready: image.decode().then(() => true, () => false) };
  }

  async function startNext() {
    lock('transition');
    pendingDelay = undefined;
    current = pool.next();
    if (!current) {
      lock('finished');
      timer.reset();
      photo.hidden = true;
      empty.textContent = 'No airports left in this selection.';
      empty.hidden = false;
      keyboard.reset();
      field.removeAttribute('data-result');
      result.textContent = '';
      renderProgress();
      return;
    }
    const art = nextImage?.id === current.id ? nextImage : imageFor(current);
    try {
      if (!(await art.ready)) throw new Error('Image unavailable');
      if (api.needsRefresh()) await api.account();
      await api.start(current.id);
      if (document.visibilityState === 'hidden') {
        lock('paused');
        pool.retry(current);
        return;
      }
      photo.src = art.image.src;
      photo.hidden = false;
      empty.hidden = true;
      keyboard.reset();
      field.removeAttribute('data-result');
      result.textContent = '';
      renderProgress();
      state = 'active';
      filterButton.disabled = false;
      keyboard.setEnabled(true);
      timer.start(20);
      nextImage = pool.peek() ? imageFor(pool.peek()) : null;
    } catch {
      showGate('Could not start the round. Try again.', { canRetry: true });
    }
  }

  function queueNext() {
    if (state !== 'result' || filters.open || document.visibilityState === 'hidden') return;
    clearTimeout(advance);
    advance = setTimeout(startNext, pendingDelay);
  }

  function feedback(kind, label, delay = 500) {
    lock('result');
    if (kind === 'timeout') timer.reset();
    field.dataset.result = kind;
    result.textContent = label;
    renderProgress();
    pendingDelay = delay;
    queueNext();
  }

  function expire() {
    if (state !== 'active') return;
    streak = 0;
    pool.retry(current);
    feedback('timeout', 'Time’s up');
  }

  async function submit(guess) {
    if (state !== 'active') return;
    if (timer.expired()) { expire(); return; }
    lock('checking');
    try {
      const response = await api.guess(current.id, guess);
      switch (response?.status) {
        case 'correct':
          completed.add(current.id);
          streak = response.streak ?? streak + 1;
          best = Math.max(best, response.longest_streak ?? streak);
          feedback('correct', 'Correct');
          break;
        case 'already_completed':
          completed.add(current.id);
          renderProgress();
          if (document.visibilityState === 'hidden') feedback('correct', 'Already found', 0);
          else startNext();
          break;
        case 'timeout':
        case 'wrong':
        case 'rate_limited':
          streak = 0;
          pool.retry(current);
          if (response.status === 'timeout') feedback('timeout', 'Time’s up');
          else if (response.status === 'wrong') feedback('wrong', 'Incorrect');
          else feedback('wrong', 'Wait a moment', 3000);
          break;
        default:
          throw new Error('Unknown verdict');
      }
    } catch {
      showGate('Could not verify the guess. Retry to reload saved progress.', { canRetry: true });
    }
  }

  function rebuild() {
    selected = [...inputs].filter(([, { input }]) => input.checked).map(([code]) => code);
    nextImage = null;
    streak = 0;
    pool = createRoundPool(catalog.airports.filter(airport => !completed.has(airport.id) &&
      (!selected.length || selected.includes(airport.continent))));
    startNext();
  }

  async function enter() {
    lock('boot');
    try {
      if (!catalog || !names) {
        const [response, labels] = await Promise.all([
          fetch(new URL('./airports.json', import.meta.url)), api.names()
        ]);
        if (!response.ok || !Array.isArray(labels)) throw new Error('Invalid airport catalog');
        catalog = await response.json();
        if (catalog.airports.length !== 294 || catalog.airports.some(a => !/^[a-f0-9]{12}$/.test(a.id))) {
          throw new Error('Invalid airport catalog');
        }
        for (const [code, name] of Object.entries(catalog.continents)) rankRegion.add(new Option(name, code));
        names = labels.filter(label => typeof label === 'string').map(label => {
          const query = normalize(label);
          return { label, query, words: words(query) };
        });
        for (const [code, name] of Object.entries(catalog.continents)) {
          const label = document.createElement('label');
          const input = document.createElement('input');
          input.type = 'checkbox';
          const count = document.createElement('small');
          label.append(input, document.createTextNode(name + ' '), count);
          byId('continents').append(label);
          inputs.set(code, { input, count });
        }
      }
      account = await api.account();
      if (!account) {
        showGate('Sign in to continue or start as a guest.', { canGuest: true });
        return;
      }
      const progress = await api.progress();
      if (!Array.isArray(progress?.completed)) throw new Error('Progress unavailable');
      completed = new Set(progress.completed);
      best = progress.longest_streak ?? 0;
      controls.hidden = true;
      keyboardRoot.hidden = false;
      byId('airport-mode').textContent = account.is_anonymous ? 'Guest' : 'Signed in';
      rebuild();
    } catch {
      showGate('Could not load Airport Preview. Try again or open Profile.', { canRetry: true });
    }
  }

  async function renderLeaderboard() {
    const request = ++rankRequest;
    const table = byId('airport-rank-list');
    const message = byId('airport-rank-message');
    table.hidden = true;
    message.textContent = 'Loading leaderboard…';
    try {
      const data = await api.leaderboard(rankRegion.value);
      if (request !== rankRequest) return;
      const entries = Array.isArray(data?.entries) ? [...data.entries] : [];
      if (data?.me && !entries.some(entry => entry.user_id === data.me.user_id)) entries.push(data.me);
      const rows = entries.map(entry => {
        const tr = document.createElement('tr');
        const username = entry.user_id === account?.id ? 'You · ' + (entry.username || 'Player') : entry.username || 'Player';
        for (const value of [entry.pos, username, entry.country_code || '—', entry.score]) {
          tr.insertCell().textContent = String(value ?? '—');
        }
        return tr;
      });
      table.tBodies[0].replaceChildren(...rows);
      table.hidden = !rows.length;
      message.textContent = rows.length ? '' : 'No scores yet.';
    } catch {
      if (request === rankRequest) message.textContent = 'Leaderboard unavailable.';
    }
  }

  rankRegion.addEventListener('change', renderLeaderboard);
  filterButton.addEventListener('click', () => {
    byId('airport-leaderboard').hidden = false;
    filters.showModal();
    renderLeaderboard();
  });
  byId('reset-filters').addEventListener('click', () => {
    for (const { input } of inputs.values()) input.checked = false;
  });
  byId('apply-filters').addEventListener('click', () => {
    filters.close();
    const applied = [...inputs].filter(([, { input }]) => input.checked).map(([code]) => code);
    if (applied.join() !== selected.join()) rebuild();
  });
  filters.addEventListener('close', () => {
    for (const [code, { input }] of inputs) input.checked = selected.includes(code);
    queueNext();
  });
  byId('airport-cancel-guest').addEventListener('click', () => challenge.close());
  guest.addEventListener('click', async () => {
    guest.disabled = retry.disabled = true;
    try {
      await api.createGuest(await guestChallenge(challenge, byId('airport-turnstile')));
      await enter();
    } catch {
      showGate('Guest verification failed. Try again or open Profile.', {
        canGuest: !api.hasAccount(), canRetry: api.hasAccount()
      });
    } finally {
      guest.disabled = retry.disabled = false;
    }
  });
  retry.addEventListener('click', () => {
    if (state === 'idle') enter();
  });
  addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') return;
    if (state === 'paused') startNext();
    else if (state === 'active' && timer.expired()) expire();
    else queueNext();
  });
  addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
  await enter();
}
