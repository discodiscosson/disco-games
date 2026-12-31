import { createDiscoRpcClient } from '../shared/disco-rpc.js';
import { guestChallenge } from '../flag-quiz/turnstile.js';

const byId = id => document.getElementById(id);
const grid = byId('board');
const killer = grid.hasAttribute('data-killer');
const daily = grid.hasAttribute('data-daily');
const cageRenderer = killer ? await import('../killer-sudoku/cages.js?v=1') : null;
const gameName = killer ? (daily ? 'Killer Sudoku Daily' : 'Killer Sudoku') : (daily ? 'Sudoku Daily' : 'Sudoku');
const prefix = killer ? (daily ? 'disco-killer-sudoku-daily' : 'disco-killer-sudoku') : (daily ? 'disco-sudoku-daily' : 'disco-sudoku');
const cells = [];
const digits = [];
const numberFormat = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const emptyNotes = () => Array(81).fill(0);
let selected = 0;
let notesMode = false;
let state;
let client;
let loading = false;
let writing = false;
let submitting = false;
let timer;
let hard = false;
let switchPending = false;
const modeKey = prefix + '-mode';
try {
  if (performance.getEntriesByType('navigation')[0]?.type === 'reload' ||
      sessionStorage.getItem(prefix + '-google-return')) {
    hard = sessionStorage.getItem(modeKey) === 'hard';
  }
} catch { /* Start in normal mode. */ }
// Only the initial view is selected here. The server verifies each mode separately.
if (daily && /^#daily-(normal|hard)$/.test(globalThis.location?.hash)) {
  hard = location.hash === '#daily-hard';
  history.replaceState(history.state, '', location.pathname + location.search);
  try { sessionStorage.setItem(modeKey, hard ? 'hard' : 'normal'); } catch { /* Optional. */ }
}

function endpoint(action, isHard = hard) {
  return (killer ? (daily ? 'disco_killer_daily_' : 'disco_killer_') : (daily ? 'disco_sudoku_daily_' : 'disco_sudoku_')) + (isHard ? 'hard_' : '') + action;
}

for (let row = 0; row < 9; row++) {
  const group = document.createElement('div');
  group.className = 'sudoku-row';
  group.setAttribute('role', 'row');
  for (let col = 0; col < 9; col++) {
    const index = row * 9 + col;
    const slot = document.createElement('div');
    slot.className = 'sudoku-slot';
    slot.setAttribute('role', 'gridcell');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'sudoku-cell';
    button.addEventListener('click', () => select(index));
    button.addEventListener('focus', () => select(index));
    slot.append(button);
    group.append(slot);
    cells.push(button);
  }
  grid.append(group);
}

for (let digit = 1; digit <= 9; digit++) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'button';
  button.textContent = digit;
  button.addEventListener('click', () => edit(digit));
  byId('digits').append(button);
  digits.push(button);
}

function message(text) {
  byId('feedback').textContent = text;
}

function cacheKey(game) {
  return `${prefix}${game.hard ? '-hard' : ''}-v1:${game.user?.id ?? 'local'}:${game.week}`;
}

function readCache(game) {
  try {
    const draft = JSON.parse(localStorage.getItem(cacheKey(game)));
    if (killer && draft?.layout !== game.layout) return null;
    if (validBoard(draft?.board, game.givens) && validNotes(draft.notes) && Number.isSafeInteger(draft.revision)) return draft;
  } catch { /* Continue without a local draft. */ }
  return null;
}

function keepDraft(game = state) {
  if (!game) return;
  try {
    const { board, notes, revision, dirty, undo } = game;
    localStorage.setItem(cacheKey(game), JSON.stringify({ board: board.join(''), notes, revision, dirty, undo, layout: game.layout }));
  } catch { /* The server still stores verified session progress. */ }
}

function validBoard(board, givens) {
  return typeof board === 'string' && /^[0-9]{81}$/.test(board) &&
    [...givens].every((digit, index) => digit === '0' || digit === board[index]);
}

function validNotes(notes) {
  return Array.isArray(notes) && notes.length === 81 && notes.every(value => Number.isInteger(value) && value >= 0 && value <= 511);
}

function select(index) {
  selected = index;
  for (const [i, cell] of cells.entries()) {
    cell.tabIndex = i === index ? 0 : -1;
    cell.setAttribute('aria-current', String(i === index));
  }
  updateControls();
}

