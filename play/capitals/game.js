import { wrongAnswer } from '../shared/quiz-settings.js?v=1';
import { createCapitalsApi } from './api.js';
import { createDiscoKeyboard } from '../shared/keyboard.js?v=alwaysdigits1';
import { createFlip } from '../shared/flip.js';
import { guestChallenge } from '../flag-quiz/turnstile.js?v=guestfix2';

const byId = id => document.getElementById(id);
const api = createCapitalsApi();
const questions = ['What is the capital of this country?', 'Which country has this capital?'];
let suggest = [() => [], () => []];
let current;
let busy = false;

// Same substring matching and prefix priority as Football Kits, using
// only the labels supplied by the existing Capitals names endpoint.
const normal = value => String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '')
  .toLowerCase().replace(/ı/g, 'i').replace(/&/g, ' and ').replace(/[^a-z0-9]/g, '');
function createNameSuggestions(names) {
  const indexed = [...new Set(names)].map(label => ({ label, search: normal(label) }));
  return value => {
    const query = normal(value);
    if (!query) return [];
    return indexed.filter(item => item.search.includes(query))
      .sort((a, b) => Number(!a.search.startsWith(query)) - Number(!b.search.startsWith(query))
        || a.label.localeCompare(b.label, 'en')).map(item => item.label);
  };
}

const keyboard = createDiscoKeyboard(byId('keyboard'), {
  suggest: query => suggest[Number(current?.reverse ?? false)](query),
  onSubmit: value => advance('guess', value),
  onSkip: () => advance('skip'),
  submitOnSuggestion: true,
  suggestionLimit: 30,
  hideEmptySuggestions: true,
  suggestionMount: byId('suggestion-mount')
});
const flip = createFlip(byId('flip'), () => advance('flip'));
const answer = byId('keyboard').querySelector('.disco-answer');
const verdict = document.createElement('span');
verdict.className = 'disco-verdict';
verdict.setAttribute('role', 'status');
answer.append(verdict);

function lock(value) {
  busy = value;
  byId('keyboard').toggleAttribute('data-pending', value && Boolean(current));
  keyboard.setEnabled(!value && Boolean(current));
  flip.setEnabled(!value && Boolean(current));
}

function resetAnswer() {
  keyboard.reset();
  delete answer.dataset.result;
  verdict.textContent = '';
}

function showRound(round) {
  if (typeof round?.round_id !== 'string' || typeof round?.reverse !== 'boolean'
      || typeof round?.clue !== 'string' || round.total !== 195
      || !Number.isInteger(round.completed) || round.completed < 0 || round.completed > round.total) {
    throw new Error('Invalid round');
  }
  current = round;
  resetAnswer();
  byId('question').textContent = questions[Number(round.reverse)];
  byId('clue').textContent = round.clue;
  byId('metrics').textContent = `${round.completed} / ${round.total} countries found`;
  flip.setReversed(round.reverse);
  byId('gate').hidden = true;
}

function gate(message, { guest = false, retry = false, profile = true } = {}) {
  current = null;
  resetAnswer();
  byId('clue').textContent = '';
  byId('message').textContent = message;
  byId('gate').hidden = false;
  byId('guest').hidden = !guest;
  byId('retry').hidden = !retry;
  byId('profile').hidden = !profile;
}

async function advance(action, value = null) {
  if (busy || !current) return;
  lock(true);
  try {
    // Keep the existing clue and keyboard visible until the server returns
    // the next round. Inputs remain locked to prevent duplicate submissions.
    if (action === 'guess') keyboard.setAnswer(value);
    else resetAnswer();
    const before = current.round_id;
    const response = await api.advance(before, action, value);
    const { status, next } = response;
    if (!['correct', 'wrong', 'skip', 'stale'].includes(status)) throw new Error('Invalid result');
    if (status === 'correct' || status === 'wrong') {
      const reveal = action === 'guess' && value?.trim() ? wrongAnswer(response) : '';
      keyboard.setAnswer(reveal || value);
      answer.dataset.result = status;
      verdict.textContent = reveal ? 'Correct answer' : status === 'correct' ? 'Correct' : 'Incorrect';
      await new Promise(resolve => setTimeout(resolve, reveal ? 1400 : 250));
    }
    showRound(next);
  } catch {
    gate('Could not load the next question. Try again to resume your round.', { retry: true });
  } finally { lock(false); }
}

async function connect() {
  if (busy) return;
  lock(true);
  try {
    const user = await api.account();
    if (!user) {
      gate('Sign in or play as a guest to save your progress.', { guest: true });
      return;
    }
    const lists = [await api.names(false), await api.names(true)];
    if (!lists.every(list => Array.isArray(list) && list.length > 0 && list.every(name => typeof name === 'string'))) {
      throw new Error('Names unavailable');
    }
    suggest = lists.map(createNameSuggestions);
    showRound(await api.start());
  } catch {
    gate('Could not connect. Check your connection and try again.', { retry: true });
  } finally { lock(false); }
}

const challenge = byId('guest-check');
byId('cancel').addEventListener('click', () => challenge.close());
byId('retry').addEventListener('click', connect);
byId('guest').addEventListener('click', async () => {
  if (busy) return;
  lock(true);
  try {
    const token = await guestChallenge(challenge, byId('guest-turnstile-widget'));
    if (!token) return;
    await api.createGuest(token);
  } catch {
    gate('Guest verification could not be completed. Try again.', { guest: true, retry: true });
    return;
  } finally { lock(false); }
  await connect();
});

if (location.origin === 'https://www.disco.games') void connect();
else gate('Live play is available on Disco Games after launch.', { profile: false });
