import { api, guestControls, hasSession, hasGuest, playAsGuest, prepareGuestClaim, claimGuest, redeemLegacyGuest, pilot, pilotAccountId } from './api.js?v=3';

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

async function press(key) {
  if (busy || !play || play.done || panel.open) return;
  if (key === 'Backspace') guess = guess.slice(0,-1);
  else if (key === 'Enter') {
    if (guess.length !== 5) { feedback.textContent = 'Skriv fem bokstäver.'; return; }
    busy = true;
    render();
    try {
      const row = play.guesses.length;
      const response = await api.guess(guess);
      await flipRow(row, response.result);
      guess = '';
      play = await api.myPlay();
      feedback.textContent = play.done ? (play.won ? 'Snyggt! Du klarade ordet.' : 'Alla sex försök är använda.') : '';
    } catch (error) { feedback.textContent = error.message === 'Finns inte i ordlistan.'
      ? error.message : 'Gissningen kunde inte sparas. Försök igen.'; }
    finally { busy = false; }
  } else if (guess.length < 5) guess += key.toLocaleLowerCase('sv-SE');
  render();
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
  section.append(el('p', `Spelade ${data.played} · Vinster ${data.wins} · Svit ${data.streak} · Bästa svit ${data.best}`),
    table(['Försök','Vinster'], data.dist.map((count,i) => [i+1,count])));
  return section;
}

byId('close-panel').addEventListener('click', () => panel.close());
byId('profile-menu').addEventListener('click', () => {
  panelRevision++;
  byId('panel-title').textContent = 'Profil';
  content.replaceChildren(byId('profile-options').content.cloneNode(true));
  content.querySelector('[data-view="guest"]').hidden = !guestControls || hasSession();
  content.querySelector('[data-view="save-guest"]').hidden = !hasGuest();
  content.querySelector('[data-view="legacy"]').hidden = !guestControls || !hasSession() || pilot;
  if (pilotAccountId()) content.append(el('p', 'Pilotkonto: ' + pilotAccountId()));
  panel.showModal();
});
const challenge = byId('guest-check');
byId('cancel-guest').addEventListener('click', () => challenge.close());
content.addEventListener('click', async event => {
  const view = event.target.closest('button[data-view]')?.dataset.view;
  if (view === 'guest') {
    event.target.disabled = true;
    panel.close();
    try {
      await playAsGuest(challenge, byId('guest-widget'));
      location.reload();
    } catch { feedback.textContent = 'Gästen kunde inte verifieras. Försök igen via Profil.'; }
  }
  if (view === 'save-guest') {
    event.target.disabled = true;
    try {
      await prepareGuestClaim();
      const link = el('a','Öppna Disco Games-profilen');
      link.href = '/mobile-shell#profile';
      const message = pilot ? 'Logga in med Google via profilen. Öppna sedan pilotlänken igen i samma flik inom 20 minuter.' : 'Logga ut gästen, logga in med Google och öppna Mumla i samma flik inom 20 minuter.';
      content.replaceChildren(el('p',message),link);
    } catch {
      event.target.disabled = false;
      feedback.textContent = 'Gästresultatet kunde inte förberedas. Försök igen.';
    }
  }
  if (view === 'legacy') {
    const oldOrigin = 'https://mumla.disco.games';
    const popup = window.open(oldOrigin + '/guest-transfer', 'mumla-legacy-guest');
    if (!popup) {
      feedback.textContent = 'Tillåt popupfönster för att hämta gästhistorik.';
      return;
    }
    const timer = setTimeout(()=>window.removeEventListener('message',onProof),300000);
    async function onProof(message) {
      if (message.origin!==oldOrigin || message.source!==popup ||
          message.data?.type!=='disco-mumla-legacy-proof' ||
          !/^[A-Za-z0-9_-]{1,512}$/.test(message.data.ticket || '')) return;
      clearTimeout(timer);
      window.removeEventListener('message',onProof);
      try {
        await redeemLegacyGuest(message.data.ticket);
        popup.close();
        location.reload();
      } catch {
        feedback.textContent = 'Den gamla gästhistoriken kunde inte kopplas.';
      }
    }
    window.addEventListener('message',onProof);
  }
  if (view === 'statistics') show('Din statistik', api.myStats, stats);
  if (view === 'leaderboard') show('Topplista', api.leaderboard, rows =>
  table(['Plats','Spelare','Aktuell svit'], rows.map(row => {
    const name = el('button', row.username);
    name.type = 'button';
    name.addEventListener('click', () => show(row.username, () => api.playerStats(row.id), stats));
    return [row.rank,name,row.streak];
  })));
});
byId('word-details').addEventListener('click', () => show('Lär dig ordet', api.wordDetails, word => {
  const section = el('section');
  section.append(el('h3', word.word));
  const explanation = word.forklaring_sv || [word.word_class, word.gloss_en].filter(Boolean).join(' · ');
  if (explanation) section.append(el('p', explanation));
  if (word.forms?.length) section.append(el('p', word.forms.join(' · ')));
  if (word.example) section.append(el('p', word.example));
  return section;
}));

try {
  let claimFailed = false;
  if (guestControls && hasSession()) {
    try { await claimGuest(); } catch { claimFailed = true; }
  }
  if (guestControls && !hasSession()) {
    feedback.textContent = 'Öppna Profil för att spela som gäst eller logga in.';
    for (const button of keys.values()) button.disabled = true;
  } else {
  const [puzzle, savedPlay] = await Promise.all([api.puzzle(),api.myPlay()]);
  play = savedPlay;
  byId('round-description').textContent = puzzle.label;
  feedback.textContent = play.done ? 'Exempelrundan är avslutad.' : 'Fem bokstäver · Sex försök';
  if (claimFailed) feedback.textContent = 'Gästresultatet kunde inte kopplas automatiskt.';
  render();
  }
} catch {
  const id = pilotAccountId();
  if (pilot && id) {
    feedback.textContent = 'Pilotkontot behöver godkännas. Öppna Profil för att se konto-ID.';
    for (const button of keys.values()) button.disabled = true;
  } else feedback.textContent = 'Kunde inte öppna Mumla. Ladda om och försök igen.';
}
