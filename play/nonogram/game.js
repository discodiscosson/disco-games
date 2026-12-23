import { createDiscoRpcClient } from '../shared/disco-rpc.js';
import { guestChallenge } from '../flag-quiz/turnstile.js';

const byId = id => document.getElementById(id);
const message = text => { byId('feedback').textContent = text; };
const modeKey = 'disco-nonogram-mode';
let hard = false;
try { hard = sessionStorage.getItem(modeKey) === 'hard'; } catch { /* Optional. */ }
const side = () => hard ? 25 : 15;
const empty = () => '.'.repeat(side() ** 2);
const endpoint = action => 'disco_nonogram_' + (hard ? 'hard_' : '') + action;

const prefix = 'disco-nonogram';
let state, client, loading, writing, timer;
let selected = 0;

// The server supplies clues, never the answer. A dot is undecided, 1 filled, 0 crossed.
let brush = '1';
let stroke = null;
const grid = byId('board');

function validClues(clues, n) {
  return Array.isArray(clues) && clues.length === n && clues.every(line =>
    Array.isArray(line) && line.every(v=>Number.isSafeInteger(v)&&v>0&&v<=n) &&
    line.reduce((sum,v)=>sum+v,0)+Math.max(0,line.length-1)<=n);
}

function tiles(root, puzzle) {
  const size = side(), items = [], cells = [];
  const corner = document.createElement('span');
  corner.className='nono-corner';
  corner.textContent=size+'×'+size;
  items.push(corner);
  function clue(values, column, index) {
    const el = document.createElement('div');
    el.className=column?'nono-column-clue':'nono-row-clue';
    el.setAttribute('aria-label',(column?'Column ':'Row ')+(index+1)+': '+(values.join(', ')||'zero'));
    for (const value of values.length?values:[0]) {
      const part=document.createElement('span');
      part.textContent=value;
      el.append(part);
    }
    return el;
  }
  puzzle.cols.forEach((v,i)=>items.push(clue(v,true,i)));
  for(let y=0;y<size;y++) {
    items.push(clue(puzzle.rows[y],false,y));
    for(let x=0;x<size;x++) {
      const i=y*size+x;
      const cell=document.createElement('button');
      cell.type='button';
      cell.className='nonogram-cell';
      cell.dataset.index=String(i);
      if ((x+1)%5===0) cell.dataset.blockRight='';
      if ((y+1)%5===0) cell.dataset.blockBottom='';
      cell.onclick=event=>{
        if (!state || locked() || (event.detail>0 && event.pointerType==='mouse')) return;
        select(i);
        edit(state.board[i]===brush?'.':brush);
      };
      cell.onfocus=()=>{if(state)select(i);};
      cells.push(cell);items.push(cell);
    }
  }
  root.replaceChildren(...items);
  byId('board-scroll').scrollTo(0,0);
  return cells;
}

function setBrush(value) {
  brush=value;
  for (const [id,v] of [['fill','1'],['cross','0'],['erase','.']])
    byId(id).setAttribute('aria-pressed',String(brush===v));
}
for(const [id,value] of [['fill','1'],['cross','0'],['erase','.']])
  byId(id).onclick=()=>setBrush(value);

byId('zoom').onclick=()=>{
  const fit=byId('board-scroll').toggleAttribute('data-fit');
  byId('zoom').setAttribute('aria-pressed',String(fit));
  byId('zoom').textContent=fit?'Zoom in':'Fit board';
};

