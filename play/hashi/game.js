import { createDiscoRpcClient } from '../shared/disco-rpc.js';
import { guestChallenge } from '../flag-quiz/turnstile.js';

const byId = id => document.getElementById(id);
const message = text => { byId('feedback').textContent = text; };
const modeKey = 'disco-hashi-mode';
let hard = false;
try { hard = sessionStorage.getItem(modeKey) === 'hard'; } catch { /* Optional. */ }
// Only the initial view is selected here. The server verifies each mode separately.
if (/^#daily-(normal|hard)$/.test(globalThis.location?.hash)) {
  hard = location.hash === '#daily-hard';
  history.replaceState(history.state, '', location.pathname + location.search);
  try { sessionStorage.setItem(modeKey, hard ? 'hard' : 'normal'); } catch { /* Optional. */ }
}
const side = () => hard ? 10 : 7;
const empty = () => '0'.repeat(state.edges.length);
const endpoint = action => 'disco_hashi_' + (hard ? 'hard_' : '') + action;

const prefix = 'disco-hashi';
let state, client, loading, writing, timer;
let selected = 0;

const grid = byId('board'), ns='http://www.w3.org/2000/svg';
let drag=null, anchor=null, routeLayer=null;
function edgesFor(clues,n){
 const edges=[];
 for(let i=0;i<clues.length;i++)if(clues[i]!=='.'){
  for(const delta of [1,n]){
   for(let j=i+delta;j<n*n&&(delta!==1||Math.floor(j/n)===Math.floor(i/n));j+=delta){
    if(clues[j]!=='.'){edges.push([i,j]);break;}
   }
  }
 }
 return edges;
}
function crosses(e,f,n){
 const h=e[1]-e[0]<n, k=f[1]-f[0]<n;
 if(h===k)return false;
 const [a,b]=h?e:f,[c,d]=h?f:e;
 return a%n<c%n&&c%n<b%n&&Math.floor(c/n)<Math.floor(a/n)&&Math.floor(a/n)<Math.floor(d/n);
}
function puzzleValid(p,n){
 return typeof p.clues==='string'&&p.clues.length===n*n&&/^[.1-8]+$/.test(p.clues)&&
  p.clues.replaceAll('.','').length>=2&&edgesFor(p.clues,n).length>0;
}
function validBoard(b,g){
 const edges=g.edges||edgesFor(g.clues,side());
 if(typeof b!=='string'||b.length!==edges.length||/[^012]/.test(b))return false;
 for(let i=0;i<edges.length;i++)if(b[i]!=='0')for(let j=0;j<i;j++)
  if(b[j]!=='0'&&crosses(edges[i],edges[j],side()))return false;
 return true;
}
function tiles(root,puzzle){
 const n=side();
 const cells=Array.from({length:n*n},(_,i)=>{
  const cell=document.createElement(puzzle.clues[i]==='.'?'div':'button');
  cell.className=puzzle.clues[i]==='.'?'hashi-water':'hashi-cell';
  if(puzzle.clues[i]!=='.'){
   cell.type='button';cell.dataset.index=String(i);cell.textContent=puzzle.clues[i];
   cell.onclick=e=>{if(e.detail===0)choose(i);};
   cell.onfocus=()=>{if(state)select(i);};
  }
  return cell;
 });
 const svg=document.createElementNS(ns,'svg');svg.setAttribute('class','hashi-route');svg.setAttribute('viewBox','0 0 '+n+' '+n);svg.setAttribute('aria-hidden','true');
 root.replaceChildren(...cells,svg);routeLayer=svg;return cells;
}
function bridge(a,b){
 if(locked())return false;
 const i=state.edges.findIndex(([u,v])=>(a===u&&b===v)||(a===v&&b===u));
 if(i<0){message('Choose two neighboring islands in the same row or column.');return false;}
 const next=String((Number(state.board[i])+1)%3),board=state.board.slice(0,i)+next+state.board.slice(i+1);
 if(!validBoard(board,state)){message('Bridges cannot cross.');return false;}
 changed(board);return true;
}
function choose(i){
 if(locked()||state.clues[i]==='.')return;
 select(i);
 if(anchor===null){anchor=i;paint();return;}
 if(anchor===i){anchor=null;paint();return;}
 const from=anchor;anchor=null;bridge(from,i);paint();
}
grid.addEventListener('pointerdown',e=>{
 if(locked()||drag||(e.pointerType==='mouse'&&e.button!==0))return;
 const cell=e.target.closest('.hashi-cell');if(!cell)return;
 e.preventDefault();drag={id:e.pointerId,from:Number(cell.dataset.index)};
 grid.setPointerCapture(e.pointerId);
});
grid.addEventListener('pointerup',e=>{
 if(drag?.id!==e.pointerId)return;
 const from=drag.from;drag=null;
 const cell=document.elementFromPoint(e.clientX,e.clientY)?.closest('.hashi-cell');
 if(cell&&grid.contains(cell)){
  const to=Number(cell.dataset.index);
  if(from===to)choose(to);else {anchor=null;select(to);bridge(from,to);}
  state.cells[to].focus({preventScroll:true});
 }
 if(state)paint();
});
for(const event of ['pointercancel','lostpointercapture'])grid.addEventListener(event,e=>{if(drag?.id===e.pointerId){drag=null;if(state)paint();}});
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
  const n=side(),degree=Array(n*n).fill(0),lines=[];
  g.edges.forEach(([a,b],i)=>{
    const count=Number(g.board[i]);degree[a]+=count;degree[b]+=count;
    if(!count)return;
    const h=Math.floor(a/n)===Math.floor(b/n);
    for(const offset of count===1?[0]:[-.10,.10]){
      const line=document.createElementNS(ns,'line');
      for(const [key,value] of Object.entries({x1:a%n+.5+(h?0:offset),y1:Math.floor(a/n)+.5+(h?offset:0),x2:b%n+.5+(h?0:offset),y2:Math.floor(b/n)+.5+(h?offset:0)}))line.setAttribute(key,String(value));
      lines.push(line);
    }
  });
  routeLayer.replaceChildren(...lines);
  let matched=0,total=0;
  g.cells.forEach((cell,i)=>{
    if(g.clues[i]==='.')return;
    total++;const target=Number(g.clues[i]);if(degree[i]===target)matched++;
    cell.toggleAttribute('data-matched',degree[i]===target);
    cell.toggleAttribute('data-over',degree[i]>target);
    cell.toggleAttribute('data-selected',anchor===i);
    cell.setAttribute('aria-label','Row '+(Math.floor(i/n)+1)+', column '+(i%n+1)+', island '+target+', '+degree[i]+' bridges');
    cell.setAttribute('aria-disabled',String(Boolean(locked())));
    cell.tabIndex=i===selected?0:-1;
  });
  byId('count').textContent=matched+' / '+total+' islands';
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
  return [g.hard ? prefix+'-hard' : prefix,id || 'unsigned',g.day,g.clues].join(':');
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
  routeLayer=null;
  anchor=null;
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
    selected = data.clues.search(/[1-8]/);
    const g = state = {...data,user,hard,edges:edgesFor(data.clues,n),board:data.board ?? '0'.repeat(edgesFor(data.clues,n).length),expires:Date.now()+lifetime,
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
byId('clear').onclick = () => { anchor=null;paint();byId('confirm').showModal(); };
byId('cancel-clear').onclick = () => byId('confirm').close();
byId('confirm-clear').onclick = () => { byId('confirm').close(); changed(empty()); };
byId('undo').onclick = () => {
  if (!locked() && state.history.length) {
    anchor=null;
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
 const n=side(),delta={ArrowLeft:-1,ArrowRight:1,ArrowUp:-n,ArrowDown:n}[e.key];
 if(delta){e.preventDefault();for(let i=selected+delta;i>=0&&i<n*n&&(Math.abs(delta)!==1||Math.floor(i/n)===Math.floor(selected/n));i+=delta){if(state.clues[i]!=='.'){state.cells[i].focus();break;}}}
 else if(e.key==='Escape'){anchor=null;paint();}
};
for (const event of ['focus','pageshow','online','storage']) window.addEventListener(event,recheck);
document.addEventListener('visibilitychange',recheck);
setInterval(recheck,1000);
void load();
