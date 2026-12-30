import { createDiscoRpcClient } from '../shared/disco-rpc.js?v=1';
import { createDiscoKeyboard } from '../shared/keyboard.js?v=scrollall1';
import { createSuggestions } from '../shared/suggestions.js';
import { guestChallenge } from '../flag-quiz/turnstile.js?v=guestfix2';

const api = createDiscoRpcClient();
const byId = id => document.getElementById(id);
let round;
let analytics;
const filters = [...document.querySelectorAll('[data-filter]')];
const hints = [...document.querySelectorAll('[data-hint]')];
const result = byId('capital-result');
const labels = new Map(filters.map(b => [b.dataset.filter, b.textContent]));
let filter = 'hubs';
let activeFilter;
let currentId;
let storageKey;
let busy = false;
let ready = false;
let suggest = () => [];
const keyboard = createDiscoKeyboard(byId('keyboard'), {
  suggest: value => suggest(value), onSubmit: submit, onSkip: () => submit(null),
  submitOnSuggestion: true, suggestionLimit: 3, scrollAllSuggestions: true, hideEmptySuggestions: true,
  suggestionMount: byId('suggestion-mount'), placeholder: 'Airport, city or code…'
});
const skip = document.createElement('button');
skip.id = 'skip';
skip.textContent = 'Skip';
skip.onclick = () => submit(null);
byId('keyboard').querySelector('.disco-answer').append(skip);

function intro(title, text, actions = []) {
  round = null;
  byId('intro').hidden = false;
  byId('map').hidden = true;
  byId('intro-title').textContent = title;
  byId('notice').textContent = text;
  for (const id of ['profile-link', 'guest', 'retry']) byId(id).hidden = !actions.includes(id);
  keyboard.reset();
}

function progress(data) {
  const { completed, total } = data.filters[filter];
  if (data.total !== 294 || !Number.isInteger(data.current_streak) ||
      completed > total || data.filters.all.completed !== data.completed) throw Error('Invalid progress');
  for (const button of filters) {
    const key = button.dataset.filter;
    const counts = data.filters[key];
    button.setAttribute('aria-pressed', String(key === filter));
    button.textContent = labels.get(key) + ' · ' + counts.total;
    button.title = counts.completed + ' / ' + counts.total + ' found';
  }
  byId('metrics').textContent = completed + ' / ' + total + ' found';
  byId('airport-progress').max = total;
  byId('airport-progress').value = completed;
  byId('best').textContent = 'Best streak · ' + data.best_streak;
  byId('capital-streak').hidden = false;
  byId('capital-streak-text').textContent = data.current_streak + ' in a row';
}

function indexOptions(options) {
  const aliases = new Map();
  for (const { label, names } of options) {
    for (const name of names) {
      if (!aliases.has(name)) aliases.set(name, []);
      aliases.get(name).push(label);
    }
  }
  const match = createSuggestions([...aliases.keys()]);
  suggest = value => [...new Set(match(value).flatMap(name => aliases.get(name)))]
    .sort((a, b) => a.localeCompare(b, 'en'));
}

async function start() {
  const data = await api.rpc('ap_atlas_start', { p_filter: filter, p_options: activeFilter !== filter });
  if (data.options) {
    if (data.options.length !== data.filters[filter].total) throw Error('Invalid options');
    indexOptions(data.options);
    activeFilter = filter;
  }
  progress(data);
  keyboard.reset();
  if (data.status === 'complete') {
    intro('Collection complete!', data.completed === data.total
      ? 'You found every airport!' : 'Choose another collection to keep playing.');
    return;
  }
  if (data.status !== 'play' || !data.round_id) throw Error('Invalid round');
  if (!/^[a-f0-9]{12}$/.test(data.id)) throw Error('Invalid airport');
  currentId = data.id;
  const image = new Image();
  image.src = new URL('./atlas/' + currentId + '.svg', import.meta.url).href;
  await image.decode();
  image.id = 'map';
  image.alt = byId('map').alt;
  byId('map').replaceWith(image);
  byId('intro').hidden = true;
  round = data.round_id;
  analytics = window.discoGameAnalytics?.('airports');
  for (const button of hints) {
    button.textContent = button.dataset.hint === 'letter' ? '+ First letter of city' : '+ Country';
    button.disabled = false;
  }
  byId('keyboard').focus({ preventScroll: true });
}

