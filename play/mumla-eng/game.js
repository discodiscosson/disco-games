import { api, guestControls, validateSession, playAsGuest } from './api.js?v=parity1';

const byId = id => document.getElementById(id);
const panel = byId('panel');
const settingsDialog = byId('mumla-settings');
byId('open-settings').addEventListener('click', () => {
  byId('settings-dark-mode').checked = document.documentElement.dataset.theme === 'dark';
  settingsDialog.showModal();
});
byId('cancel-settings').addEventListener('click', () => settingsDialog.close());
byId('close-settings').addEventListener('click', () => {
  window.setDiscoTheme(byId('settings-dark-mode').checked ? 'dark' : 'light');
  settingsDialog.close();
});
const content = byId('panel-content');
const feedback = byId('feedback');
const board = byId('board');
const tileStates = { hit: 'correct position', near: 'wrong position', miss: 'not in word' };
const priority = { miss: 1, near: 2, hit: 3 };
let play;
let guess = '';
let busy = false;

function el(tag, value) {
  const node = document.createElement(tag);
  if (value !== undefined) node.textContent = value;
  return node;
}

const tiles = Array.from({ length: 30 }, () => {
  const tile = el('div');
  tile.className = 'tile';
  board.append(tile);
  return tile;
});
const keys = new Map();

for (const row of [[...'QWERTYUIOP'], [...'ASDFGHJKL'], ['Enter', ...'ZXCVBNM', 'Backspace']]) {
  const line = el('div');
  line.className = 'disco-key-row';
  for (const key of row) {
    const button = el('button', key === 'Backspace' ? '⌫' : key === 'Enter' ? 'ENTER' : key);
    button.type = 'button';
    if (key === 'Enter') button.className = 'disco-enter';
    if (key === 'Backspace') button.setAttribute('aria-label','Delete');
    button.addEventListener('click', event => {
      if (event.detail > 0) button.blur();
      press(key);
    });
    keys.set(key, button);
    line.append(button);
  }
  byId('keyboard').append(line);
}

function render() {
  byId('flip').disabled = busy;
  const colors = new Map();
  for (let i=0; i<30; i++) {
    const row = Math.floor(i/5);
    const col = i%5;
    const value = (play.guesses[row] ?? (row === play.guesses.length ? guess : ''))[col] ?? '';
    const score = play.results[row]?.[col];
    const tile = tiles[i];
    tile.textContent = value.toUpperCase();
    tile.classList.toggle('has-letter', Boolean(value));
    tile.dataset.score = score ?? '';
    if (score) {
      tile.setAttribute('aria-label', value.toUpperCase()+', '+tileStates[score]);
      const key = value.toUpperCase();
      if (priority[score] > (priority[colors.get(key)] ?? 0)) colors.set(key, score);
    } else tile.removeAttribute('aria-label');
  }
  for (const [key, button] of keys) {
    button.dataset.score = colors.get(key) ?? '';
    button.disabled = busy || play.done;
  }
  byId('word-details').hidden = !play.done;
}

async function flipRow(row, scores) {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  await Promise.all(scores.map(async (score, column) => {
    const tile = tiles[row * 5 + column];
    if (reducedMotion) {
      tile.dataset.score = score;
      return;
    }
    await new Promise(resolve => setTimeout(resolve, column * 250));
    await tile.animate(
      [{ transform: 'rotateX(0deg)' }, { transform: 'rotateX(90deg)' }],
      { duration: 250, easing: 'ease-in', fill: 'forwards' }
    ).finished.then(animation => {
      tile.dataset.score = score;
      animation.cancel();
    });
    await tile.animate(
      [{ transform: 'rotateX(-90deg)' }, { transform: 'rotateX(0deg)' }],
      { duration: 250, easing: 'ease-out' }
    ).finished;
  }));
}

function finishedMessage(play) {
  if (!play.won) return 'Out of guesses! A new word awaits tomorrow.';
  const attempts = play.guesses.length;
  const messages = [
    'Incredible! Got it on the first try!',
    'Impressive! Only two tries!',
    'Brilliant! Got it in three tries!',
    'Nice work! You got it in four tries!',
    'Great effort! Got it on your fifth try!',
    'Phew! Just made it on the sixth try!'
  ];
  return messages[attempts - 1] ?? 'Well done! You solved today\'s word!';
}

