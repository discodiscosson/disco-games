import { createDiscoRpcClient } from '../disco-rpc.js?v=1';
import { guestChallenge } from '../../flag-quiz/turnstile.js';
import { shouldShowAnswers } from '../quiz-settings.js?v=vocabulary1';

const copy = {
  what: {
    progress: (n, total) => `${n} / ${total}`,
    streak: "in a row", best: 'Best run',
    guest: 'Sign in or play as a guest to save your progress.',
    retry: 'Could not connect. Try again to resume.',
    captcha: 'Guest verification did not finish. Try again.',
    correct:'Spot on!', wrong:'Not quite', skip:'Here’s the answer',
    choice:'You picked', right:'Correct answer', belongs:'Definition of',
    parts:{a:'adjective',n:'noun',v:'verb'}, complete: 'All words found!'
  },
  va: {
    progress: (n, total) => `${n} / ${total}`,
    streak: "i rad", best: 'Bästa svit',
    guest: 'Logga in eller spela som gäst för att spara dina framsteg.',
    retry: 'Anslutningen misslyckades. Försök igen för att fortsätta.',
    captcha: 'Gästverifieringen slutfördes inte. Försök igen.',
    correct:'Helt rätt!', wrong:'Inte riktigt', skip:'Här är svaret',
    choice:'Du valde', right:'Rätt svar', belongs:'Betydelse för',
    parts:{a:'adjektiv',n:'substantiv',v:'verb'}, complete: 'Alla ord hittade!'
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
  for (const button of buttons) button.setAttribute('aria-disabled', String(next || !current));
  for (const id of ['skip', 'guest', 'retry', 'open-settings']) byId(id).disabled = next;
}

function gate(message, { guest = false, retry = false, profile = true } = {}) {
  current = null;
  for(const id of ['part','extras','example']) byId(id).hidden=true;
  byId('choices').hidden = byId('word').hidden = true;
  byId('gate').hidden = false;
  byId('message').textContent = message;
  byId('feedback').textContent = '';
  byId('profile').hidden = !profile;
  byId('guest').hidden = !guest;
  byId('retry').hidden = !retry;
}

function progress(round) {
  if (!Number.isInteger(round?.total) || round.total < 1 || !Number.isInteger(round.completed) ||
      round.completed < 0 || round.completed > round.total) throw Error('Invalid progress');
  const progress = [strings.progress(round.completed, round.total)];
  if (Number.isSafeInteger(round.current_streak) && Number.isSafeInteger(round.best_streak) &&
      round.current_streak >= 0 && round.best_streak >= round.current_streak) {
    progress.push(round.current_streak + " " + strings.streak, strings.best + ' ' + round.best_streak);
  }
  byId('metrics').replaceChildren(...progress.map(value => {
    const stat = document.createElement('span');
    stat.textContent = value;
    return stat;
  }));
  byId('progress').hidden = false;
  byId('progress').max = round.total;
  byId('progress').value = round.completed;
}

function display(round) {
  progress(round);
  if (round.done) {
    gate(strings.complete, { profile: false });
    return;
  }
  if (typeof round.round_id !== 'string' || typeof round.word !== 'string' ||
      !Array.isArray(round.options) || round.options.length !== 5 ||
      !round.options.every(option => typeof option === 'string') ||
      new Set(round.options).size !== 5) throw Error('Invalid question');
  current = round;
  byId('word').tabIndex = byId('message').tabIndex = -1;
  byId('skip').hidden = false;
  byId('review').hidden = byId('example').hidden = true;
  byId('hint').disabled = false;
  byId('part').textContent = strings.parts[round.part] || '';
  byId('part').hidden = !strings.parts[round.part];
  byId('extras').hidden = !round.topic && !round.example;
  byId('topic').hidden = !round.topic;
  byId('topic').textContent = round.topic || '';
  byId('example').textContent = round.example || '';
  byId('hint').hidden = !round.example;
  byId('hint').setAttribute('aria-expanded','false');
  byId('word').classList.toggle('long',round.word.length>12);
  byId('gate').hidden = true;
  byId('word').hidden = byId('choices').hidden = false;
  byId('word').textContent = round.word;
  byId('feedback').textContent = '';
  buttons.forEach((button, index) => {
    button.firstElementChild.textContent = letters[index];
    button.setAttribute('aria-disabled','false');
    button.removeAttribute('aria-label');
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

const sheet = byId('result');
let pending;
function showResult() {
  sheet.showModal();
  byId('result-body').scrollTop = 0;
  byId('next').focus({preventScroll:true});
}
byId('close').onclick = () => sheet.close();
byId('review').onclick = showResult;
sheet.onclose = () => { if (pending) byId('review').focus(); };
byId('next').onclick = () => {
  if (!pending) return;
  const round = pending;
  pending = null;
  sheet.close();
  display(round);
  (round.done ? byId('message') : byId('word')).focus({preventScroll:true});
  window.scrollTo(0,0);
};
byId('hint').onclick = () => {
  if (!current) return;
  const visible = byId('example').hidden;
  byId('hint').setAttribute('aria-expanded',String(visible));
  byId('example').hidden = !visible;
};

function mark(index, correct) {
  const button = buttons[index];
  button.dataset.result = correct ? 'correct' : 'wrong';
  button.firstElementChild.textContent = correct ? '✓' : '×';
  button.setAttribute('aria-label', (correct ? strings.right : strings.choice) + ' ' + button.lastElementChild.textContent);
}

function submit(index) {
  if (!current || busy || document.querySelector('dialog[open]')) return;
  return run(async () => {
    const round = current;
    const result = await api.rpc('vocab_answer_v2', {
      p_game: game, p_round_id: round.round_id, p_choice: index
    });
    if (result.status === 'stale') return display(result.next);
    const correct = result.status === 'correct';
    const key = result.correct_index;
    if (!['correct','skip','wrong'].includes(result.status) || !Number.isInteger(key) ||
        key < 0 || key > 4 || correct !== (index === key)) throw Error('Invalid grade');
    progress(result.next);
    current = null;
    pending = result.next;
    byId('hint').disabled = true;
    byId('review').hidden = false;
    byId('skip').hidden = true;
    byId('outcome').textContent = strings[result.status];
    byId('earned').hidden = !(correct && result.earned === true);
    byId('standings').textContent = [...byId('metrics').children].map(el=>el.textContent).join(' · ');
    byId('picked').hidden = result.status !== 'wrong';
    byId('picked').textContent = '';
    if (result.status === 'wrong') {
      mark(index,false);
      byId('picked').textContent = strings.choice + ' “' + round.options[index] + '”';
    }
    const show = () => {
      mark(key,true);
      byId('term').textContent = [round.word, strings.parts[round.part]].filter(Boolean).join(' · ');
      byId('definition').textContent = round.options[key];
      byId('usage').textContent = round.example || '';
      if (result.status === 'wrong' && result.picked_word) {
        byId('picked').append(document.createElement('br'),strings.belongs + ' ' + result.picked_word);
      }
      byId('reveal').hidden = true;
      byId('solution').hidden = false;
    };
    byId('solution').hidden = true;
    byId('reveal').hidden = false;
    byId('reveal').onclick = show;
    if (correct || shouldShowAnswers()) show();
    showResult();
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
    if (event.target?.closest?.('input, textarea, select, [contenteditable="true"], .game-header a:focus-visible, button:focus-visible')) return;
    event.preventDefault();
    if (!busy && !event.repeat) void submit(null);
    return;
  }
  if (busy || event.repeat || !/^[A-E1-5]$/.test(key)) return;
  event.preventDefault();
  void submit(/[1-5]/.test(key) ? Number(key) - 1 : letters.indexOf(key));
});

void run(connect);