// Mouse drag paints a single stroke, with one Undo for the entire stroke.
// Touch retains native scrolling and single-tap fill/cross/erase.
grid.addEventListener('pointerdown',event=>{
  if(event.pointerType!=='mouse'||(event.button!==0&&event.button!==2)||locked())return;
  const cell=event.target.closest('.nonogram-cell');
  if(!cell)return;
  event.preventDefault();
  const i=Number(cell.dataset.index), tool=event.button===2?'0':brush;
  select(i);
  stroke={pointer:event.pointerId,value:state.board[i]===tool?'.':tool,visited:new Set([i])};
  stroke.saved=false;
  paintStroke(i);
  grid.setPointerCapture(event.pointerId);
});
grid.addEventListener('pointermove',event=>{
  if(!stroke||stroke.pointer!==event.pointerId||locked())return;
  const cell=document.elementFromPoint(event.clientX,event.clientY)?.closest('.nonogram-cell');
  if(!cell||!grid.contains(cell))return;
  const i=Number(cell.dataset.index);
  if(stroke.visited.has(i))return;
  stroke.visited.add(i);select(i);
  paintStroke(i);
});
function paintStroke(i) {
  if (!stroke || state.board[i]===stroke.value) return;
  changed(state.board.slice(0,i)+stroke.value+state.board.slice(i+1),stroke.saved);
  stroke.saved=true;
}
for(const event of ['pointerup','pointercancel','lostpointercapture']) grid.addEventListener(event,e=>{
  if(stroke?.pointer===e.pointerId) { stroke=null; if(state)paint(); }
});
grid.addEventListener('contextmenu',event=>event.preventDefault());
function select(i) {
  state.cells[selected].tabIndex = -1;
  selected = i;
  state.cells[i].tabIndex = 0;
}
function locked() {
  return !state || state.done || state.conflict || state.submitting;
}
function paint() {
  byId('flip').disabled = Boolean(loading || writing || state.conflict || stroke);
  const g = state;
  const solved = g.done === true;
  byId('board').toggleAttribute('data-solved',solved);
  for (const id of ['undo','clear','submit']) byId(id).hidden = solved;
  byId('solved-status').hidden = !solved;
  byId('count').textContent = side()+'×'+side();
  for(const id of ['fill','cross','erase']) byId(id).disabled=locked();
  g.cells.forEach((cell,i) => {
    const value = g.board[i];
    cell.dataset.symbol = value;
    cell.setAttribute('aria-label', 'Row '+(Math.floor(i/side())+1)+', column '+(i%side()+1)+
      ', '+({'.':'undecided','0':'crossed','1':'filled'})[value]);
    cell.setAttribute('aria-disabled',String(Boolean(locked())));
    cell.tabIndex = i === selected ? 0 : -1;
  });
  byId('undo').disabled = locked() || !g.history.length;
  byId('clear').disabled = locked() || g.board === empty();
  byId('submit').disabled = Boolean(locked());
  byId('guest').hidden = byId('profile').hidden = Boolean(g.user || solved);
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
  if (!locked()) changed(state.board.slice(0,selected)+value+state.board.slice(selected+1));
}
function key(g, id = g.user?.id) {
  return [g.hard ? prefix+'-hard' : prefix,id || 'unsigned',g.day,JSON.stringify([g.rows,g.cols])].join(':');
}
function validBoard(b,g) {
  return typeof b === 'string' && b.length === side() ** 2 && !/[^.01]/.test(b);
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
  byId('play').hidden=true;
  stroke=null;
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
      message('This week’s puzzle is unavailable.');
      byId('retry').hidden = false;
      return;
    }
    const lifetime = Date.parse(data.reset_at)-Date.parse(data.server_now);
    const n = side();
    if (!validClues(data.rows,n) || !validClues(data.cols,n) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(data.day) || !(lifetime > 0) || !Number.isSafeInteger(data.revision) ||
        (data.board !== null && !valid(data,data))) throw Error();
    selected = 0;
    const g = state = {...data,user,hard,board:data.board ?? '.'.repeat(n*n),expires:Date.now()+lifetime,
      cells:tiles(byId('board'),data)};
    const local = cached(key(g),g);
    // Carry only a verified login intent across modes. Read each draft using
    // the actual day and clues returned by that mode's RPC.
    const transfer = user && takeTransfer(user, data.day, adopt) && !data.revision && !local;
    const draft = local || (transfer && cached(key(g,null),g));
    message(data.done ? 'New puzzle on Monday' : '');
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
    byId('week').textContent = "This week's puzzle #"+data.number;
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
      message('New puzzle on Monday');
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
  if (document.hidden || !state || writing || stroke) return;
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
  if (loading || writing || state?.conflict || stroke) return;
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
byId('retry').onclick = () => state?.user && state.dirty ? save(false) : load();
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
  } else if (['f','x','0','1','delete','backspace'].includes(event.key.toLowerCase())) {
    event.preventDefault();
    edit(({f:'1',x:'0','0':'0','1':'1'})[event.key.toLowerCase()] ?? '.');
  }
};
for (const event of ['focus','pageshow','online','storage']) window.addEventListener(event,recheck);
document.addEventListener('visibilitychange',recheck);
setInterval(recheck,1000);
void load();
