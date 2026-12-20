import { shouldShowAnswers, wrongAnswer } from '../shared/quiz-settings.js?v=3';
import { createDiscoRpcClient } from '../shared/disco-rpc.js?v=1';
import { createDiscoKeyboard } from '../shared/keyboard.js?v=alwaysdigits1';
import { createSuggestions } from '../shared/suggestions.js';
import { guestChallenge } from '../flag-quiz/turnstile.js?v=guestfix2';

const api = createDiscoRpcClient();
const byId = id => document.getElementById(id);
let round;
let busy = false;
let ready = false;
let suggest = () => [];
const keyboard = createDiscoKeyboard(byId('keyboard'), {
  suggest: value => suggest(value), onSubmit: submit, onSkip: () => submit(null),
  submitOnSuggestion: true, suggestionLimit: 30, hideEmptySuggestions: true,
  suggestionMount: byId('suggestion-mount'), placeholder: 'Country name…'
});
const answer = byId('keyboard').querySelector('.disco-answer');
const verdict = document.createElement('span');
verdict.className = 'disco-answer-result';
verdict.setAttribute('role', 'status');
answer.append(verdict);

function resetAnswer() {
  keyboard.reset();
  delete answer.dataset.result;
  verdict.textContent = '';
}

function intro(title, text, actions = []) {
  round = null;
  byId('intro').hidden = false;
  byId('map').hidden = true;
  byId('intro-title').textContent = title;
  byId('notice').textContent = text;
  for (const id of ['profile-link', 'guest', 'retry']) byId(id).hidden = !actions.includes(id);
  resetAnswer();
}

const countryCount = 146;

function progress(data) {
  if (data?.total !== countryCount || !Number.isInteger(data.completed) ||
      !Number.isInteger(data.current_streak) || !Number.isInteger(data.best_streak)) throw Error('Invalid progress');
  byId('metrics').textContent = `${data.completed} / ${countryCount} countries found · Streak ${data.current_streak} · Best run ${data.best_streak}`;
}

async function start(hold = 0) {
  if (hold) await new Promise(resolve => setTimeout(resolve, hold));
  const data = await api.rpc('disco_plates_start', {});
  if (data?.status === 'unavailable') {
    intro('Car Plates unavailable', 'Try again later.', ['retry']);
    return;
  }
  progress(data);
  if (data.status === 'complete') {
    intro(`All ${countryCount} countries found!`, 'You completed Car Plates.');
    return;
  }
  if (data.status !== 'play' || !/^[0-9a-f]{12}$/.test(data.image_id) ||
      typeof data.round_id !== 'string') throw Error('Invalid round');
  const image = new Image();
  image.src = '/play/car-plates/plates/' + data.image_id + '.svg';
  await image.decode();
  image.id = 'map';
  image.alt = 'License plate to identify';
  byId('map').replaceWith(image);
  byId('intro').hidden = true;
  resetAnswer();
  round = data.round_id;
}

async function run(action) {
  if (busy) return;
  busy = true;
  keyboard.setEnabled(false);
  for (const id of ['guest', 'retry', 'open-settings']) byId(id).disabled = true;
  try { await action(); }
  catch {
    intro('Could not connect', 'Try again to resume with your saved progress.', ['retry', 'profile-link']);
  } finally {
    busy = false;
    for (const id of ['guest', 'retry']) byId(id).disabled = false;
    byId('open-settings').disabled = !ready;
    keyboard.setEnabled(Boolean(round));
  }
}

function submit(value) {
  if (!round || busy) return;
  const id = round;
  return run(async () => {
    round = null;
    const data = await api.rpc('disco_plates_guess', {
      p_round: id, p_guess: value, p_reveal: shouldShowAnswers()
    });
    if (data.status === 'stale') return start();
    if (!['correct', 'wrong', 'skip'].includes(data.status)) throw Error('Invalid assessment');
    progress(data);
    const reveal = wrongAnswer(data);
    if (data.status !== 'skip') {
      answer.dataset.result = data.status;
      keyboard.setAnswer(value ?? '');
      verdict.textContent = data.status === 'correct' ? 'Correct'
        : reveal ? `Incorrect · ${reveal}` : 'Incorrect';
    }
    await start(data.status === 'skip' ? 0 : reveal ? 1400 : 500);
  });
}

async function connect() {
  if (!await api.account()) {
    ready = false;
    intro('Car Plates', 'Sign in or play as a guest to save your progress.', ['profile-link', 'guest']);
    return;
  }
  const names = await api.rpc('disco_plates_names', {});
  if (!Array.isArray(names) || (names.length && names.length !== countryCount)) throw Error('Invalid country catalog');
  suggest = createSuggestions(names);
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
