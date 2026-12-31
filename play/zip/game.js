import { createDiscoRpcClient } from '../shared/disco-rpc.js';
import { guestChallenge } from '../flag-quiz/turnstile.js';

const byId = id => document.getElementById(id);
const message = text => { byId('feedback').textContent = text; };
const modeKey = 'disco-zip-mode';
let hard = false;
try { hard = sessionStorage.getItem(modeKey) === 'hard'; } catch { /* Optional. */ }
// Only the initial view is selected here. The server verifies each mode separately.
if (/^#daily-(normal|hard)$/.test(globalThis.location?.hash)) {
  hard = location.hash === '#daily-hard';
  history.replaceState(history.state, '', location.pathname + location.search);
  try { sessionStorage.setItem(modeKey, hard ? 'hard' : 'normal'); } catch { /* Optional. */ }
}
const side = () => hard ? 8 : 6;
const empty = () => alphabet[state.clues[0]];
const endpoint = action => 'disco_zip_' + (hard ? 'hard_' : '') + action;

const prefix = 'disco-zip';
let state, client, loading, writing, timer;
let selected = 0;

const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';
const grid = byId('board');
let drag = null;
let routeLine = null;

function adjacent(a,b,p) {
  const n = side(), ax=a%n, bx=b%n, ay=Math.floor(a/n), by=Math.floor(b/n);
  if (ay===by && Math.abs(ax-bx)===1) return p.horizontal[ay*(n-1)+Math.min(ax,bx)]==='.';
  if (ax===bx && Math.abs(ay-by)===1) return p.vertical[Math.min(ay,by)*n+ax]==='.';
  return false;
}
function puzzleValid(p,n) {
  return Array.isArray(p.clues) && p.clues.length>=2 && p.clues.length<=n*n &&
    new Set(p.clues).size===p.clues.length && p.clues.every(i=>Number.isSafeInteger(i)&&i>=0&&i<n*n) &&
    [p.horizontal,p.vertical].every(s=>typeof s==='string'&&s.length===n*(n-1)&&! /[^.!]/.test(s));
}
function validBoard(b,g) {
  if(typeof b!=='string'||b.length<1||b.length>side()**2||b[0]!==alphabet[g.clues[0]])return false;
  const path=Array.from(b,c=>alphabet.indexOf(c));
  if(new Set(path).size!==path.length||path.some(i=>i<0||i>=side()**2))return false;
  let next=0;
  for(let j=0;j<path.length;j++){
    if(j&&!adjacent(path[j-1],path[j],g))return false;
    const clue=g.clues.indexOf(path[j]);
    if(clue>=0){
      if(clue!==next++)return false;
      if(clue===g.clues.length-1&&j!==side()**2-1)return false;
    }
  }
  return path.length!==side()**2||next===g.clues.length;
}
function tiles(root,puzzle) {
  const size=side();
  const cells=Array.from({length:size*size},(_,i)=>{
    const cell=document.createElement('button');
    cell.type='button'; cell.className='zip-cell';cell.dataset.index=String(i);
    const x=i%size,y=Math.floor(i/size);
    if(x<size-1&&puzzle.horizontal[y*(size-1)+x]==='!')cell.dataset.wallEast='';
    if(y<size-1&&puzzle.vertical[i]==='!')cell.dataset.wallSouth='';
    const number=puzzle.clues.indexOf(i)+1;
    const label=document.createElement('span');label.className='zip-number';
    if(number)label.textContent=String(number);
    cell.append(label);
    cell.onclick=e=>{if(e.detail===0)visit(i);};
    cell.onfocus=()=>{if(state)select(i);};
    return cell;
  });
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('class','zip-route');
  svg.setAttribute('viewBox','0 0 '+size+' '+size);
  svg.setAttribute('aria-hidden','true');
  const line=document.createElementNS('http://www.w3.org/2000/svg','polyline');
  line.setAttribute('class','zip-route-line');
  svg.append(line);
  root.replaceChildren(...cells,svg);
  routeLine=line;
  return cells;
}
function visit(i, truncate = true) {
  if(locked())return false;
  const g=state,c=alphabet[i],existing=g.board.indexOf(c);
  if(existing===g.board.length-1||(!truncate&&existing>=0&&existing!==g.board.length-2))return false;
  const board=existing>=0?g.board.slice(0,existing+1):g.board+c;
  if(!validBoard(board,g))return false;
  select(i);changed(board,Boolean(drag?.saved));
  if(drag)drag.saved=true;
  return true;
}
grid.addEventListener('pointerdown',e=>{
  if(locked()||drag||(e.pointerType==='mouse'&&e.button!==0))return;
  const cell=e.target.closest('.zip-cell');if(!cell)return;
  e.preventDefault();
  drag={id:e.pointerId,saved:false};
  visit(Number(cell.dataset.index));
  state.cells[alphabet.indexOf(state.board.at(-1))].focus({preventScroll:true});
  grid.setPointerCapture(e.pointerId);
});
grid.addEventListener('pointermove',e=>{
  if(!drag||drag.id!==e.pointerId||locked())return;
  // Intermediate coordinates from coalesced events prevent skipped cells on fast drags.
  const events=e.getCoalescedEvents?.()||[];
  for(const sample of [...events,e]){
    const cell=document.elementFromPoint(sample.clientX,sample.clientY)?.closest('.zip-cell');
    if(cell&&grid.contains(cell))visit(Number(cell.dataset.index),false);
  }
});
for(const event of ['pointerup','pointercancel','lostpointercapture'])grid.addEventListener(event,e=>{
  if(drag?.id===e.pointerId){drag=null;if(state)paint();}
});
function select(i) {
  state.cells[selected].tabIndex = -1;
  selected = i;
  state.cells[i].tabIndex = 0;
}
function locked() {
  return !state || state.done || state.conflict || state.submitting;
}
function paint() {
  byId('flip').disabled = Boolean(loading || writing || state.conflict || drag);
  const g = state;
  const solved = g.done === true;
  byId('board').toggleAttribute('data-solved',solved);
  for (const id of ['undo','clear','submit']) byId(id).hidden = solved;
  byId('solved-status').hidden = !solved;
  const path=Array.from(g.board,c=>alphabet.indexOf(c));
  const count=path.length,n=side();
  routeLine.setAttribute('points',path.map(i=>(i%n+.5)+','+(Math.floor(i/n)+.5)).join(' '));
  byId('count').textContent=count+' / '+n*n+' cells';
  g.cells.forEach((cell,i)=>{
    const k=path.indexOf(i),number=g.clues.indexOf(i)+1;
    cell.toggleAttribute('data-head',k===count-1);
    cell.setAttribute('aria-label','Row '+(Math.floor(i/n)+1)+', column '+(i%n+1)+(number?', checkpoint '+number:'')+(k>=0?', on path':'')+(k===count-1?', current end':'')+
      (cell.dataset.wallEast!==undefined?', wall right':'')+(cell.dataset.wallSouth!==undefined?', wall below':''));
    cell.setAttribute('aria-disabled',String(Boolean(locked())));
    cell.tabIndex=i===selected?0:-1;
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
function key(g, id = g.user?.id) {
  return [g.hard ? prefix+'-hard' : prefix,id || 'unsigned',g.day,g.clues.join(','),g.horizontal,g.vertical].join(':');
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
  drag=null;
  routeLine=null;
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
    if (!puzzleValid(data,n) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(data.day) || !(lifetime > 0) || !Number.isSafeInteger(data.revision) ||
        (data.board !== null && !valid(data,data))) throw Error();
    selected = data.clues[0];
    const g = state = {...data,user,hard,board:data.board ?? alphabet[data.clues[0]],expires:Date.now()+lifetime,
      cells:tiles(byId('board'),data)};
    selected=alphabet.indexOf(g.board.at(-1));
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
  if (document.hidden || !state || writing || drag) return;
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
  if (loading || writing || state?.conflict || drag) return;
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
grid.onkeydown=e=>{
  if(!state||e.ctrlKey||e.metaKey||e.altKey||document.querySelector('dialog[open]'))return;
  const n=side(),end=alphabet.indexOf(state.board.at(-1)),delta={ArrowLeft:-1,ArrowRight:1,ArrowUp:-n,ArrowDown:n}[e.key];
  if(delta){e.preventDefault();const i=end+delta;if(i>=0&&i<n*n&&adjacent(end,i,state)&&visit(i))state.cells[i].focus();}
  else if(['Backspace','Delete'].includes(e.key)){e.preventDefault();if(!locked()&&state.board.length>1)visit(alphabet.indexOf(state.board.at(-2)));}
};
for (const event of ['focus','pageshow','online','storage']) window.addEventListener(event,recheck);
document.addEventListener('visibilitychange',recheck);
setInterval(recheck,1000);
void load();
