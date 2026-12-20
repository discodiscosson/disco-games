import { wrongAnswer } from '../shared/quiz-settings.js?v=4';
import { createDiscoRpcClient } from '../shared/disco-rpc.js?v=guestdiag1';
import { createDiscoKeyboard } from '../shared/keyboard.js?v=alwaysdigits1';
import { createFlip } from '../shared/flip.js';
import { guestChallenge } from '../flag-quiz/turnstile.js?v=guestfix2';
import { nameSuggestions } from './answers.js?v=ticket1';

const byId = id => document.getElementById(id);
const api = createDiscoRpcClient();
const questions = ['What is the home stadium?', 'Which club plays here?'];
let suggestions = [() => [], () => []];
let current;
let busy = false;
let streak = 0;
let pendingNext = null;

const keyboard = createDiscoKeyboard(byId('keyboard'), {
  suggest: query => suggestions[Number(current?.reverse ?? false)](query),
  onSubmit: value => advance('guess', value),
  onSkip: () => advance('skip'),
  submitOnSuggestion: true,
  suggestionLimit: 30,
  hideEmptySuggestions: true,
  suggestionMount: byId('suggestion-mount'),
  numbers: true
});
const flip = createFlip(byId('flip'), () => advance('flip'));
const answer = byId('keyboard').querySelector('.disco-answer');
const verdict = document.createElement('span');
verdict.className = 'disco-verdict';
verdict.setAttribute('role', 'status');
answer.append(verdict);
const skip = document.createElement('button');
skip.type = 'button';
skip.className = 'stadium-skip';
skip.textContent = 'Skip';
skip.onclick = () => advance('skip');
answer.append(skip);
const sheet = byId('stadium-result');
sheet.addEventListener('cancel', event => event.preventDefault());
byId('stadium-next').onclick = () => {
  if (!pendingNext) return;
  const resolve = pendingNext;
  pendingNext = null;
  sheet.close();
  resolve();
};

function paintFacts(id, data) {
  const root = byId(id);
  const facts = data?.facts;
  const labels = [facts?.country, facts?.league].filter(value => typeof value === 'string' && value.trim());
  if (Number.isSafeInteger(facts?.capacity) && facts.capacity > 0) labels.push('Capacity: ' + new Intl.NumberFormat('en').format(facts.capacity));
  root.replaceChildren(...labels.map(label => {
    const chip = document.createElement('span');
    chip.textContent = label;
    return chip;
  }));
  root.hidden = !labels.length;
}

function showResult(status, response, guess) {
  const correct = status === 'correct';
  const revealed = correct ? (response.correct_name || response.display_name || response.correct_answer || response.answer || guess) : wrongAnswer(response);
  byId('stadium-result-title').textContent = correct ? 'Correct!' : 'Not quite';
  const best = response.next?.best_streak;
  byId('stadium-result-streak').textContent = (correct ? streak + ' in a row' : 'Streak reset') + (Number.isSafeInteger(best) && best > 0 ? ' · Best ' + best : '');
  byId('stadium-result-clue').textContent = current.clue;
  byId('stadium-result-answer').textContent = typeof revealed === 'string' ? revealed : '';
  paintFacts('stadium-result-facts', response.facts ? response : current);
  const aliases = byId('stadium-result-aliases');
  const names = Array.isArray(response.stadium_aliases) ? response.stadium_aliases.filter(name => typeof name === 'string' && name.trim() && name !== revealed && name !== current.clue) : [];
  aliases.textContent = names.length && (correct || revealed) ? 'Also known as ' + names.join(', ') : '';
  aliases.hidden = !aliases.textContent;
  const own = byId('stadium-result-guess');
  const match = response.guessed_match;
  own.textContent = 'You guessed ' + guess + (revealed && typeof match?.club === 'string' && typeof match?.stadium === 'string' ? '. ' + match.club + ' plays at ' + match.stadium + '.' : '.');
  own.hidden = correct;
  sheet.dataset.result = status;
  byId('stadium-result').showModal();
  byId('stadium-next').focus();
  return new Promise(resolve => { pendingNext = resolve; });
}

function lock(value) {
  busy = value;
  const active = Boolean(current?.round_id);
  byId('keyboard').toggleAttribute('data-pending', value && active);
  keyboard.setEnabled(!value && active, { preserveSuggestions: !value });
  flip.setEnabled(!value && active);
  skip.disabled = value || !active;
  byId('open-filters').disabled = value || !current;
  for (const id of ['guest', 'retry', 'show-all']) byId(id).disabled = value;
}

function clearFeedback() {
  delete answer.dataset.result;
  verdict.textContent = '';
  byId('round-note').textContent = '';
}

function gate(message, { guest = false, retry = false, profile = true, showAll = false } = {}) {
  keyboard.reset();
  clearFeedback();
  byId('clue').textContent = '';
  paintFacts('stadium-facts', null);
  byId('message').textContent = message;
  byId('gate').hidden = false;
  byId('guest').hidden = !guest;
  byId('retry').hidden = !retry;
  byId('profile').hidden = !profile;
  byId('show-all').hidden = !showAll;
}

