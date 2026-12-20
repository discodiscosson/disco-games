import { shouldShowAnswers } from '../shared/quiz-settings.js?v=3';
import { createDiscoRpcClient } from '../shared/disco-rpc.js?v=1';
import { createDiscoKeyboard } from '../shared/keyboard.js?v=alwaysdigits1';
import { createSuggestions } from '../shared/suggestions.js';
import { createRoundTimer } from '../shared/timer.js';
import { guestChallenge } from '../flag-quiz/turnstile.js?v=guestfix2';

const api = createDiscoRpcClient();
const byId = id => document.getElementById(id);
const modes = { standard: 'Standard', easy: 'Easy', daily: 'Daily Challenge' };
const settings = byId('filters');
let preference = 'standard';
try { if (localStorage.getItem('disco-plates-difficulty') === 'easy') preference = 'easy'; } catch {}
let mode = new URLSearchParams(location.search).get('mode') === 'daily' ? 'daily' : preference;
let round;
let busy = false;
let ready = false;
let suggest = () => [];
const timer = createRoundTimer(byId('timer'), byId('seconds'), () => void submit(null));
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
  timer.reset();
  byId('intro').hidden = false;
  byId('map').hidden = true;
  byId('intro-title').textContent = title;
  byId('notice').textContent = text;
  for (const id of ['profile-link', 'guest', 'retry', 'mode-action']) byId(id).hidden = !actions.includes(id);
  resetAnswer();
}

function progress(data) {
  if (data?.total !== 170 || !Number.isInteger(data.completed) ||
      !Number.isInteger(data.current_streak) || !Number.isInteger(data.best_streak)) throw Error('Invalid progress');
  byId('metrics').textContent = `${modes[mode]} · ${data.completed} / 170 countries found · Streak ${data.current_streak} · Best run ${data.best_streak}`;
}

function playOtherMode() {
  const button = byId('mode-action');
  button.textContent = mode === 'easy' ? 'Play Standard' : 'Play regular game';
  button.onclick = () => applyMode(mode === 'easy' ? 'standard' : preference);
}

async function start(hold = 0) {
  if (hold) await new Promise(resolve => setTimeout(resolve, hold));
  const data = await api.rpc('disco_plates_start', { p_mode: mode });
  const received = performance.now();
  if (data?.status === 'unavailable') {
    intro('Car Plates unavailable', 'Try again later.', ['retry']);
    return;
  }
  progress(data);
  if (data.status === 'daily_done') {
    intro(data.result === 'correct' ? 'Daily Challenge solved!' : 'Daily Challenge complete',
      'A new license plate is available tomorrow.', ['mode-action']);
    playOtherMode();
    return;
  }
  if (data.status === 'complete') {
    intro(mode === 'easy' ? 'Easy complete!' : 'All 170 countries found!',
      mode === 'easy' ? 'Try Standard for the remaining plates.' : 'Play the Daily Challenge for a new question each day.',
      ['mode-action']);
    if (mode === 'easy') playOtherMode();
    else {
      byId('mode-action').textContent = 'Play Daily Challenge';
      byId('mode-action').onclick = () => applyMode('daily');
    }
    return;
  }
  if (data.status !== 'play' || !/^[0-9a-f]{12}$/.test(data.image_id) ||
      typeof data.round_id !== 'string' || typeof data.remaining !== 'number') throw Error('Invalid round');
  const image = new Image();
  image.src = '/play/car-plates/plates/' + data.image_id + '.svg';
  await image.decode();
  image.id = 'map';
  image.alt = 'License plate to identify';
  byId('map').replaceWith(image);
  byId('intro').hidden = true;
  resetAnswer();
  round = { id: data.round_id, deadline: received + data.remaining * 1000 };
}

async function run(action) {
  if (busy) return;
  busy = true;
  keyboard.setEnabled(false);
  for (const id of ['guest', 'retry', 'open-filters', 'mode-action']) byId(id).disabled = true;
  try { await action(); }
  catch {
    intro('Could not connect', 'Try again to resume with your saved progress.', ['retry', 'profile-link']);
  } finally {
    busy = false;
    for (const id of ['guest', 'retry', 'mode-action']) byId(id).disabled = false;
    byId('open-filters').disabled = !ready;
    keyboard.setEnabled(Boolean(round));
    if (round) {
      const remaining = (round.deadline - performance.now()) / 1000;
      // Run an expired submission after releasing the request lock.
      if (remaining <= 0) setTimeout(() => { if (round && !busy) void submit(null); }, 0);
      else {
        timer.start(remaining);
        byId('timer').max = 20;
      }
    }
  }
}

function submit(value) {
  if (!round || busy) return;
  const id = round.id;
  return run(async () => {
    timer.stop();
    round = null;
    const data = await api.rpc('disco_plates_guess', {
      p_round: id, p_guess: value, p_reveal: shouldShowAnswers()
    });
    if (data.status === 'stale') return start();
    if (!['correct', 'wrong', 'skip', 'timeout'].includes(data.status)) throw Error('Invalid assessment');
    progress(data);
    const reveal = data.status === 'wrong' && shouldShowAnswers() && typeof data.answer === 'string' ? data.answer : '';
    if (data.status !== 'skip') {
      answer.dataset.result = data.status;
      keyboard.setAnswer(value ?? '');
      verdict.textContent = data.status === 'correct' ? 'Correct' : data.status === 'timeout' ? "Time's up"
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
  if (!Array.isArray(names) || (names.length && names.length !== 170)) throw Error('Invalid country catalog');
  suggest = createSuggestions(names);
  ready = true;
  await start();
}

function applyMode(next) {
  if (next === mode || busy || !Object.hasOwn(modes, next)) return;
  timer.stop();
  mode = next;
  if (mode !== 'daily') {
    preference = mode;
    try { localStorage.setItem('disco-plates-difficulty', preference); } catch {}
  }
  const url = new URL(location.href);
  if (mode === 'daily') url.searchParams.set('mode', 'daily');
  else url.searchParams.delete('mode');
  history.replaceState(null, '', url);
  round = null;
  resetAnswer();
  void run(() => start());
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

byId('open-filters').onclick = () => {
  byId('quiz-show-answers').checked = shouldShowAnswers();
  settings.querySelector(`input[name="mode"][value="${mode}"]`).checked = true;
  settings.showModal();
};
byId('cancel-settings').onclick = () => settings.close();
byId('apply-filters').onclick = () => {
  const next = settings.querySelector('input[name="mode"]:checked').value;
  settings.close();
  applyMode(next);
};

void run(connect);
