import { createDiscoRpcClient } from '../shared/disco-rpc.js';
import { guestChallenge } from '../flag-quiz/turnstile.js';

const byId = id => document.getElementById(id);
const message = text => { byId('feedback').textContent = text; };
const modeKey = 'disco-kakuro-mode';
let hard = false;
try { hard = sessionStorage.getItem(modeKey) === 'hard'; } catch { /* Optional. */ }
const side = () => hard ? 10 : 7;
const empty = () => '0'.repeat(side()*side()*3);
const endpoint = action => 'disco_kakuro_' + (hard ? 'hard_' : '') + action;

const prefix = 'disco-kakuro';
let state, client, loading, writing, timer;
let selected = 0;

const grid = byId('board');
function runList(clues,n){
 const out=[];
 for(let i=0;i<clues.length;i++)if(clues[i]>=0){
  for(const [step,sum] of [[1,Math.floor(clues[i]/100)],[n,clues[i]%100]]){
   const cells=[];for(let j=i+step;j<n*n&&(step!==1||Math.floor(j/n)===Math.floor(i/n))&&clues[j]===-1;j+=step)cells.push(j);
   if(cells.length)out.push({i,step,sum,cells});
  }
 }
 return out;
}
function puzzleValid(p,n){
 const c=p.clues;
 if(!Array.isArray(c)||c.length!==n*n||c.some(x=>!Number.isInteger(x)||x< -1||x>4545)||!c.includes(-1))return false;
 const runs=runList(c,n);
 return runs.every(r=>r.cells.length>=2&&r.cells.length<=9&&r.sum>=r.cells.length*(r.cells.length+1)/2&&r.sum<=r.cells.length*(19-r.cells.length)/2)&&c.every((x,i)=>x!==-1||runs.filter(r=>r.cells.includes(i)).length===2);
}
const token=(b,i)=>parseInt(b.slice(i*3,i*3+3),16);
const digit=(b,i)=>{const v=token(b,i);return v<=9?v:0;};
const encode=v=>v.toString(16).padStart(3,'0');
function validBoard(b,g){
 const n=side();
 return typeof b==='string'&&b.length===n*n*3&&/^[0-9a-f]+$/.test(b)&&puzzleValid(g,n)&&g.clues.every((c,i)=>{
  const v=token(b,i);return c!==-1?v===0:v<=9||(v>=513&&v<=1023);
 });
}
let notes=false;
function tiles(root,puzzle){
 const n=side(),cells=[];
 for(let i=0;i<n*n;i++){
  const c=puzzle.clues[i],node=document.createElement(c===-1?'button':'span');node.dataset.index=String(i);
  if(c===-1){
   node.type='button';node.className='kakuro-cell';node.onclick=()=>select(i);node.onfocus=()=>select(i);
  }else{
   node.className='kakuro-wall';const right=Math.floor(c/100),down=c%100;
   if(c){
    node.classList.add('kakuro-clue');
    for(const [kind,v] of [['right',right],['down',down]])if(v){const t=document.createElement('span');t.className='sum-'+kind;t.textContent=String(v);node.append(t);}
    node.setAttribute('aria-label',(right?'Across '+right+' ':'')+(down?'Down '+down:''));
   }else node.setAttribute('aria-hidden','true');
  }
  cells.push(node);
 }
 root.replaceChildren(...cells);
 const keys=[];
 for(let v=1;v<=9;v++){
  const button=document.createElement('button');button.type='button';button.className='button kakuro-digit';button.dataset.value=String(v);button.textContent=String(v);
  button.onclick=()=>edit(v);keys.push(button);
 }
 byId('digits').replaceChildren(...keys);
 return cells;
}
function select(i){
 if(!state||!Number.isInteger(i)||state.clues[i]!==-1)return;selected=i;paint();
}
function locked(){return !state||state.done||state.conflict||state.submitting;}
function edit(value){
 if(locked()||Date.now()>=state.expires||state.clues[selected]!==-1||!Number.isInteger(value)||value<0||value>9)return;
 let v=value;
 if(notes&&value){
  const old=token(state.board,selected),mask=old>=513?old-512:0;
  const next=mask^(1<<(value-1));v=next?512+next:0;
 }
 const at=selected*3;changed(state.board.slice(0,at)+encode(v)+state.board.slice(at+3));
}
function analyze(g){
 const errors=new Set(),matched=new Set(),clues=new Set(),related=new Set();
 for(const r of runList(g.clues,side())){
  const a=r.cells.map(i=>digit(g.board,i)),filled=a.filter(Boolean),sum=filled.reduce((s,v)=>s+v,0);
  if(sum>r.sum||new Set(filled).size!==filled.length||(filled.length===a.length&&sum!==r.sum)){r.cells.forEach(i=>{if(digit(g.board,i))errors.add(i)});clues.add(r.i+':'+r.step);}
  else if(filled.length===a.length&&sum===r.sum)matched.add(r.i+':'+r.step);
  if(r.cells.includes(selected))r.cells.forEach(i=>related.add(i));
 }
 return {errors,matched,clues,related};
}
function paint(){
 const g=state,solved=g.done===true,n=side(),a=analyze(g);
 byId('flip').disabled=Boolean(loading||writing||g.conflict);
 grid.toggleAttribute('data-solved',solved);
 for(const id of ['undo','clear','submit','digits','entry-tools'])byId(id).hidden=solved;
 byId('solved-status').hidden=!solved;
 let filled=0,total=0;
 g.cells.forEach((cell,i)=>{
  if(g.clues[i]!==-1){
   for(const [kind,step] of [['right',1],['down',n]]){const el=cell.querySelector('.sum-'+kind);if(el){el.toggleAttribute('data-error',a.clues.has(i+':'+step)&&!solved);el.toggleAttribute('data-matched',a.matched.has(i+':'+step));}}return;
  }
  total++;const v=token(g.board,i),d=digit(g.board,i);if(d)filled++;
  cell.dataset.value=String(d);cell.textContent=d?String(d):'';
  if(v>=513){const marks=document.createElement('span');marks.className='kakuro-marks';
   for(let j=1;j<=9;j++){const t=document.createElement('span');t.textContent=(v-512)&(1<<(j-1))?String(j):'';marks.append(t);}cell.append(marks);
  }
  cell.toggleAttribute('data-selected',i===selected&&!solved);
  cell.toggleAttribute('data-related',a.related.has(i)&&!solved);
  cell.toggleAttribute('data-duplicate',a.errors.has(i)&&!solved);
  cell.setAttribute('aria-label','Row '+(Math.floor(i/n)+1)+', column '+(i%n+1)+', '+(d|| (v>=513?'notes '+Array.from({length:9},(_,j)=>j+1).filter(j=>(v-512)&(1<<(j-1))).join(', '):'empty')));
  cell.setAttribute('aria-disabled',String(Boolean(locked())));cell.tabIndex=i===selected?0:-1;
 });
 for(const b of byId('digits').children)b.disabled=Boolean(locked());
 byId('notes').setAttribute('aria-pressed',String(notes));byId('notes').disabled=byId('erase').disabled=Boolean(locked());
 byId('count').textContent=filled+' / '+total+' filled';
 byId('undo').disabled=Boolean(locked()||!g.history.length);byId('clear').disabled=Boolean(locked()||g.board===empty());
 byId('submit').disabled=Boolean(locked());
 byId('guest').hidden=byId('profile').hidden=Boolean(g.user||solved);byId('keep-board').hidden=byId('use-saved').hidden=!g.conflict;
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
    selected=data.clues.indexOf(-1);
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
  if(state.clues.some((c,i)=>c===-1&&!digit(state.board,i))){message('Fill every open cell before submitting.');return;}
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
   if(state.clues[i]===-1){select(i);state.cells[i].focus();break;}i+=delta;
  }
 }else if(/^[1-9]$/.test(e.key)){e.preventDefault();edit(Number(e.key));}
 else if(['Backspace','Delete','0'].includes(e.key)){e.preventDefault();edit(0);}
 else if(['n','N'].includes(e.key)){e.preventDefault();notes=!notes;paint();}
};
for (const event of ['focus','pageshow','online','storage']) window.addEventListener(event,recheck);
document.addEventListener('visibilitychange',recheck);
setInterval(recheck,1000);
void load();
