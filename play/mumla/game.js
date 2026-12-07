import { api, guestControls, hasSession, validateSession, hasGuest, playAsGuest, pilot, pilotAccountId } from './api.js?v=6';

const byId = id => document.getElementById(id);
const panel = byId('panel');
const content = byId('panel-content');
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
  if (!play.won) return 'Dagens försök är slut. Ett nytt ord väntar imorgon!';
  const attempts = play.guesses.length;
  const messages = [
    'Otroligt! Rätt på första försöket!',
    'Imponerande! Bara två försök!',
    'Grymt jobbat! Rätt på tredje försöket!',
    'Snyggt! Du klarade det på fyra försök!',
    'Bra kämpat! Rätt på femte försöket!',
    'Puh! Du klarade det precis – på sjätte försöket!'
  ];
  return messages[attempts - 1] ?? 'Snyggt! Du klarade dagens ord!';
}

async function press(key) {
  if (busy || !play || play.done || panel.open) return;
  let justWon = false;
  if (key === 'Backspace') guess = guess.slice(0,-1);
  else if (key === 'Enter') {
    if (guess.length !== 5) { feedback.textContent = 'Skriv fem bokstäver.'; return; }
    busy = true;
    render();
    try {
      const row = play.guesses.length;
      const response = await api.guess(guess);
      // A failed or interrupted animation must not prevent restoring the saved result.
      try { await flipRow(row, response.result); } catch { /* render() restores the final row */ }
      guess = '';
      play = await api.myPlay();
      justWon = Boolean(play.done && play.won);
      feedback.textContent = play.done ? finishedMessage(play) : '';
    } catch (error) { feedback.textContent = error.message === 'Finns inte i ordlistan.'
      ? error.message : 'Gissningen kunde inte sparas. Försök igen.'; }
    finally { busy = false; }
  } else if (guess.length < 5) guess += key.toLocaleLowerCase('sv-SE');
  render();
  if (justWon) showWordDetails();
}

document.addEventListener('keydown', event => {
  if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing || panel.open) return;
  if (event.key === 'Enter' && event.target.closest('button,a')) return;
  const key = event.key.length === 1 ? event.key.toLocaleUpperCase('sv-SE') : event.key;
  if (!keys.has(key)) return;
  event.preventDefault();
  if (event.key !== 'Enter' || !event.repeat) press(key);
});

let panelRevision = 0;
async function show(title, loader, renderBody) {
  const revision = ++panelRevision;
  panel.classList.toggle('word-details-panel', title === 'Lär dig ordet');
  byId('panel-title').textContent = title;
  content.replaceChildren(el('p','Hämtar…'));
  if (!panel.open) panel.showModal();
  try {
    const data = await loader();
    if (panel.open && panelRevision === revision) content.replaceChildren(renderBody(data));
  } catch {
    if (panel.open && panelRevision === revision) content.replaceChildren(el('p','Kunde inte läsa uppgifterna.'));
  }
}

function table(headers, rows) {
  const table = el('table');
  const head = table.createTHead().insertRow();
  for (const label of headers) {
    const th = el('th', label);
    th.scope = 'col';
    head.append(th);
  }
  const body = table.createTBody();
  for (const values of rows) {
    const tr = body.insertRow();
    for (const value of values) {
      const td = tr.insertCell();
      td.append(value instanceof Node ? value : String(value));
    }
  }
  return table;
}

function stats(data) {
  const section = el('section');
  section.className = 'mumla-stats';
  const metrics = el('dl');
  metrics.className = 'stats-metrics';
  const winRate = data.played ? Math.round(100 * data.wins / data.played) : 0;
  for (const [label, value] of [
    ['Spelade rundor', data.played], ['Vinstprocent', `${winRate} %`],
    ['Aktuell svit', data.streak], ['Bästa svit', data.best]
  ]) {
    const metric = el('div');
    metric.append(el('dt', label), el('dd', String(value)));
    metrics.append(metric);
  }

  const heading = el('h3', 'Gissningsfördelning');
  heading.id = 'stats-distribution-title';
  const chart = el('ol');
  chart.className = 'stats-distribution';
  chart.setAttribute('role', 'list');
  chart.setAttribute('aria-labelledby', heading.id);
  const maxWins = Math.max(0, ...data.dist);
  for (const [index, count] of data.dist.entries()) {
    const row = el('li');
    const attempt = el('span', String(index + 1));
    const bar = el('span', String(count));
    row.setAttribute('aria-label', `Försök ${index + 1}: ${count} vinster`);
    attempt.setAttribute('aria-hidden', 'true');
    bar.setAttribute('aria-hidden', 'true');
    bar.className = 'stats-bar';
    if (count > 0 && count === maxWins) bar.classList.add('is-peak');
    if (count === 0) bar.classList.add('is-empty');
    bar.style.setProperty('--bar-width', maxWins ? `${100 * count / maxWins}%` : '0%');
    const track = el('span');
    track.append(bar);
    row.append(attempt, track);
    chart.append(row);
  }
  section.append(metrics, heading, chart);
  return section;
}

byId('close-panel').addEventListener('click', () => panel.close());
byId('profile-menu').addEventListener('click', () => {
  panelRevision++;
  panel.classList.remove('word-details-panel');
  byId('panel-title').textContent = 'Profil';
  content.replaceChildren(byId('profile-options').content.cloneNode(true));
  content.querySelector('[data-view="guest"]').hidden = !guestControls || hasSession();
  if (pilotAccountId()) content.append(el('p', 'Pilotkonto: ' + pilotAccountId()));
  panel.showModal();
});
content.addEventListener('click', event => {
  const accountLink = event.target.closest('a[href="/#profile"], a[href="/mobile-shell#profile"]');
  if (accountLink && hasGuest() && !window.confirm(
    'Kontobyte flyttar inte dina gästresultat. Om du loggar ut kan du förlora åtkomsten till dem. Vill du ändå fortsätta till profilen?'
  )) event.preventDefault();
});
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

content.addEventListener('click', event => {
  const view = event.target.closest('button[data-view]')?.dataset.view;
  if (view === 'guest') startGuest(event.target.closest('button'), panel);
  if (view === 'statistics') show('Din statistik', api.myStats, stats);
  if (view === 'leaderboard') show('Topplista', api.leaderboard, rows =>
  table(['Plats','Spelare','Aktuell svit'], rows.map(row => {
    const name = el('button', row.username);
    name.type = 'button';
    name.addEventListener('click', () => show(row.username, () => api.playerStats(row.id), stats));
    return [row.rank,name,row.streak];
  })));
});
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
function showWordDetails() {
  if (!play?.done) return;
  return show('Lär dig ordet', api.wordDetails, renderWordDetails);
}
byId('word-details').addEventListener('click', showWordDetails);

try {
  if (guestControls && !await validateSession()) {
    feedback.textContent = 'Öppna Profil för att spela som gäst eller logga in.';
    for (const button of keys.values()) button.disabled = true;
    welcome.showModal();
  } else {
  const [puzzle, savedPlay] = await Promise.all([api.puzzle(),api.myPlay()]);
  play = savedPlay;
  byId('round-description').textContent = puzzle.label;
  feedback.textContent = play.done ? finishedMessage(play) : 'Fem bokstäver · Sex försök';
  render();
  }
} catch {
  const id = pilotAccountId();
  if (pilot && id) {
    feedback.textContent = 'Pilotkontot behöver godkännas. Öppna Profil för att se konto-ID.';
    for (const button of keys.values()) button.disabled = true;
  } else feedback.textContent = 'Kunde inte öppna Mumla. Ladda om och försök igen.';
}
