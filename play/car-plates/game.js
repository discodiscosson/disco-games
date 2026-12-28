import { createDiscoRpcClient } from '../shared/disco-rpc.js?v=1';
import { createDiscoKeyboard } from '../shared/keyboard.js?v=scrollall1';
import { createSuggestions, normaliseAnswer } from '../shared/suggestions.js';
import { guestChallenge } from '../flag-quiz/turnstile.js?v=guestfix2';

const api = createDiscoRpcClient();
const byId = id => document.getElementById(id);
let round;
const filters = [...document.querySelectorAll('[data-filter]')];
const hints = [...document.querySelectorAll('[data-hint]')];
const result = byId('capital-result');
let filter = 'europe';
let storageKey;
let busy = false;
let ready = false;
let suggest = () => [];
const keyboard = createDiscoKeyboard(byId('keyboard'), {
  suggest: value => suggest(value), onSubmit: submit, onSkip: () => submit(null),
  submitOnSuggestion: true, suggestionLimit: 3, scrollAllSuggestions: true, hideEmptySuggestions: true,
  suggestionMount: byId('suggestion-mount'), placeholder: 'Country name…'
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
  if (data.total !== 146 || !Number.isInteger(data.current_streak) ||
      completed > total || data.filters.all.completed !== data.completed) throw Error('Invalid progress');
  for (const button of filters) {
    const key = button.dataset.filter;
    const counts = data.filters[key];
    button.setAttribute('aria-pressed', String(key === filter));
    button.textContent = key[0].toUpperCase() + key.slice(1) + ' · ' + counts.total;
    button.title = counts.completed + ' / ' + counts.total + ' found';
  }
  byId('metrics').textContent = completed + ' / ' + total + ' found';
  byId('plate-progress').max = total;
  byId('plate-progress').value = completed;
  byId('best').textContent = 'Best streak · ' + data.best_streak;
  byId('capital-streak').hidden = false;
  byId('capital-streak-text').textContent = data.current_streak + ' in a row';
}

async function artwork(id, svg) {
  if (!svg?.startsWith('<svg')) throw Error('Invalid plate');
  const image = new Image();
  image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  await image.decode();
  image.id = id;
  image.alt = byId(id).alt;
  byId(id).replaceWith(image);
}

async function start() {
  const data = await api.rpc('disco_plates_start_v2', { p_filter: filter });
  progress(data);
  if (data.status === 'complete') {
    intro('Collection complete!', data.completed === data.total
      ? 'You found every country!' : 'Choose another collection to keep playing.');
    return;
  }
  if (data.status !== 'play' || !data.round_id) throw Error('Invalid round');
  await artwork('map', data.svg);
  byId('intro').hidden = true;
  keyboard.reset();
  round = data.round_id;
  for (const button of hints) {
    button.textContent = button.dataset.hint === 'letter' ? '+ First letter' : '+ Continent';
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
  return run(async () => {
    const data = await api.rpc('disco_plates_guess_v2', { p_round: round, p_guess: value });
    round = null;
    if (data.status === 'stale') return start();
    if (!['correct', 'wrong', 'skip'].includes(data.status) || !data.answer) throw Error('Invalid assessment');
    progress(data);
    await artwork('result-art', data.svg);
    result.dataset.result = data.status;
    byId('capital-result-title').textContent = data.status === 'correct' ? 'Correct!' : 'Not quite';
    byId('capital-result-streak').textContent = (data.status === 'correct' ? '+1 point · ' : '') +
      data.current_streak + ' in a row';
    byId('capital-result-answer').textContent = data.answer + ' · ' + data.code;
    byId('tip').textContent = data.tip;
    byId('capital-result-guess').hidden = data.status !== 'wrong';
    byId('capital-result-guess').textContent = value ? 'You guessed ' + value : '';
    result.showModal();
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
  try { localStorage.setItem(storageKey, filter); } catch {}
  void run(start);
};
for (const button of hints) button.onclick = async () => {
  if (!round || busy) return;
  const token = round;
  button.disabled = true;
  try {
    const clue = await api.rpc('disco_plates_hint_v2', { p_round: token, p_hint: button.dataset.hint });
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
    intro('Car Plates', 'Sign in or play as a guest to save your progress.', ['profile-link', 'guest']);
    return;
  }
  storageKey = 'disco.plates.region.' + user.id;
  let saved;
  try { saved = localStorage.getItem(storageKey); } catch {}
  filter = filters.some(button => button.dataset.filter === saved) ? saved : 'europe';
  const catalog = await api.rpc('disco_plates_names_v2', {});
  const names = Object.keys(catalog);
  if (names.length !== 146) throw Error('Invalid country catalog');
  const match = createSuggestions(names);
  suggest = value => {
    const prefix = normaliseAnswer(value).replace(/[^a-z0-9]/g, '');
    const found = new Set(match(value));
    if (prefix) {
      for (const name of names) {
        if (catalog[name].some(alias => alias.startsWith(prefix))) found.add(name);
      }
    }
    return [...found].sort((a, b) => a.localeCompare(b, 'en'));
  };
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
