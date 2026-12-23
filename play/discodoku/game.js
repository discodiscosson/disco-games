import { createDiscoRpcClient } from '../shared/disco-rpc.js';
import { guestChallenge } from '../flag-quiz/turnstile.js';

const byId = id => document.getElementById(id);
const message = text => { byId('feedback').textContent = text; };
const modeKey = 'disco-discodoku-mode';
let hard = false;
try { hard = sessionStorage.getItem(modeKey) === 'hard'; } catch { /* Optional. */ }
const side = () => hard ? 9 : 6;
const empty = () => '0'.repeat(side()*side()*3);
const endpoint = action => 'disco_discodoku_' + (hard ? 'hard_' : '') + action;

const prefix = 'disco-discodoku';
let state, client, loading, writing, timer;
let selected = 0;

const grid = byId('board');
function cageMap(clues,n){
 const ids=Array(n*n).fill(-1);clues.forEach((c,k)=>c.slice(2).forEach(i=>ids[i]=k));return ids;
}
function puzzleValid(p,n){
 const c=p.clues;if(!Array.isArray(c)||!c.length||c.length>n*n)return false;
 const seen=new Set();
 for(const cage of c){
  if(!Array.isArray(cage)||cage.length<3||cage.length>5||!cage.every(Number.isInteger))return false;
  const [t,o,...cells]=cage;
  if(t<1||t>729||o<0||o>4||(o===0)!==(cells.length===1)||(o>=3&&cells.length!==2))return false;
  for(const i of cells){if(i<0||i>=n*n||seen.has(i))return false;seen.add(i);}
 }
 return seen.size===n*n;
}
function matches(a,t,o){return o===0?a.length===1&&a[0]===t:o===1?a.reduce((s,v)=>s+v,0)===t:o===2?a.reduce((s,v)=>s*v,1)===t:o===3?Math.abs(a[0]-a[1])===t:Math.max(...a)===t*Math.min(...a);}
const token=(b,i)=>parseInt(b.slice(i*3,i*3+3),16);
const digit=(b,i)=>{const v=token(b,i);return v<=9?v:0;};
const encode=v=>v.toString(16).padStart(3,'0');
function validBoard(b,g){
 const n=side();
 return typeof b==='string'&&b.length===n*n*3&&/^[0-9a-f]+$/.test(b)&&puzzleValid(g,n)&&Array.from({length:n*n},(_,i)=>token(b,i)).every(v=>v<=n||(v>=513&&v<=512+(1<<n)-1));
}
let notes=false;
function tiles(root,puzzle){
 const n=side(),cells=[],ids=cageMap(puzzle.clues,n);
 for(let i=0;i<n*n;i++){
  const node=document.createElement('button');node.type='button';node.className='discodoku-cell';node.dataset.index=String(i);
  node.onclick=()=>select(i);node.onfocus=()=>select(i);
  for(const [name,j,edge] of [['top',i-n,i<n],['bottom',i+n,i>=n*(n-1)],['left',i-1,i%n===0],['right',i+1,i%n===n-1]])if(edge||ids[i]!==ids[j])node.dataset[name]='';
  const cage=puzzle.clues[ids[i]];
  if(i===Math.min(...cage.slice(2)))node.dataset.clue=String(cage[0])+['','+','×','−','÷'][cage[1]];
  cells.push(node);
 }
 root.replaceChildren(...cells);
 const keys=[];
 for(let v=1;v<=n;v++){
  const button=document.createElement('button');button.type='button';button.className='button discodoku-digit';button.dataset.value=String(v);button.textContent=String(v);button.onclick=()=>edit(v);keys.push(button);
 }
 byId('digits').replaceChildren(...keys);
 return cells;
}
function select(i){if(!state||!Number.isInteger(i)||i<0||i>=side()*side())return;selected=i;paint();}
function locked(){return !state||state.done||state.conflict||state.submitting;}
function edit(value){
 if(locked()||Date.now()>=state.expires||!Number.isInteger(value)||value<0||value>side())return;
 let v=value;
 if(notes&&value){
  const old=token(state.board,selected),mask=old>=513?old-512:0;
  const next=mask^(1<<(value-1));v=next?512+next:0;
 }
 const at=selected*3;changed(state.board.slice(0,at)+encode(v)+state.board.slice(at+3));
}
function analyze(g){
 const errors=new Set(),matched=new Set(),related=new Set(),n=side();
 for(let i=0;i<n;i++)for(const line of [Array.from({length:n},(_,j)=>i*n+j),Array.from({length:n},(_,j)=>j*n+i)]){
  for(const k of line){const v=digit(g.board,k);if(v&&line.some(j=>j!==k&&digit(g.board,j)===v))errors.add(k);}
  if(line.includes(selected))line.forEach(k=>related.add(k));
 }
 for(const [t,o,...cells] of g.clues){
  const a=cells.map(i=>digit(g.board,i));
  if(a.every(Boolean)){if(matches(a,t,o))matched.add(Math.min(...cells));else cells.forEach(i=>errors.add(i));}
 }
 return {errors,matched,related};
}
function paint(){
 const g=state,solved=g.done===true,n=side(),a=analyze(g);
 byId('flip').disabled=Boolean(loading||writing||g.conflict);
 grid.toggleAttribute('data-solved',solved);
 for(const id of ['undo','clear','submit','digits','entry-tools'])byId(id).hidden=solved;
 byId('solved-status').hidden=!solved;
 let filled=0;
 g.cells.forEach((cell,i)=>{
  const v=token(g.board,i),d=digit(g.board,i);if(d)filled++;
  cell.dataset.value=String(d);cell.textContent=d?String(d):'';
  if(v>=513){const marks=document.createElement('span');marks.className='discodoku-marks';
   for(let j=1;j<=9;j++){const t=document.createElement('span');t.textContent=(v-512)&(1<<(j-1))?String(j):'';marks.append(t);}cell.append(marks);
  }
  cell.toggleAttribute('data-selected',i===selected&&!solved);
  cell.toggleAttribute('data-related',a.related.has(i)&&!solved);
  cell.toggleAttribute('data-duplicate',a.errors.has(i)&&!solved);
  cell.toggleAttribute('data-matched',a.matched.has(i));
  cell.setAttribute('aria-label','Row '+(Math.floor(i/n)+1)+', column '+(i%n+1)+', '+(cell.dataset.clue?'Cage '+cell.dataset.clue+', ':'')+(d|| (v>=513?'notes '+Array.from({length:n},(_,j)=>j+1).filter(j=>(v-512)&(1<<(j-1))).join(', '):'empty')));
  cell.setAttribute('aria-disabled',String(Boolean(locked())));cell.tabIndex=i===selected?0:-1;
 });
 for(const b of byId('digits').children)b.disabled=Boolean(locked());
 byId('notes').setAttribute('aria-pressed',String(notes));byId('notes').disabled=byId('erase').disabled=Boolean(locked());
 byId('count').textContent=filled+' / '+n*n+' filled';
 byId('undo').disabled=Boolean(locked()||!g.history.length);byId('clear').disabled=Boolean(locked()||g.board===empty());
 byId('submit').disabled=Boolean(locked());byId('guest').hidden=byId('profile').hidden=Boolean(g.user||solved);byId('keep-board').hidden=byId('use-saved').hidden=!g.conflict;
}
byId('notes').onclick=()=>{notes=!notes;if(state)paint();};
byId('erase').onclick=()=>edit(0);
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
  return [g.hard ? prefix+'-hard' : prefix,id || 'unsigned',g.day,JSON.stringify(g.clues)].join(':');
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
      message('This week’s puzzle is unavailable.');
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
  if(state.cells.some((c,i)=>!digit(state.board,i))){message('Fill every cell before submitting.');return;}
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
 if(delta){e.preventDefault();let i=selected+delta;
  while(i>=0&&i<n*n&&(Math.abs(delta)!==1||Math.floor(i/n)===Math.floor(selected/n))){
   select(i);state.cells[i].focus();break;
  }
 }else if(/^[1-9]$/.test(e.key)){e.preventDefault();edit(Number(e.key));}
 else if(['Backspace','Delete','0'].includes(e.key)){e.preventDefault();edit(0);}
 else if(['n','N'].includes(e.key)){e.preventDefault();notes=!notes;paint();}
};
for (const event of ['focus','pageshow','online','storage']) window.addEventListener(event,recheck);
document.addEventListener('visibilitychange',recheck);
setInterval(recheck,1000);
void load();