function updateControls() {
  byId('flip').disabled = loading || submitting || switchPending;
  const closed = switchPending || !state || state.solved || Boolean(state.conflict) || loading || submitting;
  const locked = closed || state.givens[selected] !== '0';
  for (const button of digits) button.disabled = locked;
  byId('notes').disabled = closed;
  byId('notes').setAttribute('aria-pressed', String(notesMode));
  byId('undo').disabled = closed || !state.undo.length;
  byId('erase').disabled = locked;
  byId('submit').disabled = closed || writing || state.board.includes('0');
  byId('guest').hidden = !state || Boolean(state.user) || state.solved;
  byId('profile').hidden = byId('guest').hidden;
  byId('guest').disabled = loading;
  byId('use-saved').hidden = !state?.conflict;
  byId('keep-board').hidden = !state?.conflict;
}

function paint() {
  if (!state) return;
  byId('play').hidden = false;
  grid.toggleAttribute('data-solved', state.solved);
  for (let i = 0; i < 81; i++) {
    const button = cells[i];
    const value = state.board[i];
    const given = state.givens[i] !== '0';
    const noteList = [];
    button.toggleAttribute('data-given', given);
    button.parentElement.setAttribute('aria-readonly', String(given || state.solved));
    button.textContent = value === '0' ? '' : value;
    if (value === '0' && state.notes[i]) {
      const mini = document.createElement('span');
      mini.className = 'sudoku-mini';
      mini.setAttribute('aria-hidden', 'true');
      for (let digit = 1; digit <= 9; digit++) {
        const part = document.createElement('span');
        if (state.notes[i] & (1 << (digit - 1))) {
          part.textContent = digit;
          noteList.push(digit);
        }
        mini.append(part);
      }
      button.append(mini);
    }
    const label = value !== '0' ? (given ? `Given ${value}` : value)
      : noteList.length ? `Notes ${noteList.join(', ')}` : 'Empty';
    const cage = killer ? button.dataset.cage + ' · ' : '';
    button.setAttribute('aria-label', `${cage}Row ${Math.floor(i / 9) + 1}, column ${i % 9 + 1}: ${label}`);
  }
  select(selected);
}

function change() {
  state.dirty = true;
  state.edits++;
  keepDraft();
  message('');
  paint();
  scheduleSave();
}

function edit(digit) {
  if (!state || state.solved || state.conflict || submitting || switchPending || state.givens[selected] !== '0') return;
  const value = state.board[selected];
  const notes = state.notes[selected];
  const next = digit && notesMode ? '0' : String(digit);
  const mask = digit && notesMode ? notes ^ (1 << (digit - 1)) : 0;
  if (value === next && notes === mask) return;
  state.undo.push({ index: selected, value, notes });
  state.board[selected] = next;
  state.notes[selected] = mask;
  change();
}

function undo() {
  if (!state || state.solved || state.conflict || submitting || switchPending) return;
  const move = state.undo.pop();
  if (!move) return;
  selected = move.index;
  state.board[selected] = move.value;
  state.notes[selected] = move.notes;
  change();
}

function scheduleSave() {
  clearTimeout(timer);
  if (state?.user && state.dirty && !state.conflict && !state.solved) {
    timer = setTimeout(() => { if (!writing) void save(false); }, 220);
  }
}

function solvedFeedback() {
  // A solved row and its award commit together on the server.
  byId('feedback').innerHTML = '<strong>Solved!</strong> +1 point<br>New ' + gameName + (daily ? ' tomorrow' : ' on Monday');
}

function acceptServer(game, snapshot) {
  game.revision = snapshot.revision;
  game.board = [...(snapshot.board ?? game.givens)];
  game.notes = validNotes(snapshot.notes) ? snapshot.notes : emptyNotes();
  game.solved = snapshot.status === 'solved';
  game.dirty = false;
  game.undo = [];
}

function takeGoogleReturn(user) {
  if (!user || user.is_anonymous) return false;
  try {
    const key = prefix + '-google-return';
    const value = Number(sessionStorage.getItem(key));
    sessionStorage.removeItem(key);
    return value > 0 && Date.now() - value < 15 * 60 * 1000;
  } catch { return false; }
}

