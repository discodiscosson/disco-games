import { createDiscoRpcClient } from '../shared/disco-rpc.js';
import { guestChallenge } from '../flag-quiz/turnstile.js';

const byId = id => document.getElementById(id);
const message = text => { byId('feedback').textContent = text; };
const modeKey = 'disco-tango-mode';
let hard = false;
try { hard = sessionStorage.getItem(modeKey) === 'hard'; } catch { /* Optional. */ }
// Only the initial view is selected here. The server verifies each mode separately.
if (/^#daily-(normal|hard)$/.test(globalThis.location?.hash)) {
  hard = location.hash === '#daily-hard';
  history.replaceState(history.state, '', location.pathname + location.search);
  try { sessionStorage.setItem(modeKey, hard ? 'hard' : 'normal'); } catch { /* Optional. */ }
}
const side = () => hard ? 8 : 6;
const empty = () => state.givens;
const endpoint = action => 'disco_tango_' + (hard ? 'hard_' : '') + action;

const prefix = 'disco-tango';
let state, client, loading, writing, timer;
let selected = 0;

function tiles(root, puzzle) {
  const size = side();
  const cells = Array.from(puzzle.givens, (given,i) => {
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'tango-cell';
    cell.toggleAttribute('data-given',given !== '.');
    const y = Math.floor(i/size), x = i%size;
    const east = x < size-1 ? puzzle.horizontal[y*(size-1)+x] : '.';
    const south = y < size-1 ? puzzle.vertical[i] : '.';
    if (east !== '.') cell.dataset.east = east === '=' ? '=' : '×';
    if (south !== '.') cell.dataset.south = south === '=' ? '=' : '×';
    cell.onclick = () => {
      if (!state) return;
      select(i);
      edit({'.':'0','0':'1','1':'.'}[state.board[i]]);
    };
    cell.onfocus = () => { if (state) select(i); };
    return cell;
  });
  root.replaceChildren(...cells);
  return cells;
}
function select(i) {
  state.cells[selected].tabIndex = -1;
  selected = i;
  state.cells[i].tabIndex = 0;
}
function locked() {
  return !state || state.done || state.conflict || state.submitting;
}
function paint() {
  byId('flip').disabled = Boolean(loading || writing || state.conflict);
  const g = state;
  const solved = g.done === true;
  byId('board').toggleAttribute('data-solved',solved);
  for (const id of ['undo','clear','submit']) byId(id).hidden = solved;
  byId('solved-status').hidden = !solved;
  const count = g.board.length - g.board.split('.').length + 1;
  byId('count').textContent = count + ' / ' + side() ** 2 + ' cells';
  g.cells.forEach((cell,i) => {
    const value = g.board[i];
    cell.dataset.symbol = value;
    const fixed = g.givens[i] !== '.';
    cell.setAttribute('aria-label', 'Row '+(Math.floor(i/side())+1)+', column '+(i%side()+1)+
      ', '+({'.':'empty','0':'star','1':'disco ball'})[value]+(fixed?', fixed clue':'')+
      (cell.dataset.east ? ', right neighbor '+(cell.dataset.east==='='?'same':'different') : '')+
      (cell.dataset.south ? ', below neighbor '+(cell.dataset.south==='='?'same':'different') : ''));
    cell.setAttribute('aria-disabled',String(Boolean(locked() || fixed)));
    cell.tabIndex = i === selected ? 0 : -1;
  });
  byId('undo').disabled = locked() || !g.history.length;
  byId('clear').disabled = locked() || g.board === empty();
  byId('submit').disabled = Boolean(locked());
  byId('guest').hidden = byId('profile').hidden = Boolean(g.user);
  byId('keep-board').hidden = byId('use-saved').hidden = !g.conflict;
}
function changed(board, undo = false) {
  if (locked() || board === state.board) return;
  if (!undo) state.history = [...state.history.slice(-99), state.board];
  state.board = board;
  state.dirty = true;
  message('');
  paint();
  cache();
  schedule();
}
function edit(value) {
  if (!locked() && state.givens[selected] === '.') changed(state.board.slice(0,selected)+value+state.board.slice(selected+1));
}
function key(g, id = g.user?.id) {
  return [g.hard ? prefix+'-hard' : prefix,id || 'unsigned',g.day,g.givens,g.horizontal,g.vertical].join(':');
}
function validBoard(b,g) {
  return typeof b === 'string' && b.length === side() ** 2 && !/[^.01]/.test(b) &&
    Array.from(g.givens).every((v,i)=>v==='.' || b[i]===v);
}
function valid(d,g) {
  return validBoard(d?.board,g) && Array.isArray(d.history) &&
    d.history.length <= 100 && d.history.every(b=>validBoard(b,g));
}
function cached(k,g) {
  try {
    const draft = JSON.parse(localStorage.getItem(k));
    if (draft?.dirty && valid(draft,g)) return draft;
  } catch { /* Storage is optional. */ }
}
function cache() {
  const {board,history,revision,dirty} = state;
  try {
    if (dirty) localStorage.setItem(key(state),JSON.stringify({board,history,revision,dirty}));
    else localStorage.removeItem(key(state));
  } catch { if (!state.user) message('Local saving is unavailable.'); }
}
function schedule() {
  clearTimeout(timer);
  if (state.user && state.dirty && !locked()) timer = setTimeout(() => save(false),400);
}
function googleReturn() {
  try {
    const k = prefix+'-google-return';
    const age = Date.now()-Number(sessionStorage.getItem(k));
    sessionStorage.removeItem(k);
    return age >= 0 && age < 900000;
  } catch { return false; }
}
function takeTransfer(user, day, adopt) {
  const login = adopt || (!user.is_anonymous && googleReturn());
  const pending = prefix + '-transfer';
  try {
    const other = JSON.stringify([user.id,day,!hard]);
    if (login) sessionStorage.setItem(pending,other);
    else if (sessionStorage.getItem(pending) === JSON.stringify([user.id,day,hard])) {
      sessionStorage.removeItem(pending);
      return true;
    }
  } catch { /* Active draft still works without session storage. */ }
  return login;
}
function conflict(snapshot) {
  state.conflict = snapshot;
  message('Your saved board has changed. Choose which board to use.');
}
async function load(adopt = false) {
  if (loading || writing) return;
  clearTimeout(timer);
  loading = true;
  byId('flip').disabled = true;
  byId('flip').setAttribute('aria-pressed',String(hard));
  byId('board').removeAttribute('data-solved');
  byId('solved-status').hidden = true;
  byId('board').toggleAttribute('data-hard',hard);
  state = null;
  byId('board').replaceChildren();
  byId('week').textContent = byId('count').textContent = '';
  for (const id of ['play','retry','guest','profile','use-saved','keep-board']) byId(id).hidden = true;
  message('Loading puzzle…');
  client = createDiscoRpcClient();
  try {
    const user = await client.account();
    const rpc = endpoint('state');
    const data = await (user ? client.rpc(rpc) : client.publicRpc(rpc));
    if (!client.matchesSession()) throw Error();
    if (!data.available) {
      message('Today’s puzzle is unavailable.');
      byId('retry').hidden = false;
      return;
    }
    const lifetime = Date.parse(data.reset_at)-Date.parse(data.server_now);
    const n = side();
    if (typeof data.givens !== 'string' || data.givens.length !== n*n || /[^.01]/.test(data.givens) ||
        [data.horizontal,data.vertical].some(e=>typeof e!=='string' || e.length!==n*(n-1) || /[^.=!]/.test(e)) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(data.day) || !(lifetime > 0) || !Number.isSafeInteger(data.revision) ||
        (data.board !== null && !valid(data,data))) throw Error();
    selected = 0;
    const g = state = {...data,user,hard,board:data.board ?? data.givens,expires:Date.now()+lifetime,
      cells:tiles(byId('board'),data)};
    const local = cached(key(g),g);
    // Carry only a verified login intent across modes. Read each draft using
    // the actual day and clues returned by that mode's RPC.
    const transfer = user && takeTransfer(user, data.day, adopt) && !data.revision && !local;
    const draft = local || (transfer && cached(key(g,null),g));
    message(data.done ? 'New puzzle tomorrow' : '');
    if (draft && !data.done) {
      g.board = draft.board;
      g.history = draft.history;
      g.dirty = true;
      if (local && draft.revision !== data.revision && draft.board !== data.board) conflict(data);
      if (transfer) {
        cache();
        try { if (cached(key(g),g)) localStorage.removeItem(key(g,null)); } catch { /* Keep original. */ }
      }
      schedule();
    }
    byId('week').textContent = "Today's puzzle #"+data.number;
    byId('play').hidden = false;
    paint();
  } catch {
    state = null;
    message('Could not load the puzzle. Try again.');
    byId('retry').hidden = false;
  } finally { loading = false; byId('flip').disabled = Boolean(state?.conflict); }
}
async function save(submit) {
  if (locked()) return;
  // Autosave must not disable Submit or silently swallow a click.
  if (writing) { if (submit) state.pendingSubmit = true; return; }
  if (!state.user) { message('Play as guest or sign in to submit.'); return; }
  clearTimeout(timer);
  const g = state;
  const {board,history} = g;
  writing = true;
  g.submitting = submit;
  byId('retry').hidden = true;
  paint();
  let reload = false;
  try {
    const result = await client.rpc(endpoint('write'),{p_day:g.day,p_revision:g.revision,
      p_board:board,p_history:history,p_submit:submit});
    if (result.status === 'expired' || !client.matchesSession()) reload = true;
    else if (result.status === 'conflict') conflict(result);
    else if (result.status === 'solved' || result.status === 'won') {
      g.board = result.board ?? board;
      g.done = true;
      g.dirty = false;
      cache();
      message('New puzzle tomorrow');
    } else {
      if (!['invalid','saved'].includes(result.status) || result.revision !== g.revision+1) throw Error();
      g.revision = result.revision;
      g.dirty = g.history !== history || g.board !== board;
      cache();
      if (!g.dirty) message(submit ? 'Not quite. Keep going.' : '');
    }
  } catch {
    byId('retry').hidden = false;
    message('Could not save. Try again.');
  } finally {
    writing = g.submitting = false;
    const queued = g.pendingSubmit;
    g.pendingSubmit = false;
    if (reload) void load();
    else {
      paint();
      if (byId('retry').hidden) {
        if (queued && !locked()) await save(true);
        else schedule();
      }
    }
  }
}
function recheck(event) {
  if (document.hidden || !state || writing) return;
  if (!client.matchesSession() || Date.now() >= state.expires) void load();
  else if (event && !state.dirty && !state.conflict && !state.done && !document.querySelector('dialog[open]')) void load();
  else if (event && state.dirty) schedule();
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
    byId("guest").disabled = false;
  }
}

