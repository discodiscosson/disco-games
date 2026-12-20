import { wrongAnswer, shouldShowAnswers } from '../shared/quiz-settings.js?v=5';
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
let streak = 0;
let pendingNext = null;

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
const skip = document.createElement('button');
skip.type = 'button';
skip.className = 'capital-skip';
skip.textContent = 'Skip';
skip.onclick = () => advance('skip');
answer.append(skip);
const sheet = byId('capital-result');
sheet.addEventListener('cancel', event => event.preventDefault());
byId('capital-next').onclick = () => {
  if (!pendingNext) return;
  const resolve = pendingNext;
  pendingNext = null;
  sheet.close();
  resolve();
};
function paintFacts(id, data, result = false) {
  const root = byId(id);
  const facts = data?.facts;
  const labels = result ? [facts?.country, facts?.continent] : [facts?.continent];
  root.replaceChildren(...labels.filter(v => typeof v === 'string' && v.trim()).map(label => {
    const chip = document.createElement('span');
    chip.textContent = label;
    return chip;
  }));
  if (result && typeof facts?.flag_emoji === 'string' && /^[\u{1F1E6}-\u{1F1FF}]{2}$/u.test(facts.flag_emoji)) {
    const flag = document.createElement('span');
    flag.textContent = facts.flag_emoji;
    root.prepend(flag);
  }
  root.hidden = !root.childElementCount;
}
function showResult(status, response, guess) {
  const correct = status === 'correct';
  const revealed = correct ? (response.correct_name || response.display_name || response.correct_answer || response.answer || guess) : wrongAnswer(response);
  byId('capital-result-title').textContent = correct ? 'Correct!' : 'Not quite';
  const best = response.next?.longest_streak ?? response.next?.best_streak;
  byId('capital-result-streak').textContent = (correct ? streak + ' in a row' : 'Streak reset') + (Number.isSafeInteger(best) && best > 0 ? ' · Best ' + best : '');
  byId('capital-result-clue').textContent = current.reverse ? 'WHICH COUNTRY HAS ' + current.clue + '?' : 'THE CAPITAL OF ' + current.clue + ' IS';
  byId('capital-result-answer').textContent = typeof revealed === 'string' ? revealed : '';
  paintFacts('capital-result-facts', response.facts ? response : current, true);
  const notes = byId('capital-result-notes');
  notes.textContent = typeof response.notes === 'string' ? response.notes : '';
  notes.hidden = !notes.textContent;
  const own = byId('capital-result-guess');
  const match = response.guessed_match;
  own.textContent = 'You guessed ' + guess + (typeof match?.capital === 'string' && typeof match?.country === 'string' ? '. ' + match.capital + ' is the capital of ' + match.country + '.' : '.');
  own.hidden = correct;
  sheet.dataset.result = status;
  sheet.showModal();
  byId('capital-next').focus();
  return new Promise(resolve => { pendingNext = resolve; });
}

function lock(value) {
  busy = value;
  byId('keyboard').toggleAttribute('data-pending', value && Boolean(current));
  keyboard.setEnabled(!value && Boolean(current));
  flip.setEnabled(!value && Boolean(current));
  skip.disabled = value || !current;
  byId('open-settings').disabled = value;
}

function resetAnswer() {
  keyboard.reset();
  delete answer.dataset.result;
  verdict.textContent = '';
}

function showRound(round) {
  if (typeof round?.round_id !== 'string' || typeof round?.reverse !== 'boolean'
      || typeof round?.clue !== 'string' || ![195, 197].includes(round.total)
      || !Number.isInteger(round.completed) || round.completed < 0 || round.completed > round.total) {
    throw new Error('Invalid round');
  }
  current = round;
  if (Number.isSafeInteger(round.current_streak) && round.current_streak >= 0) streak = round.current_streak;
  resetAnswer();
  byId('question').textContent = questions[Number(round.reverse)];
  byId('clue').textContent = round.clue;
  const directional = Number.isSafeInteger(round.direction_completed) && Number.isSafeInteger(round.direction_total) && round.direction_total > 0 && round.direction_completed >= 0 && round.direction_completed <= round.direction_total;
  const completed = directional ? round.direction_completed : round.completed;
  const total = directional ? round.direction_total : round.total;
  byId('metrics').textContent = `${completed} / ${total}`;
  byId('metrics').title = `${round.completed} / ${round.total} overall`;
  flip.setReversed(round.reverse);
  byId('capital-progress').max = total;
  byId('capital-progress').value = completed;
  byId('capital-streak-text').textContent = streak + ' in a row';
  byId('capital-streak').hidden = !streak;
  paintFacts('capital-facts', round);
  byId('gate').hidden = true;
}

function gate(message, { guest = false, retry = false, profile = true } = {}) {
  current = null;
  resetAnswer();
  byId('clue').textContent = '';
  paintFacts('capital-facts', null);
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
    if (!['correct', 'wrong', 'skip', 'stale', 'flip', 'flip_unavailable'].includes(status)) throw new Error('Invalid result');
    if (status === 'correct' || status === 'wrong') {
      streak = Number.isSafeInteger(next?.current_streak) && next.current_streak >= 0 ? next.current_streak : status === 'correct' ? streak + 1 : 0;
      if (action === 'guess' && typeof value === 'string' && value.trim()) {
        keyboard.setAnswer(value);
        if (status === 'wrong' && !shouldShowAnswers()) {
          answer.dataset.result = 'wrong';
          verdict.textContent = 'Incorrect';
          await new Promise(resolve => setTimeout(resolve, 500));
        } else {
          await showResult(status, response, value);
        }
      }
    }
    if (status === 'skip' && action !== 'flip') streak = 0;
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
