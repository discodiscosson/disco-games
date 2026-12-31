import { createDiscoRpcClient } from '../shared/disco-rpc.js';
import { guestChallenge } from '../flag-quiz/turnstile.js';

const byId = id => document.getElementById(id);
const message = text => { byId('feedback').textContent = text; };
const modeKey = 'disco-akari-mode';
let hard = false;
try { hard = sessionStorage.getItem(modeKey) === 'hard'; } catch { /* Optional. */ }
// Only the initial view is selected here. The server verifies each mode separately.
if (/^#daily-(normal|hard)$/.test(globalThis.location?.hash)) {
  hard = location.hash === '#daily-hard';
  history.replaceState(history.state, '', location.pathname + location.search);
  try { sessionStorage.setItem(modeKey, hard ? 'hard' : 'normal'); } catch { /* Optional. */ }
}
const side = () => hard ? 10 : 7;
const empty = () => '0'.repeat(side()*side());
const endpoint = action => 'disco_akari_' + (hard ? 'hard_' : '') + action;

const prefix = 'disco-akari';
let state, client, loading, writing, timer;
let selected = 0;

const grid = byId('board');
function puzzleValid(p,n){
 return typeof p.clues==='string'&&p.clues.length===n*n&&/^[.X0-4]+$/.test(p.clues)&&p.clues.includes('.');
}
function validBoard(b,g){
 const n=side();
 return typeof b==='string'&&b.length===n*n&&/^[012]+$/.test(b)&&puzzleValid(g,n)&&Array.from(b).every((v,i)=>g.clues[i]==='.'||v==='0');
}
function adjacent(i,n){return [i-n,i+n,i%n?i-1:-1,i%n<n-1?i+1:-1].filter(j=>j>=0&&j<n*n);}
function analyze(clues,board,n){
 const lit=new Set(),conflicts=new Set(),wrongWalls=new Set(),matchedWalls=new Set();
 for(let i=0;i<n*n;i++){
  if(board[i]!=='1'||clues[i]!=='.')continue;
  lit.add(i);
  for(const [dr,dc] of [[-1,0],[1,0],[0,-1],[0,1]]){
   for(let r=Math.floor(i/n)+dr,c=i%n+dc;r>=0&&r<n&&c>=0&&c<n&&clues[r*n+c]==='.';r+=dr,c+=dc){
    const j=r*n+c;lit.add(j);if(board[j]==='1'){conflicts.add(i);conflicts.add(j);}
   }
  }
 }
 for(let i=0;i<n*n;i++)if(/^[0-4]$/.test(clues[i])){
  const count=adjacent(i,n).filter(j=>board[j]==='1').length;
  if(count>Number(clues[i]))wrongWalls.add(i);
  if(count===Number(clues[i]))matchedWalls.add(i);
 }
 return {lit,conflicts,wrongWalls,matchedWalls};
}
let markMode=false;
function tiles(root,puzzle){
 const n=side(),cells=[];
 for(let i=0;i<n*n;i++){
  const white=puzzle.clues[i]==='.',node=document.createElement(white?'button':'span');
  node.className=white?'akari-cell':'akari-wall';
  node.dataset.index=String(i);
  if(white){
   node.type='button';
   node.onclick=()=>{select(i);edit(markMode?'2':'1');};
   node.oncontextmenu=e=>{e.preventDefault();select(i);edit('2');};
   node.onfocus=()=>select(i);
  }else if(puzzle.clues[i]!=='X')node.textContent=puzzle.clues[i];
  cells.push(node);
 }
 root.replaceChildren(...cells);
 return cells;
}
function select(i){
 if(!state||!Number.isInteger(i)||i<0||i>=state.cells.length||state.clues[i]!=='.')return;
 selected=i;paint();
}
function locked(){return !state||state.done||state.conflict||state.submitting;}
function edit(value){
 if(locked()||Date.now()>=state.expires||state.clues[selected]!=='.'||!['0','1','2'].includes(value))return;
 const next=state.board[selected]===value?'0':value;
 changed(state.board.slice(0,selected)+next+state.board.slice(selected+1));
}
function paint(){
 byId('flip').disabled=Boolean(loading||writing||state.conflict);
 const g=state,solved=g.done===true,n=side(),a=analyze(g.clues,g.board,n);
 grid.toggleAttribute('data-solved',solved);
 for(const id of ['undo','clear','submit','digits'])byId(id).hidden=solved;
 byId('solved-status').hidden=!solved;
 g.cells.forEach((cell,i)=>{
  const label='Row '+(Math.floor(i/n)+1)+', column '+(i%n+1);
  if(g.clues[i]!=='.'){
   cell.toggleAttribute('data-conflict',a.wrongWalls.has(i)&&!solved);
   cell.toggleAttribute('data-matched',a.matchedWalls.has(i));
   cell.setAttribute('aria-label',label+', wall'+(g.clues[i]==='X'?'':', '+g.clues[i]+' adjacent disco balls'));
   return;
  }
  const value=g.board[i];cell.dataset.value=value;
  cell.textContent=value==='2'?'×':'';
  cell.toggleAttribute('data-lit',a.lit.has(i));
  cell.toggleAttribute('data-selected',i===selected&&!solved);
  cell.toggleAttribute('data-conflict',a.conflicts.has(i)&&!solved);
  cell.setAttribute('aria-label',label+', '+({0:'empty',1:'disco ball',2:'marked empty'})[value]+(a.lit.has(i)?', lit':', unlit')+(a.conflicts.has(i)?', conflict':''));
  cell.setAttribute('aria-disabled',String(Boolean(locked())));
  cell.tabIndex=i===selected?0:-1;
 });
 byId('ball-mode').setAttribute('aria-pressed',String(!markMode));
 byId('mark-mode').setAttribute('aria-pressed',String(markMode));
 byId('ball-mode').disabled=byId('mark-mode').disabled=Boolean(locked());
 byId('count').textContent=a.lit.size+' / '+Array.from(g.clues).filter(c=>c==='.').length+' lit';
 byId('undo').disabled=Boolean(locked()||!g.history.length);
 byId('clear').disabled=Boolean(locked()||g.board===empty());
 byId('submit').disabled=Boolean(locked());
 byId('guest').hidden=byId('profile').hidden=Boolean(g.user||solved);
 byId('keep-board').hidden=byId('use-saved').hidden=!g.conflict;
}
byId('ball-mode').onclick=()=>{markMode=false;if(state)paint();};
byId('mark-mode').onclick=()=>{markMode=true;if(state)paint();};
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
  selected=0;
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
    selected=data.clues.indexOf('.');
    const g = state = {...data,user,hard,board:data.board ?? empty(),expires:Date.now()+lifetime,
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
  if (!client.matchesSession() || Date.now() >= state.expires) { if(!writing)void load(); return; }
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
    if (result.status === 'expired' || !client.matchesSession()) { reload = true; }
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
const themeSwitch = byId('settings-dark-mode');
byId('open-settings').addEventListener('click', () => {
  themeSwitch.checked = document.documentElement.dataset.theme === 'dark';
  settingsDialog.showModal();
});
themeSwitch.addEventListener('change', () => window.setDiscoTheme(themeSwitch.checked ? 'dark' : 'light'));
byId('cancel-settings').addEventListener('click', () => settingsDialog.close());
byId('how').onclick = () => {
  byId('help').showModal();
  byId('help').querySelector('.quiz-settings-content').scrollTop = 0;
};
byId('close-help').onclick = () => byId('help').close();
byId('clear').onclick = () => { if(!locked())byId('confirm').showModal(); };
byId('cancel-clear').onclick = () => byId('confirm').close();
byId('confirm-clear').onclick = () => { byId('confirm').close(); changed(empty()); };
byId('undo').onclick = () => {
  if (!locked() && state.history.length) {
    const previous = state.history.at(-1);
    state.history = state.history.slice(0,-1);
    changed(previous,true);
  }
};
byId('submit').onclick = () => {
  if(locked())return;
  const a=analyze(state.clues,state.board,side());
  if(a.lit.size!==Array.from(state.clues).filter(c=>c==='.').length){message('Light up every open cell before submitting.');return;}
  void save(true);
};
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
 if(delta){
  e.preventDefault();let i=selected+delta;
  while(i>=0&&i<n*n&&(Math.abs(delta)!==1||Math.floor(i/n)===Math.floor(selected/n))){
   if(state.clues[i]==='.'){select(i);state.cells[i].focus();break;}i+=delta;
  }
 }else if(['b','B','1'].includes(e.key)){e.preventDefault();edit('1');}
 else if(['x','X','2'].includes(e.key)){e.preventDefault();edit('2');}
 else if(['Backspace','Delete','0'].includes(e.key)){e.preventDefault();edit('0');}
};
for (const event of ['focus','pageshow','online','storage']) window.addEventListener(event,recheck);
document.addEventListener('visibilitychange',recheck);
setInterval(recheck,1000);
void load();