function showRound(data, note = '') {
  if (typeof data?.reverse !== 'boolean' || data.total !== 202 ||
      !Number.isInteger(data.completed) || data.completed < 0 || data.completed > data.total ||
      !Array.isArray(data.leagues) || data.leagues.length !== 12 ||
      !data.leagues.some(region => region.name === data.league) ||
      (!data.done && (typeof data.round_id !== 'string' || typeof data.clue !== 'string'))) {
    throw new Error('Invalid round');
  }
  current = data;
  if (Number.isSafeInteger(data.current_streak) && data.current_streak >= 0) streak = data.current_streak;
  keyboard.reset();
  clearFeedback();
  byId('question').textContent = questions[Number(data.reverse)];
  byId('clue').textContent = data.clue ?? '';
  byId('metrics').textContent = `${data.completed} / 202 stadiums found`;
  flip.setReversed(data.reverse);
  byId('stadium-progress').value = data.completed;
  const streakEl = byId('stadium-streak');
  streakEl.textContent = streak + ' in a row';
  streakEl.hidden = !streak;
  paintFacts('stadium-facts', data);
  byId('gate').hidden = true;
  if (data.done) {
    gate(data.league === 'All' ? 'All 202 stadiums found!' : `${data.league} complete!`, {
      profile: false, showAll: data.league !== 'All'
    });
  }
  byId('round-note').textContent = note;
}

async function run(action) {
  if (busy) return;
  lock(true);
  try {
    await action();
  } catch {
    current = null;
    gate('Could not connect. Try again to resume your saved round.', { retry: true });
  } finally { lock(false); }
}

function advance(action, value = null) {
  if (busy || !current || (!current.round_id && action !== 'filter')) return;
  return run(async () => {
    clearFeedback();
    if (action === 'guess') keyboard.setAnswer(value);
    else keyboard.reset();
    const response = await api.rpc('stadiums_advance', {
      p_round_id: current.round_id ?? null, p_action: action, p_value: value
    });
    const { status, next } = response;
    if (status === 'shared') {
      if (next.round_id !== current.round_id || next.clue !== current.clue) throw new Error('Invalid shared result');
      showRound(next);
      keyboard.setAnswer(value);
      answer.dataset.result = 'shared';
      verdict.textContent = 'Shared with another team';
      return;
    }
    if (status === 'correct' || status === 'wrong') {
      streak = Number.isSafeInteger(next?.current_streak) && next.current_streak >= 0 ? next.current_streak : status === 'correct' ? streak + 1 : 0;
      if (action === 'guess' && typeof value === 'string' && value.trim()) {
        keyboard.setAnswer(value);
        await showResult(status, response, value);
      }
    } else if (!['skip', 'flip', 'filter', 'stale', 'flip_unavailable'].includes(status)) {
      throw new Error('Invalid result');
    }
    if (status === 'skip') streak = 0;
    showRound(next, status === 'flip_unavailable' ? 'Finish this question or change leagues to flip.' : '');
  });
}

async function connect() {
  streak = 0;
  if (!await api.account()) {
    current = null;
    gate('Sign in or play as a guest to save your progress.', { guest: true });
    return;
  }
  const names = await api.rpc('stadiums_all_names', {});
  if (!Array.isArray(names?.stadiums) || names.stadiums.length !== 196 ||
      !Array.isArray(names?.clubs) || names.clubs.length !== 202) throw new Error('Names unavailable');
  suggestions = [nameSuggestions(names.stadiums), nameSuggestions(names.clubs)];
  showRound(await api.rpc('stadiums_start', {}));
}

const challenge = byId('guest-check');
byId('cancel').onclick = () => challenge.close();
byId('retry').onclick = () => void run(connect);
byId('guest').onclick = () => void run(async () => {
  try {
    if (!await api.account()) {
      const token = await guestChallenge(challenge, byId('guest-turnstile-widget'));
      await api.createGuest(token);
    }
  } catch (error) {
    let recovered = false;
    try { recovered = Boolean(await api.account()); } catch {}
    if (!recovered) {
      const code = error?.diagnostic;
      const safe = typeof code === 'string' && /^(?:turnstile|signup|guest-session)-[a-z0-9_-]{1,80}$/.test(code)
        ? code : 'guest-account-check';
      const text = safe === 'turnstile-cancelled' ? 'Guest verification cancelled.' :
        'Guest verification could not be completed. Try again. (' + safe + ')';
      gate(text, { guest: true, retry: true });
      return;
    }
  }
  await connect();
});

const filters = byId('filters');
byId('open-filters').onclick = () => {
  const list = byId('leagues');
  list.querySelectorAll('label').forEach(label => label.remove());
  for (const region of current.leagues) {
    const label = document.createElement('label');
    const radio = document.createElement('input');
    const counter = document.createElement('small');
    radio.type = 'radio';
    radio.name = 'league';
    radio.value = region.name;
    radio.checked = current.league === region.name;
    counter.textContent = `${region.completed}/${region.total}`;
    label.append(radio, region.name, counter);
    list.append(label);
  }
  filters.showModal();
};
function setLeague(value) {
  if (filters.open) filters.close();
  if (value && value !== current?.league) void advance('filter', value);
}
byId('apply-filters').onclick = () => setLeague(byId('leagues').querySelector('input:checked')?.value);
byId('reset-filters').onclick = () => {
  const all = byId('leagues').querySelector('input[value="All"]');
  if (all) all.checked = true;
};
byId('show-all').onclick = () => setLeague('All');

void run(connect);