async function load(adoptLocal = false) {
  if (loading) return;
  clearTimeout(timer);
  loading = true;
  state = null;
  byId('play').hidden = true;
  byId('retry').hidden = true;
  updateControls();
  const title = gameName + (hard ? ' Hard' : '');
  byId('flip').setAttribute('aria-pressed', String(hard));
  document.querySelector('h1').textContent = title;
  byId('week').textContent = '';
  try { sessionStorage.setItem(modeKey, hard ? 'hard' : 'normal'); } catch { /* Optional. */ }
  message('Loading ' + title + '…');
  const rpc = createDiscoRpcClient();
  client = rpc;
  try {
    const user = await rpc.account();
    const snapshot = user ? await rpc.rpc(endpoint('state')) : await rpc.publicRpc(endpoint('state'));
    if (!rpc.matchesSession()) throw Error('Account changed');
    if (snapshot?.status === 'unavailable') {
      message(daily ? 'Today’s ' + gameName + ' is not available.' : 'This week’s Sudoku is not available.');
      return;
    }
    if (killer) snapshot.givens = '0'.repeat(81);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(snapshot?.week) || !/^[0-9]{81}$/.test(snapshot.givens) ||
        (snapshot.board !== null && !validBoard(snapshot.board, snapshot.givens))) throw Error('Puzzle unavailable');
    const game = { hard, user, week: snapshot.week, givens: snapshot.givens, edits: 0, conflict: null,
      reset: Date.parse(snapshot.reset_at), offset: Date.parse(snapshot.server_now) - Date.now() };
    if (killer) {
      cageRenderer.applyCages(cells, snapshot.cages);
      game.layout = JSON.stringify(snapshot.cages);
    }
    acceptServer(game, snapshot);
    const draft = readCache(game);
    const googleReturn = takeGoogleReturn(user);
    // Carry both unsigned drafts through one verified login, scoped to this UID and week.
    let adoptUnsigned = (adoptLocal && user?.is_anonymous) || googleReturn;
    if (user) {
      const transfer = 'transfer:' + cacheKey(game);
      try {
        if (adoptUnsigned) {
          // Only the active board's givens are known. Validate the other draft
          // when its own weekly state loads, and only if it hasn't changed.
          const other = { week: game.week, hard: !game.hard };
          const raw = localStorage.getItem(cacheKey(other));
          const key = 'transfer:' + cacheKey({ ...other, user });
          if (raw) sessionStorage.setItem(key, raw);
          else sessionStorage.removeItem(key);
        } else {
          const pending = sessionStorage.getItem(transfer);
          adoptUnsigned = Boolean(pending && pending === localStorage.getItem(cacheKey({ ...game, user: null })));
        }
        sessionStorage.removeItem(transfer);
      } catch { /* Keep local drafts if storage is unavailable. */ }
    }
    const local = adoptUnsigned ? readCache({ ...game, user: null }) : null;
    const unsignedDraft = local?.dirty && !snapshot.revision && !draft?.dirty ? local : null;
    const restored = unsignedDraft ?? draft;
    if (!game.solved && restored && (restored.dirty || !user)) {
      if (user && restored.revision !== game.revision) {
        if (restored.board !== game.board.join('') || restored.notes.some((mask, i) => mask !== game.notes[i])) {
          game.conflict = snapshot;
        }
      }
      if (!user || restored.revision === game.revision || game.conflict) {
        game.revision = restored.revision;
        game.board = [...restored.board];
        game.notes = restored.notes;
        game.dirty = Boolean(restored.dirty);
        game.undo = Array.isArray(restored.undo) ? restored.undo : [];
      }
    } else if (draft && !game.solved && draft.revision === game.revision && Array.isArray(draft.undo)) {
      game.undo = draft.undo;
    }
    state = game;
    selected = Math.max(0, game.givens.indexOf('0'));
    notesMode = false;
    byId('week').textContent = daily ? 'Today’s puzzle #' + snapshot.number : 'Week of ' + numberFormat.format(new Date(game.week + 'T00:00:00Z'));
    keepDraft();
    if (game.solved) solvedFeedback();
    else if (game.conflict) message('There is a newer board on another device.');
    else if (googleReturn && !unsignedDraft && (snapshot.revision || draft?.dirty) && readCache({ ...game, user: null })?.dirty) {
      message('Your saved account board is shown. Your offline draft is still on this device.');
    } else message('');
    paint();
    scheduleSave();
  } catch {
    byId('retry').hidden = false;
    message('Could not load Sudoku. Try again.');
  } finally {
    loading = false;
    updateControls();
  }
}

async function save(submit) {
  const game = state;
  if (!game || game.solved || game.conflict || writing || (!submit && !game.dirty)) return;
  clearTimeout(timer);
  if (!game.user) {
    if (submit) message('Play as guest or sign in to submit.');
    return;
  }
  const rpc = client;
  const edits = game.edits;
  writing = true;
  submitting = submit;
  updateControls();
  byId('retry').hidden = true;
  let again = false;
  try {
    const data = await rpc.rpc(endpoint('write', game.hard), {
      p_week: game.week, p_board: game.board.join(''), p_notes: [...game.notes],
      p_revision: game.revision, p_submit: submit
    });
    if (state !== game) return;
    switch (data?.status) {
      case 'saved':
      case 'incorrect':
        game.revision = data.revision;
        game.dirty = game.edits !== edits;
        if (data.status === 'incorrect') message('Keep going');
        keepDraft();
        again = game.dirty;
        break;
      case 'conflict':
        game.conflict = data;
        message('There is a newer board on another device.');
        break;
      case 'solved':
      case 'stale':
      case 'unavailable':
        await load();
        break;
      default:
        throw Error('Sudoku could not be saved');
    }
  } catch {
    if (state !== game) return;
    if (!rpc.matchesSession()) await load();
    else {
      byId('retry').hidden = false;
      message(submit ? 'Could not confirm submission. Try again.' : 'Could not sync. Your board is kept on this device.');
    }
  } finally {
    writing = false;
    submitting = false;
    if (switchPending) void switchMode();
    else if (again) scheduleSave();
    updateControls();
  }
}

