import { createDiscoRpcClient } from '../disco-rpc.js?v=1';
import { guestChallenge } from '../../flag-quiz/turnstile.js';
import { shouldShowAnswers } from '../quiz-settings.js?v=vocabulary1';

const copy = {
  what: {
    progress: (n, total) => `Words found ${n} / ${total}`,
    streak: 'Streak', best: 'Best run',
    guest: 'Sign in or play as a guest to save your progress.',
    retry: 'Could not connect. Try again to resume.',
    captcha: 'Guest verification did not finish. Try again.',
    correct: 'Correct', wrong: 'Incorrect', complete: 'All words found!'
  },
  va: {
    progress: (n, total) => `Ord hittade ${n} / ${total}`,
    streak: 'Svit', best: 'Bästa svit',
    guest: 'Logga in eller spela som gäst för att spara dina framsteg.',
    retry: 'Anslutningen misslyckades. Försök igen för att fortsätta.',
    captcha: 'Gästverifieringen slutfördes inte. Försök igen.',
    correct: 'Rätt', wrong: 'Fel', complete: 'Alla ord hittade!'
  }
};
const game = document.querySelector('.vocabulary').dataset.game;
const strings = copy[game];
const byId = id => document.getElementById(id);
const api = createDiscoRpcClient();
let busy = false;
let current;
const letters = 'ABCDE';
const buttons = [...letters].map((letter, index) => {
  const button = document.createElement('button');
  const label = document.createElement('span');
  const meaning = document.createElement('span');
  button.type = 'button';
  button.className = 'choice';
  label.className = 'choice-letter';
  label.textContent = letter;
  button.append(label, meaning);
  button.onclick = () => submit(index);
  byId('answers').append(button);
  return button;
});

function lock(next) {
  busy = next;
  for (const button of buttons) button.setAttribute('aria-disabled', String(next));
  for (const id of ['skip', 'guest', 'retry', 'open-settings']) byId(id).disabled = next;
}

function gate(message, { guest = false, retry = false, profile = true } = {}) {
  current = null;
  byId('choices').hidden = byId('word').hidden = true;
  byId('gate').hidden = false;
  byId('message').textContent = message;
  byId('feedback').textContent = '';
  byId('profile').hidden = !profile;
  byId('guest').hidden = !guest;
  byId('retry').hidden = !retry;
}

function display(round) {
  if (!Number.isInteger(round?.total) || round.total < 1 || !Number.isInteger(round.completed) ||
      round.completed < 0 || round.completed > round.total) throw Error('Invalid progress');
  const progress = [strings.progress(round.completed, round.total)];
  if (Number.isSafeInteger(round.current_streak) && Number.isSafeInteger(round.best_streak) &&
      round.current_streak >= 0 && round.best_streak >= round.current_streak) {
    progress.push(strings.streak + ' ' + round.current_streak, strings.best + ' ' + round.best_streak);
  }
  byId('metrics').replaceChildren(...progress.map(value => {
    const stat = document.createElement('span');
    stat.textContent = value;
    return stat;
  }));
  if (round.done) {
    gate(strings.complete, { profile: false });
    return;
  }
  if (typeof round.round_id !== 'string' || typeof round.word !== 'string' ||
      !Array.isArray(round.options) || round.options.length !== 5 ||
      !round.options.every(option => typeof option === 'string') ||
      new Set(round.options).size !== 5) throw Error('Invalid question');
  current = round;
  byId('gate').hidden = true;
  byId('word').hidden = byId('choices').hidden = false;
  byId('word').textContent = round.word;
  byId('feedback').textContent = '';
  buttons.forEach((button, index) => {
    delete button.dataset.result;
    button.lastElementChild.textContent = round.options[index];
  });
}

async function run(action) {
  if (busy) return;
  lock(true);
  try { await action(); }
  catch { gate(strings.retry, { retry: true }); }
  finally { lock(false); }
}

function submit(index) {
  if (!current || busy || document.querySelector('dialog[open]')) return;
  return run(async () => {
    const reveal = shouldShowAnswers();
    const result = await api.rpc('vocab_advance', {
      p_game: game, p_round_id: current.round_id, p_choice: index, p_reveal: reveal
    });
    if (result.status === 'correct' || result.status === 'wrong') {
      buttons[index].dataset.result = result.status;
      const correctButton = result.status === 'wrong' && reveal && Number.isInteger(result.correct_index)
        ? buttons[result.correct_index] : null;
      if (correctButton) correctButton.dataset.result = 'correct';
      byId('feedback').textContent = correctButton
        ? strings.wrong + ' · ' + correctButton.lastElementChild.textContent : strings[result.status];
      await new Promise(resolve => setTimeout(resolve, result.status === 'wrong' && reveal ? 1400 : 500));
    } else if (!['skip', 'stale'].includes(result.status)) throw Error('Invalid answer status');
    display(result.next);
  });
}

async function connect() {
  if (!await api.account()) {
    gate(strings.guest, { guest: true });
    return;
  }
  display(await api.rpc('vocab_start', { p_game: game }));
}

byId('retry').onclick = () => void run(connect);
byId('skip').onclick = () => void submit(null);
byId('cancel-guest').onclick = () => byId('guest-check').close();
byId('guest').onclick = () => void run(async () => {
  try {
    if (!await api.account()) {
      await api.createGuest(await guestChallenge(byId('guest-check'), byId('turnstile')));
    }
  } catch {
    if (!await api.account()) {
      gate(strings.captcha, { guest: true });
      return;
    }
  }
  await connect();
});

document.addEventListener('keydown', event => {
  if (!current || event.defaultPrevented || event.isComposing ||
      event.ctrlKey || event.altKey || event.metaKey || document.querySelector('dialog[open]')) return;
  const key = event.key.toUpperCase();
  if (key === 'ENTER') {
    // Preserve native activation for keyboard-focused navigation and editable controls.
    if (event.target?.closest?.('input, textarea, select, [contenteditable="true"], .game-header a:focus-visible, .game-header button:focus-visible')) return;
    event.preventDefault();
    if (!busy && !event.repeat) void submit(null);
    return;
  }
  if (busy || event.repeat || !/^[A-E1-5]$/.test(key)) return;
  event.preventDefault();
  void submit(/[1-5]/.test(key) ? Number(key) - 1 : letters.indexOf(key));
});

void run(connect);
