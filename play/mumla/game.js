import { daily } from '../mumla/daily.js?v=1';
import { api, guestControls, validateSession, playAsGuest, pilot, pilotAccountId } from './api.js?v=result1-errors1';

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
const round = daily(api, renderWordDetails);
const feedback = byId('feedback');
const board = byId('board');
const tileStates = { hit: 'rätt position', near: 'fel position', miss: 'finns inte' };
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

for (const row of [[...'QWERTYUIOPÅ'], [...'ASDFGHJKLÖÄ'], ['Enter', ...'ZXCVBNM', 'Backspace']]) {
  const line = el('div');
  line.className = 'disco-key-row';
  for (const key of row) {
    const button = el('button', key === 'Backspace' ? '⌫' : key === 'Enter' ? 'ENTER' : key);
    button.type = 'button';
    if (key === 'Enter') button.className = 'disco-enter';
    if (key === 'Backspace') button.setAttribute('aria-label','Radera');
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
    tile.classList.toggle('active', !play.done && row === play.guesses.length);
    tile.setAttribute('role', 'img');
    tile.setAttribute('aria-label', round.tileLabel(row, col, value, tileStates[score]));
    tile.classList.toggle('has-letter', Boolean(value));
    tile.dataset.score = score ?? '';
    if (score) {
      const key = value.toUpperCase();
      if (priority[score] > (priority[colors.get(key)] ?? 0)) colors.set(key, score);
    }
  }
  for (const [key, button] of keys) {
    button.dataset.score = colors.get(key) ?? '';
    button.disabled = busy || play.done;
  }
  round.update(play);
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

async function press(key) {
  if (byId('keyboard').inert || busy || !play || play.done || panel.open || settingsDialog.open) return;
  round.clearError();
  if (key === 'Backspace') guess = guess.slice(0,-1);
  else if (key === 'Enter') {
    if (guess.length !== 5) { feedback.textContent = 'Skriv fem bokstäver.'; return; }
    busy = true;
    render();
    try {
      const saved = await round.submit(play, guess, flipRow);
      if (saved) {
        play = saved;
        guess = '';
        feedback.textContent = '';
      }
    }
    finally { busy = false; }
  } else if (guess.length < 5) guess += key.toLocaleLowerCase('sv-SE');
  render();
  if (play.done) round.open();
}

document.addEventListener('keydown', event => {
  if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing || panel.open || settingsDialog.open) return;
  if (event.key === 'Enter' && event.target.closest('button,a')) return;
  const key = event.key.length === 1 ? event.key.toLocaleUpperCase('sv-SE') : event.key;
  if (!keys.has(key)) return;
  event.preventDefault();
  if (event.key !== 'Enter' || !event.repeat) press(key);
});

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
    const message = 'Gästen kunde inte verifieras. Försök igen.';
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

// Grammar labels from Mumla 1.0; only render information returned by the server.
const FORM_LABELS = {
  'n-en': ['Obestämd form singular', 'Bestämd form singular', 'Obestämd form plural', 'Bestämd form plural'],
  'n-ett': ['Obestämd form singular', 'Bestämd form singular', 'Obestämd form plural', 'Bestämd form plural'],
  'n-pl': ['Obestämd form singular', 'Bestämd form singular', 'Obestämd form plural', 'Bestämd form plural'],
  v: ['Infinitiv', 'Presens', 'Preteritum', 'Supinum', 'Imperativ'],
  adj: ['Grundform (en)', 'Neutrum (ett)', 'Plural och bestämd form', 'Komparativ', 'Superlativ'],
  adv: ['Grundform', 'Komparativ', 'Superlativ']
};
const CLASS_LABEL = {
  'n-en': 'Substantiv, en-ord', 'n-ett': 'Substantiv, ett-ord',
  'n-pl': 'Substantiv, används oftast i plural', v: 'Verb', adj: 'Adjektiv', adv: 'Adverb'
};
function renderWordDetails(word) {
  const section = el('section');
  section.className = 'word-details-card';
  const heading = el('div');
  heading.className = 'word-details-heading';
  heading.append(el('h3', String(word.word || '').toLocaleUpperCase('sv-SE')));
  const rawClass = typeof word.word_class === 'string' ? word.word_class.trim() : '';
  const wordClass = Object.hasOwn(CLASS_LABEL, rawClass) ? CLASS_LABEL[rawClass] : rawClass;
  if (wordClass) {
    const cls = el('span', wordClass);
    cls.className = 'word-class';
    heading.append(cls);
  }
  section.append(heading);
  if (word.forklaring_sv) {
    const explanation = el('p', word.forklaring_sv);
    explanation.className = 'word-explanation';
    section.append(explanation);
  }
  if (word.gloss_en) {
    const gloss = el('p');
    gloss.className = 'word-gloss';
    gloss.append(el('strong', 'Engelska: '), document.createTextNode(word.gloss_en));
    section.append(gloss);
  }
  const forms = Array.isArray(word.forms) ? word.forms : [];
  const labels = Object.hasOwn(FORM_LABELS, rawClass) ? FORM_LABELS[rawClass] : [];
  const rows = forms.map((form, index) => {
    if (typeof form !== 'string' || !form.trim() || form.trim() === '-') return null;
    const prefix = index === 0 && rawClass === 'n-en' ? 'en ' : index === 0 && rawClass === 'n-ett' ? 'ett ' : '';
    return [labels[index] || '', prefix && !form.startsWith(prefix) ? prefix + form : form];
  }).filter(Boolean);
  if (rows.length) {
    section.append(el('h4', 'Böjningar'));
    const dl = el('dl');
    dl.className = 'word-forms';
    for (const [label, value] of rows) {
      const row = el('div');
      row.append(el('dt', label || 'Form'), el('dd', value));
      dl.append(row);
    }
    section.append(dl);
  }
  if (word.example) {
    section.append(el('h4', 'Exempelmening'));
    const example = el('p');
    example.className = 'word-example';
    const known = new Set([word.word, ...forms].filter(f => typeof f === 'string' && f !== '-').map(f => f.toLocaleLowerCase('sv-SE')));
    for (const token of String(word.example).split(/([\p{L}]+)/u)) {
      if (known.has(token.toLocaleLowerCase('sv-SE'))) example.append(el('strong', token));
      else example.append(document.createTextNode(token));
    }
    section.append(example);
  }
  return section;
}
try {
  if (guestControls && !await validateSession()) {
    feedback.textContent = 'Ladda om sidan för att spela som gäst eller logga in.';
    for (const button of keys.values()) button.disabled = true;
    welcome.showModal();
  } else {
  const puzzle = await api.puzzle();
  play = await api.myPlay();
  byId('round-description').textContent = puzzle.label;
  round.start(puzzle);
  feedback.textContent = play.done ? '' : 'Fem bokstäver · Sex försök';
  render();
  if (play.done) round.open();
  }
} catch {
  const id = pilotAccountId();
  if (pilot && id) {
    feedback.textContent = 'Pilotkontot behöver godkännas. Konto-ID: ' + id + '';
    for (const button of keys.values()) button.disabled = true;
  } else feedback.textContent = 'Kunde inte öppna Mumla. Ladda om och försök igen.';
}
