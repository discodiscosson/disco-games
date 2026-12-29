import { createDiscoRpcClient } from '../shared/disco-rpc.js?v=1';
import { createDiscoKeyboard } from '../shared/keyboard.js?v=scrollall1';
import { countrySuggestions } from './answers.js?v=1';
import { drawMap, loadMap } from './map.js?v=atlas1';
import { guestChallenge } from '../flag-quiz/turnstile.js?v=guestfix2';

const api = createDiscoRpcClient();
const byId = id => document.getElementById(id);
let round;
const filters = [...document.querySelectorAll('[data-filter]')];
const hints = [...document.querySelectorAll('[data-hint]')];
const result = byId('capital-result');
const labels = new Map(filters.map(b => [b.dataset.filter, b.textContent]));
let filter = 'All';
let card;
let storageKey;
let busy = false;
let ready = false;
let suggest = () => [];
byId('keyboard').tabIndex = -1;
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
  if (data.total !== 197 || !Number.isInteger(data.current_streak) ||
      completed > total || data.filters.All.completed !== data.completed) throw Error('Invalid progress');
  for (const button of filters) {
    const key = button.dataset.filter;
    const counts = data.filters[key];
    button.setAttribute('aria-pressed', String(key === filter));
    button.textContent = labels.get(key) + ' ' + counts.completed + '/' + counts.total;
    button.title = counts.completed + ' / ' + counts.total + ' found';
  }
  byId('metrics').textContent = completed + ' / ' + total + ' found';
  byId('plate-progress').max = total;
  byId('plate-progress').value = completed;
  byId('best').textContent = 'Best streak · ' + data.best_streak;
  byId('capital-streak').hidden = false;
  byId('capital-streak-text').textContent = data.current_streak + ' in a row';
}

async function start() {
  const data = await api.rpc('countries_atlas_start', { p_continent: filter, p_options: !card });
  if (data.options) {
    if (data.options.length !== 197) throw Error('Invalid options');
    suggest = countrySuggestions(data.options);
  }
  progress(data);
  keyboard.reset();
  if (data.done) {
    intro('Collection complete!', data.completed === data.total
      ? 'You found every country!' : 'Choose another continent to keep playing.');
    return;
  }
  if (!data.round_id || !data.tile) throw Error('Invalid round');
  await loadMap();
  card = data;
  byId('map').hidden = false;
  byId('intro').hidden = true;
  drawMap(byId('map'), card);
  round = data.round_id;
  byId('continent').textContent = data.continent;
  for (const button of hints) {
    button.hidden = !card[button.dataset.hint];
    button.textContent = button.dataset.hint === 'letter' ? '+ Capital’s first letter' : '+ Neighbours';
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
    const data = await api.rpc('countries_atlas_guess', { p_round_id: round, p_guess: value });
    round = null;
    if (!['correct', 'wrong', 'skip'].includes(data.status) || !data.answer) throw Error('Invalid result');
    progress(data);
    const counts = data.filters[card.continent];
    byId('location').textContent = 'Capital · ' + data.capital + '   ·   ' +
      card.continent + ' ' + counts.completed + '/' + counts.total;
    byId('flag').src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(data.flag);
    result.dataset.result = data.status;
    byId('capital-result-title').textContent = data.status === 'correct' ? 'Correct!' : 'Not quite';
    byId('capital-result-streak').textContent = (data.point ? '+1 point · ' : '') +
      data.current_streak + ' in a row';
    byId('capital-result-answer').textContent = data.answer;
    byId('capital-result-guess').hidden = data.status !== 'wrong';
    byId('capital-result-guess').textContent = value ? 'You guessed ' + value : '';
    result.showModal();
    byId('comparison').setAttribute('aria-label', data.answer + ' highlighted');
    drawMap(byId('comparison'), card, data);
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
for (const button of hints) button.onclick = () => {
  if (!round || busy) return;
  button.textContent = button.dataset.hint === 'letter' ? 'Capital · ' + card.letter : 'Borders ' + card.neighbour;
  button.disabled = true;
  byId('keyboard').focus({ preventScroll: true });
};

async function connect() {
  ready = false;
  const user = await api.account();
  if (!user) {
    intro('Countries', 'Sign in or play as a guest to save your progress.', ['profile-link', 'guest']);
    return;
  }
  storageKey = 'disco.countries.region.' + user.id;
  let saved;
  try { saved = localStorage.getItem(storageKey) ?? localStorage.getItem('disco-countries-continent'); } catch {}
  filter = labels.has(saved) ? saved : 'All';
  filters.find(b => b.dataset.filter === filter).scrollIntoView({ block: 'nearest', inline: 'nearest' });
  card = null;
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