byId('flip').onclick = async () => {
  if (loading || writing || state?.conflict) return;
  if (state?.user && state.dirty) {
    await save(false);
    if (!state || state.dirty || state.conflict) return;
  }
  hard = !hard;
  try { sessionStorage.setItem(modeKey, hard ? 'hard' : 'normal'); } catch { /* Optional. */ }
  await load();
};
const settingsDialog = byId('sudoku-settings');
byId('open-settings').addEventListener('click', () => settingsDialog.showModal());
byId('cancel-settings').addEventListener('click', () => settingsDialog.close());
byId('how').onclick = () => {
  byId('help').showModal();
  byId('help').querySelector('.quiz-settings-content').scrollTop = 0;
};
byId('close-help').onclick = () => byId('help').close();
byId('clear').onclick = () => byId('confirm').showModal();
byId('cancel-clear').onclick = () => byId('confirm').close();
byId('confirm-clear').onclick = () => { byId('confirm').close(); changed(empty()); };
byId('undo').onclick = () => {
  if (!locked() && state.history.length) {
    const previous = state.history.at(-1);
    state.history = state.history.slice(0,-1);
    changed(previous,true);
  }
};
byId('submit').onclick = () => save(true);
byId('guest').onclick = startGuest;
byId('cancel-guest').onclick = () => byId('guest-check').close();
byId('retry').onclick = () => state?.dirty ? save(false) : load();
byId('use-saved').onclick = () => { state.dirty = false; cache(); void load(); };
byId('keep-board').onclick = () => {
  state.revision = state.conflict.revision;
  state.conflict = null;
  cache();
  void save(false);
};
byId('board').onkeydown = event => {
  if (document.querySelector('dialog[open]') || event.metaKey || event.ctrlKey || event.altKey || !state) return;
  const delta = {ArrowLeft:-1,ArrowRight:1,ArrowUp:-side(),ArrowDown:side()}[event.key];
  if (delta) {
    event.preventDefault();
    const next = selected+delta;
    if (Math.abs(delta) === side() || Math.floor(next/side()) === Math.floor(selected/side())) state.cells[next]?.focus();
  } else if (['s','b','m','0','1','delete','backspace'].includes(event.key.toLowerCase())) {
    event.preventDefault();
    edit(({s:'0',b:'1',m:'1','0':'0','1':'1'})[event.key.toLowerCase()] ?? '.');
  }
};
for (const event of ['focus','pageshow','online','storage']) window.addEventListener(event,recheck);
document.addEventListener('visibilitychange',recheck);
setInterval(recheck,1000);
void load();