async function press(key) {
  if (busy || !play || play.done || panel.open || settingsDialog.open) return;
  let justWon = false;
  if (key === 'Backspace') guess = guess.slice(0,-1);
  else if (key === 'Enter') {
    if (guess.length !== 5) { feedback.textContent = 'Enter five letters.'; return; }
    busy = true;
    render();
    try {
      const row = play.guesses.length;
      const response = await api.guess(guess);
      // A failed or interrupted animation must not prevent restoring the saved result.
      if (response.status !== 'closed') {
        try { await flipRow(row, response.result); } catch { /* render() restores the final row */ }
      }
      guess = '';
      play = await api.myPlay();
      justWon = response.status !== 'closed' && Boolean(play.done && play.won);
      feedback.textContent = play.done ? finishedMessage(play) : '';
    } catch (error) { feedback.textContent = error.code === 'invalid_word' ? 'Not in the word list.'
      : error.code === 'day_changed' ? 'A new word is available. Reload to play.'
      : 'Could not save your guess. Please try again.'; }
    finally { busy = false; }
  } else if (guess.length < 5) guess += key.toLocaleLowerCase('en-US');
  render();
  if (justWon) showWordDetails();
}

document.addEventListener('keydown', event => {
  if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing || panel.open || settingsDialog.open) return;
  if (event.key === 'Enter' && event.target.closest('button,a')) return;
  const key = event.key.length === 1 ? event.key.toLocaleUpperCase('en-US') : event.key;
  if (!keys.has(key)) return;
  event.preventDefault();
  if (event.key !== 'Enter' || !event.repeat) press(key);
});

let panelRevision = 0;
async function show(title, loader, renderBody) {
  const revision = ++panelRevision;
  panel.classList.toggle('word-details-panel', title === 'Learn the word');
  byId('panel-title').textContent = title;
  content.replaceChildren(el('p','Loading…'));
  if (!panel.open) panel.showModal();
  try {
    const data = await loader();
    if (panel.open && panelRevision === revision) content.replaceChildren(renderBody(data));
  } catch {
    if (panel.open && panelRevision === revision) content.replaceChildren(el('p','Could not load the word details.'));
  }
}

byId('close-panel').addEventListener('click', () => panel.close());
const challenge = byId('guest-check');
byId('cancel-guest').addEventListener('click', () => challenge.close());
const welcome = byId('welcome');
const welcomeFeedback = byId('welcome-feedback');
const welcomeGuest = byId('welcome-guest');

async function startGuest(button, dialog) {
  button.disabled = true;
  welcomeFeedback.hidden = true;
  dialog.close();
  try {
    await playAsGuest(challenge, byId('guest-widget'));
    location.reload();
  } catch {
    const message = 'Guest verification failed. Please try again.';
    if (dialog === welcome) {
      welcomeFeedback.textContent = message;
      welcomeFeedback.hidden = false;
      welcome.showModal();
    } else feedback.textContent = message;
  } finally {
    button.disabled = false;
  }
}
welcomeGuest.addEventListener('click', () => startGuest(welcomeGuest, welcome));

// Word information is provided by the server only after the round ends.
function renderWordDetails(word) {
  if (!word || typeof word.word !== 'string') throw Error('Word details unavailable');
  const section = el('section');
  section.className = 'word-details-card';
  const heading = el('div');
  heading.className = 'word-details-heading';
  heading.append(el('h3', word.word.toUpperCase()));
  if (word.word_class) {
    const cls = el('span', word.word_class[0].toUpperCase()+word.word_class.slice(1));
    cls.className = 'word-class';
    heading.append(cls);
  }
  section.append(heading);
  if (word.definition) {
    const p = el('p', word.definition);
    p.className = 'word-explanation';
    section.append(p);
  }
  const forms = Array.isArray(word.forms) ? word.forms.filter(f=>f && typeof f.label==='string' && typeof f.value==='string') : [];
  if (forms.length) {
    section.append(el('h4','Word forms'));
    const dl = el('dl');
    dl.className = 'word-forms';
    for (const form of forms) {
      const row = el('div');
      row.append(el('dt',form.label),el('dd',form.value));
      dl.append(row);
    }
    section.append(dl);
  }
  if (word.example) {
    section.append(el('h4','Example sentence'));
    const example = el('p');
    example.className = 'word-example';
    const known = new Set([word.word,...forms.map(f=>f.value)].map(f=>f.toLowerCase()));
    for (const token of String(word.example).split(/([\p{L}]+)/u)) {
      if (known.has(token.toLowerCase())) example.append(el('strong',token));
      else example.append(document.createTextNode(token));
    }
    section.append(example);
  }
  return section;
}
function showWordDetails() {
  if (!play?.done) return;
  return show('Learn the word', api.wordDetails, renderWordDetails);
}
byId('word-details').addEventListener('click', showWordDetails);

try {
  if (guestControls && !await validateSession()) {
    feedback.textContent = 'Reload to play as a guest or sign in.';
    for (const button of keys.values()) button.disabled = true;
    welcome.showModal();
  } else {
  const puzzle = await api.puzzle();
  play = await api.myPlay();
  byId('round-description').textContent = puzzle.label;
  feedback.textContent = play.done ? finishedMessage(play) : 'Five letters · Six tries';
  render();
  }
} catch {
  feedback.textContent = 'Could not open Mumla. Reload and try again.';
  for (const button of keys.values()) button.disabled = true;
}
