import { createDiscoRpcClient } from '../shared/disco-rpc.js';
import { guestChallenge } from '../flag-quiz/turnstile.js';

const byId = id => document.getElementById(id);
const message = text => { byId('feedback').textContent = text; };
const modeKey = 'disco-skyscrapers-mode';
let hard = false;
try { hard = sessionStorage.getItem(modeKey) === 'hard'; } catch { /* Optional. */ }
// Only the initial view is selected here. The server verifies each mode separately.
if (/^#daily-(normal|hard)$/.test(globalThis.location?.hash)) {
  hard = location.hash === '#daily-hard';
  history.replaceState(history.state, '', location.pathname + location.search);
  try { sessionStorage.setItem(modeKey, hard ? 'hard' : 'normal'); } catch { /* Optional. */ }
}
const side = () => hard ? 6 : 4;
const empty = () => '0'.repeat(side()*side());
const endpoint = action => 'disco_skyscrapers_' + (hard ? 'hard_' : '') + action;

const prefix = 'disco-skyscrapers';
let state, client, loading, writing, timer;
let selected = 0;

const grid = byId('board');
function puzzleValid(p,n){
  return typeof p.clues==='string' && p.clues.length===4*n && Array.from(p.clues).every(c=>/^[1-6]$/.test(c)&&Number(c)<=n);
}
function validBoard(b){
  const n=side();
  return typeof b==='string'&&b.length===n*n&&Array.from(b).every(c=>/^[0-6]$/.test(c)&&Number(c)<=n);
}
function tiles(root,puzzle){
  const n=side(),cells=[],nodes=[];
  for(let r=-1;r<=n;r++)for(let c=-1;c<=n;c++){
    const inside=r>=0&&r<n&&c>=0&&c<n;
    const node=document.createElement(inside?'button':'span');
    if(inside){
      const i=r*n+c;
      node.className='sky-cell';node.type='button';node.dataset.index=String(i);
      node.onclick=()=>{if(state)select(i);};
      node.onfocus=()=>{if(state)select(i);};
      cells.push(node);
    }else{
      const clue=r===-1&&c>=0&&c<n?[c,'Top, column '+(c+1)]:
        r===n&&c>=0&&c<n?[n+c,'Bottom, column '+(c+1)]:
        c===-1&&r>=0&&r<n?[2*n+r,'Left, row '+(r+1)]:
        c===n&&r>=0&&r<n?[3*n+r,'Right, row '+(r+1)]:null;
      node.className='sky-clue';
      if(clue){node.textContent=puzzle.clues[clue[0]];node.setAttribute('aria-label',clue[1]+': '+node.textContent);}
      else node.setAttribute('aria-hidden','true');
    }
    nodes.push(node);
  }
  root.replaceChildren(...nodes);
  const keys=[];
  for(let v=1;v<=n;v++){
    const button=document.createElement('button');button.type='button';button.className='button sky-digit';
    button.dataset.value=String(v);button.textContent=String(v);button.setAttribute('aria-label','Enter '+v);
    button.onclick=()=>edit(String(v));keys.push(button);
  }
  const erase=document.createElement('button');erase.type='button';erase.className='button sky-erase';erase.textContent='Erase';
  erase.onclick=()=>edit('0');keys.push(erase);
  byId('digits').replaceChildren(...keys);
  return cells;
}
function select(i){
  if(!state||!Number.isInteger(i)||i<0||i>=state.cells.length)return;
  selected=i;
  paint();
}
function locked(){
  return !state||state.done||state.conflict||state.submitting;
}
function edit(value){
  if(locked()||Date.now()>=state.expires)return;
  if(!/^[0-6]$/.test(value)||Number(value)>side())return;
  changed(state.board.slice(0,selected)+value+state.board.slice(selected+1));
}
function duplicateCells(board,n){
  const repeated=new Set();
  for(let line=0;line<n;line++)for(const indices of [
    Array.from({length:n},(_,i)=>line*n+i),Array.from({length:n},(_,i)=>i*n+line)
  ]){
    const seen=new Map();
    for(const i of indices){
      const v=board[i];if(v==='0')continue;
      if(seen.has(v)){repeated.add(i);repeated.add(seen.get(v));}
      else seen.set(v,i);
    }
  }
  return repeated;
}
function paint(){
  byId('flip').disabled=Boolean(loading||writing||state.conflict);
  const g=state,solved=g.done===true,n=side(),duplicates=duplicateCells(g.board,n);
  grid.toggleAttribute('data-solved',solved);
  for(const id of ['undo','clear','submit','digits'])byId(id).hidden=solved;
  byId('solved-status').hidden=!solved;
  g.cells.forEach((cell,i)=>{
    const value=g.board[i];cell.textContent=value==='0'?'':value;cell.dataset.value=value;
    cell.toggleAttribute('data-selected',i===selected&&!solved);
    cell.toggleAttribute('data-duplicate',duplicates.has(i)&&!solved);
    cell.setAttribute('aria-label','Row '+(Math.floor(i/n)+1)+', column '+(i%n+1)+', '+(value==='0'?'empty':value)+(duplicates.has(i)?', repeated height':''));
    cell.setAttribute('aria-current',String(i===selected&&!solved));
    cell.setAttribute('aria-disabled',String(Boolean(locked())));
    cell.tabIndex=i===selected?0:-1;
  });
  for(const button of byId('digits').children)button.disabled=Boolean(locked());
  byId('count').textContent=g.board.replaceAll('0','').length+' / '+n*n+' filled';
  byId('undo').disabled=Boolean(locked()||!g.history.length);
  byId('clear').disabled=Boolean(locked()||g.board===empty());
  byId('submit').disabled=Boolean(locked());
  byId('guest').hidden=byId('profile').hidden=Boolean(g.user||solved);
  byId('keep-board').hidden=byId('use-saved').hidden=!g.conflict;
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
    selected=0;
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
  if(state.board.includes('0')){message('Fill every cell before submitting.');return;}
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
    e.preventDefault();const i=selected+delta;
    if(i>=0&&i<n*n&&(Math.abs(delta)!==1||Math.floor(i/n)===Math.floor(selected/n))){
      select(i);state.cells[i].focus();
    }
  }else if(/^[1-6]$/.test(e.key)&&Number(e.key)<=n){e.preventDefault();edit(e.key);}
  else if(['Backspace','Delete','0'].includes(e.key)){e.preventDefault();edit('0');}
};
for (const event of ['focus','pageshow','online','storage']) window.addEventListener(event,recheck);
document.addEventListener('visibilitychange',recheck);
setInterval(recheck,1000);
void load();