async function run(action) {
  if (busy) return;
  busy = true;
  keyboard.setEnabled(false);
  for (const button of [...filters, skip, byId('guest'), byId('retry'), byId('open-settings')]) button.disabled = true;
  try { await action(); }
  catch {
    intro('Could not connect', 'Try again to resume with your saved progress.', ['retry', 'profile-link']);
  } finally {
    busy = false;
    for (const button of [...filters, byId('open-settings')]) button.disabled = !ready;
    byId('guest').disabled = byId('retry').disabled = false;
    byId('hints').hidden = !round;
    skip.disabled = !round;
    keyboard.setEnabled(Boolean(round));
  }
}

function submit(value) {
  if (!round || busy) return;
  analytics?.start();
  return run(async () => {
    const data = await api.rpc('ap_atlas_guess', { p_id: currentId, p_round: round, p_guess: value });
    if (data.status === 'rate_limited') {
      intro('Please wait', 'Too many attempts. Try again later.', ['retry']);
      return;
    }
    round = null;
    if (['stale', 'already_completed'].includes(data.status)) return start();
    if (!['correct', 'wrong', 'skip'].includes(data.status) || !data.answer) throw Error('Invalid assessment');
    progress(data);
    byId('result-art').src = byId('map').src;
    byId('location').textContent = data.city + ' · ' + data.country + ' · ' +
      data.rows.length + (data.rows.length === 1 ? ' runway' : ' runways');
    byId('runway-list').replaceChildren(...data.rows.map(([from, to, length]) => {
      const row = document.createElement('div');
      const ends = document.createElement('strong');
      ends.textContent = from + ' / ' + to;
      row.append(ends, length.toLocaleString('en') + ' m');
      return row;
    }));
    result.dataset.result = data.status;
    byId('capital-result-title').textContent = data.status === 'correct' ? 'Correct!' : 'Not quite';
    byId('capital-result-streak').textContent = (data.status === 'correct' ? '+1 point · ' : '') +
      data.current_streak + ' in a row';
    byId('capital-result-answer').textContent = data.answer + ' · ' + data.code;
    byId('tip').textContent = data.tip;
    byId('capital-result-guess').hidden = data.status !== 'wrong';
    byId('capital-result-guess').textContent = value ? 'You guessed ' + value : '';
    result.showModal();
    analytics?.complete();
    result.scrollTop = 0;
  });
}

result.oncancel = event => event.preventDefault();
byId('capital-next').onclick = () => {
  result.close();
  void run(start);
};
byId('open-settings').onclick = () => byId('quiz-settings').showModal();
byId('cancel-settings').onclick = () => byId('quiz-settings').close();

for (const button of filters) button.onclick = () => {
  if (button.dataset.filter === filter) return;
  filter = button.dataset.filter;
  button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  try { localStorage.setItem(storageKey, filter); } catch {}
  void run(start);
};
for (const button of hints) button.onclick = async () => {
  if (!round || busy) return;
  analytics?.start();
  const token = round;
  button.disabled = true;
  try {
    const clue = await api.rpc('ap_atlas_hint', { p_id: currentId, p_round: token, p_hint: button.dataset.hint });
    if (round === token && clue) button.textContent = clue;
    else if (round === token) button.disabled = false;
  } catch {
    if (round === token) button.disabled = false;
  }
  if (round === token) byId('keyboard').focus({ preventScroll: true });
};

async function connect() {
  ready = false;
  const user = await api.account();
  if (!user) {
    intro('Airports', 'Sign in or play as a guest to save your progress.', ['profile-link', 'guest']);
    return;
  }
  storageKey = 'disco.airports.region.' + user.id;
  let saved;
  try { saved = localStorage.getItem(storageKey); } catch {}
  filter = labels.has(saved) ? saved : 'hubs';
  filters.find(b => b.dataset.filter === filter).scrollIntoView({ block: 'nearest', inline: 'nearest' });
  activeFilter = null;
  byId('capital-streak').hidden = true;
  ready = true;
  await start();
}

byId('retry').onclick = () => void run(connect);
byId('cancel-guest').onclick = () => byId('guest-check').close();
byId('guest').onclick = () => void run(async () => {
  try {
    if (!await api.account()) {
      await api.createGuest(await guestChallenge(byId('guest-check'), byId('guest-turnstile-widget')));
    }
  } catch {
    if (!await api.account()) {
      intro('Guest verification', 'Could not verify this guest. Try again.', ['profile-link', 'guest']);
      return;
    }
  }
  await connect();
});

void run(connect);
