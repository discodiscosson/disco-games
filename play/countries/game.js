import { wrongAnswer } from '../shared/quiz-settings.js?v=3';
import { createDiscoRpcClient } from '../shared/disco-rpc.js?v=1';
import { createDiscoKeyboard } from '../shared/keyboard.js?v=alwaysdigits1';
import { guestChallenge } from '../flag-quiz/turnstile.js?v=guestfix2';
import { countrySuggestions } from './answers.js?v=1';

const api = createDiscoRpcClient();
const byId = id => document.getElementById(id);
const continents = ['All', 'Africa', 'Asia', 'Europe', 'North America', 'South America', 'Oceania'];
const selectionKey = 'disco-countries-continent';
const saved = localStorage.getItem(selectionKey);
let continent = continents.includes(saved) ? saved : 'All';
let progress;
let round;
let busy = false;
let suggest = () => [];
const keyboardHost = byId('keyboard');
const keyboard = createDiscoKeyboard(keyboardHost, {
  suggest: value => suggest(value), onSubmit: submit, onSkip: () => submit(null),
  submitOnSuggestion: true, suggestionLimit: 30, hideEmptySuggestions: true,
  suggestionMount: byId('suggestion-mount'), placeholder: 'Country name…'
});
const answer = keyboardHost.querySelector('.disco-answer');
const verdict = document.createElement('span');
verdict.className = 'disco-answer-result';
verdict.setAttribute('role', 'status');
answer.append(verdict);

function setBusy(next) {
  busy = next;
  keyboardHost.toggleAttribute('data-pending', next && !byId('map').hidden);
  keyboard.setEnabled(!next && Boolean(round));
  for (const id of ['guest', 'retry', 'show-all']) byId(id).disabled = next;
  byId('open-filters').disabled = next || !progress;
}

function intro(title, text, actions = []) {
  round = null;
  byId('intro').hidden = false;
  byId('map').hidden = true;
  byId('map').removeAttribute('src');
  byId('intro-title').textContent = title;
  byId('notice').textContent = text;
  for (const id of ['profile-link', 'guest', 'retry', 'show-all']) byId(id).hidden = !actions.includes(id);
  clearAnswer();
}

function clearAnswer() {
  keyboard.reset();
  delete answer.dataset.result;
  verdict.textContent = '';
}

function updateProgress(data) {
  if (data?.total !== 197 || !Number.isInteger(data.completed) ||
      !Number.isInteger(data.current_streak) || !Number.isInteger(data.best_streak) ||
      !continents.every(name => Number.isInteger(data.filters?.[name]?.total) &&
        Number.isInteger(data.filters[name].completed))) throw Error('Invalid progress');
  progress = data;
  byId('metrics').textContent = `${data.completed} / 197 countries found`;
  const region = data.filters[continent];
  byId('selection').textContent = `${continent} · ${region.completed}/${region.total}`;
}

async function start(hold = 0) {
  const [next] = await Promise.all([
    (async () => {
      const data = await api.rpc('countries_start_round', { p_continent: continent });
      if (data.done === true) return { data };
      if (typeof data.round_id !== 'string' || typeof data.image !== 'string' ||
          !/^data:image\/webp;base64,[A-Za-z0-9+/=]+$/.test(data.image)) throw Error('Invalid map');
      const image = new Image();
      image.src = data.image;
      await image.decode();
      return { data, image };
    })(),
    new Promise(resolve => setTimeout(resolve, hold))
  ]);
  const { data, image } = next;
  updateProgress(data);
  if (data.done) {
    intro(continent === 'All' ? 'All 197 countries identified!' : `${continent} complete!`,
      continent === 'All' ? 'You completed Countries.' : 'Choose another region to keep playing.',
      continent === 'All' ? [] : ['show-all']);
    return;
  }
  const old = byId('map');
  image.id = old.id;
  image.alt = old.alt;
  old.replaceWith(image);
  byId('intro').hidden = true;
  round = data.round_id;
  clearAnswer();
}

async function run(action) {
  if (busy) return;
  setBusy(true);
  try {
    await action();
  } catch {
    intro('Could not connect', 'Try again to resume with your saved progress.', ['retry', 'profile-link']);
  } finally {
    setBusy(false);
  }
}

function submit(value) {
  if (!round || busy) return;
  const id = round;
  return run(async () => {
    round = null;
    const data = await api.rpc('countries_submit_guess', { p_round_id: id, p_guess: value });
    if (!['correct', 'wrong', 'skip'].includes(data?.status)) throw Error('Invalid result');
    updateProgress(data);
    const reveal = value?.trim() ? wrongAnswer(data) : '';
    if (data.status !== 'skip') {
      answer.dataset.result = data.status;
      keyboard.setAnswer(value);
      verdict.textContent = reveal || (data.status === 'correct' ? 'Correct' : 'Incorrect');
    }
    await start(data.status === 'skip' ? 0 : reveal ? 1400 : 500);
  });
}

async function connect() {
  if (!await api.account()) {
    intro('Ready to explore?', 'Sign in or play as a guest to save your progress.', ['profile-link', 'guest']);
    return;
  }
  const names = await api.rpc('countries_all_names', {});
  if (!Array.isArray(names) || names.length !== 197) throw Error('Country catalog unavailable');
  suggest = countrySuggestions(names);
  await start();
}

function applyContinent(next) {
  if (busy || next === continent) return;
  continent = next;
  localStorage.setItem(selectionKey, next);
  round = null;
  clearAnswer();
  void run(() => start());
}

const filters = byId('filters');
byId('open-filters').onclick = () => {
  const fieldset = byId('continents');
  fieldset.querySelectorAll('label').forEach(label => label.remove());
  for (const name of continents) {
    const label = document.createElement('label');
    const radio = document.createElement('input');
    const counter = document.createElement('small');
    radio.type = 'radio';
    radio.name = 'continent';
    radio.value = name;
    radio.checked = name === continent;
    const counts = progress.filters[name];
    counter.textContent = `${counts.completed}/${counts.total}`;
    label.append(radio, name, counter);
    fieldset.append(label);
  }
  filters.showModal();
};
byId('apply-filters').onclick = () => {
  const selected = byId('continents').querySelector('input:checked')?.value;
  filters.close();
  if (selected) applyContinent(selected);
};
byId('reset-filters').onclick = () => {
  const all = byId('continents').querySelector('input[value="All"]');
  if (all) all.checked = true;
};
byId('show-all').onclick = () => applyContinent('All');
byId('retry').onclick = () => void run(connect);
byId('cancel-guest').onclick = () => byId('guest-check').close();
byId('guest').onclick = () => void run(async () => {
  try {
    if (!await api.account()) {
      const challenge = await guestChallenge(byId('guest-check'), byId('guest-turnstile-widget'));
      await api.createGuest(challenge);
    }
  } catch {
    if (!await api.account()) {
      intro('Guest verification incomplete', 'Try again or sign in via Profile.', ['guest', 'profile-link']);
      return;
    }
  }
  await connect();
});

void run(connect);