async function switchMode() {
  if (loading || submitting) return;
  // Drain a pending save before replacing the game and its revision.
  switchPending = true;
  updateControls();
  if (writing) return;
  if (state?.user && state.dirty && !state.conflict && byId('retry').hidden) {
    await save(false);
    return;
  }
  switchPending = false;
  hard = !hard;
  await load();
}

function resolveConflict(keepLocal) {
  if (!state?.conflict) return;
  const snapshot = state.conflict;
  if (keepLocal) {
    state.revision = snapshot.revision;
    state.dirty = true;
  } else acceptServer(state, snapshot);
  state.conflict = null;
  keepDraft();
  if (keepLocal) scheduleSave();
  message('');
  paint();
}

async function startGuest() {
  if (loading || !state || state.user) return;
  const game = state;
  const rpc = client;
  byId('guest').disabled = true;
  try {
    const token = await guestChallenge(byId('guest-check'), byId('guest-widget'));
    if (state !== game) return;
    if (!await rpc.account()) await rpc.createGuest(token);
    await load(true);
  } catch {
    if (state === game) message('Guest verification did not finish. Try again.');
  } finally {
    updateControls();
  }
}

function recheck(event) {
  if (document.hidden || loading || !state) return;
  if (!client.matchesSession() || Date.now() + state.offset >= state.reset) void load();
  else if (event && state.dirty && !writing) scheduleSave();
}

const settingsDialog = byId('sudoku-settings');
byId('open-settings').addEventListener('click', () => {
  byId('settings-dark-mode').checked = document.documentElement.dataset.theme === 'dark';
  settingsDialog.showModal();
});
byId('cancel-settings').addEventListener('click', () => settingsDialog.close());
byId('close-settings').addEventListener('click', () => {
  window.setDiscoTheme(byId('settings-dark-mode').checked ? 'dark' : 'light');
  settingsDialog.close();
});
byId('flip').addEventListener('click', switchMode);
byId('notes').addEventListener('click', () => { notesMode = !notesMode; updateControls(); });
byId('undo').addEventListener('click', undo);
byId('erase').addEventListener('click', () => edit(0));
byId('submit').addEventListener('click', () => { if (state && !state.board.includes('0')) void save(true); });
byId('retry').addEventListener('click', () => { if (state?.dirty) void save(false); else void load(); });
byId('guest').addEventListener('click', startGuest);
byId('cancel-guest').addEventListener('click', () => byId('guest-check').close());
byId('use-saved').addEventListener('click', () => resolveConflict(false));
byId('keep-board').addEventListener('click', () => resolveConflict(true));
document.addEventListener('keydown', event => {
  if (!state || byId('guest-check').open || settingsDialog.open || event.altKey || event.target.matches('input, textarea, select')) return;
  const key = event.key;
  const direction = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -9, ArrowDown: 9 }[key];
  if (direction) {
    event.preventDefault();
    let next = selected + direction;
    if (Math.abs(direction) === 1 && Math.floor(next / 9) !== Math.floor(selected / 9)) next = selected;
    cells[Math.max(0, Math.min(80, next))].focus();
  } else if (!event.metaKey && !event.ctrlKey && /^[1-9]$/.test(key)) {
    event.preventDefault();
    edit(Number(key));
  } else if (['Backspace', 'Delete', '0'].includes(key) && !event.metaKey && !event.ctrlKey) {
    event.preventDefault();
    edit(0);
  } else if (key.toLowerCase() === 'z' && (event.metaKey || event.ctrlKey) && !event.shiftKey) {
    event.preventDefault();
    undo();
  } else if (key.toLowerCase() === 'n' && !event.metaKey && !event.ctrlKey && !byId('notes').disabled) {
    event.preventDefault();
    byId('notes').click();
  }
});
for (const event of ['focus', 'pageshow', 'online', 'storage']) window.addEventListener(event, recheck);
document.addEventListener('visibilitychange', recheck);
setInterval(recheck, 1000);
void load();
