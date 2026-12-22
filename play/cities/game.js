import { wrongAnswer, shouldShowAnswers } from '../shared/quiz-settings.js?v=5';
import { createDiscoRpcClient } from '../shared/disco-rpc.js?v=guestdiag1';
import { createDiscoKeyboard } from '../shared/keyboard.js?v=scrollall1';
import { createSuggestions } from '../shared/suggestions.js';
import { guestChallenge } from '../flag-quiz/turnstile.js?v=guestfix2';

const $ = id => document.getElementById(id);
const api = createDiscoRpcClient();
const total = 1000;
const fmt = new Intl.NumberFormat('en');
let current = null, busy = false, ready = false, suggest = () => [];
let pendingNext = null;
const keyboard = createDiscoKeyboard($('keyboard'), {
  suggest: query => suggest(query), onSubmit: value => advance(value), onSkip: () => advance(null),
  submitOnSuggestion: true, suggestionLimit: 3, scrollAllSuggestions: true,
  hideEmptySuggestions: true, suggestionMount: $('suggestion-mount'), placeholder: 'Country name…'
});
const answer = $('keyboard').querySelector('.disco-answer');
const verdict = document.createElement('span');
verdict.className = 'disco-verdict';
verdict.setAttribute('role','status');
answer.append(verdict);
const skip = document.createElement('button');
skip.type = 'button'; skip.className = 'stadium-skip'; skip.textContent = 'Skip';
skip.onclick = () => advance(null); answer.append(skip);
const sheet = $('stadium-result');
sheet.addEventListener('cancel', e => e.preventDefault());
$('stadium-next').onclick = () => {
  if (!pendingNext) return;
  const resolve = pendingNext; pendingNext = null; sheet.close(); resolve();
};
function reset() {
  keyboard.reset(); delete answer.dataset.result; verdict.textContent = '';
}
function setProgress(data) {
  if (data?.total !== total || !Number.isInteger(data.completed) || data.completed < 0 ||
      data.completed > total || !Number.isInteger(data.current_streak) || data.current_streak < 0 ||
      !Number.isInteger(data.best_streak) || data.best_streak < data.current_streak) throw Error('Invalid progress');
  $('metrics').textContent = data.completed + ' / ' + total;
  $('stadium-progress').value = data.completed;
  $('stadium-streak').hidden = !data.current_streak;
  $('stadium-streak-text').textContent = data.current_streak + ' in a row';
}
function gate(message, actions = []) {
  current = null; reset();
  $('clue').textContent = ''; $('clue').hidden = true; $('stadium-facts').hidden = true;
  $('gate').hidden = false; $('message').textContent = message;
  for (const id of ['profile','guest','retry']) $(id).hidden = !actions.includes(id);
}
function showRound(data) {
  setProgress(data); reset();
  if (data.status === 'complete' && data.completed === total) {
    gate('All 1,000 cities found!'); return;
  }
  if (data.status !== 'play' || typeof data.round_id !== 'string' ||
      typeof data.clue !== 'string' || !data.clue.trim() ||
      !Number.isSafeInteger(data.population) || data.population <= 0 ||
      'country' in data || 'country_code' in data || 'answer' in data || 'correct_name' in data) throw Error('Invalid round');
  current = data;
  $('clue').hidden = false; $('clue').textContent = data.clue;
  $('population').textContent = 'Population: ~' + fmt.format(data.population);
  $('stadium-facts').hidden = false; $('gate').hidden = true;
}
async function run(action) {
  if (busy) return;
  busy = true; keyboard.setEnabled(false); skip.disabled = true;
  for (const id of ['guest','retry','open-filters']) $(id).disabled = true;
  try { await action(); } catch {
    gate('Could not connect. Try again to resume your saved round.', ['retry','profile']);
  } finally {
    busy = false; keyboard.setEnabled(Boolean(current)); skip.disabled = !current;
    $('guest').disabled = $('retry').disabled = false; $('open-filters').disabled = !ready;
  }
}
function result(data, guess, round) {
  const correct = data.status === 'correct';
  $('stadium-result-title').textContent = correct ? 'Correct!' : 'Not quite';
  $('stadium-result-streak').textContent = (correct ? data.current_streak + ' in a row' : 'Streak reset') + ' · Best ' + data.best_streak;
  $('stadium-result-clue').textContent = round.clue;
  $('stadium-result-answer').textContent = correct ? data.correct_name || guess : wrongAnswer(data);
  const facts = $('stadium-result-facts'), population = document.createElement('span');
  population.textContent = 'Population: ~' + fmt.format(round.population);
  facts.replaceChildren(population); facts.hidden = false;
  $('stadium-result-guess').textContent = 'You guessed ' + guess + '.';
  $('stadium-result-guess').hidden = correct;
  sheet.dataset.result = data.status; sheet.showModal(); $('stadium-next').focus();
  return new Promise(resolve => { pendingNext = resolve; });
}
function advance(value) {
  if (busy || !current) return;
  const round = current;
  return run(async () => {
    current = null;
    const reveal = shouldShowAnswers();
    const response = await api.rpc('disco_cities_guess', { p_round: round.round_id, p_guess: value, p_reveal: reveal });
    if (response.status === 'stale') return showRound(await api.rpc('disco_cities_start', {}));
    if (!['correct','wrong','skip'].includes(response.status)) throw Error('Invalid assessment');
    setProgress(response);
    if (response.status !== 'skip') {
      keyboard.setAnswer(value ?? '');
      if (response.status === 'wrong' && !reveal) {
        answer.dataset.result = 'wrong'; verdict.textContent = 'Incorrect';
        await new Promise(resolve => setTimeout(resolve, 500));
      } else await result(response, value, round);
    }
    showRound(await api.rpc('disco_cities_start', {}));
  });
}
async function connect() {
  ready = false;
  if (!await api.account()) {
    gate('Sign in or play as a guest to save your progress.', ['profile','guest']); return;
  }
  const names = await api.rpc('disco_cities_names', {});
  if (!Array.isArray(names) || names.length !== 174 || names.some(n => typeof n !== 'string' || !n.trim())) throw Error('Invalid country catalogue');
  suggest = createSuggestions(names); ready = true;
  showRound(await api.rpc('disco_cities_start', {}));
}
const challenge = $('guest-check');
$('cancel').onclick = () => challenge.close();
$('retry').onclick = () => void run(connect);
$('guest').onclick = () => void run(async () => {
  try {
    if (!await api.account()) await api.createGuest(await guestChallenge(challenge, $('guest-turnstile-widget')));
  } catch {
    if (!await api.account()) { gate('Could not verify this guest. Try again.', ['profile','guest']); return; }
  }
  await connect();
});
$('open-filters').onclick = () => $('filters').showModal();
void run(connect);
