import { createDiscoRpcClient } from '../shared/disco-rpc.js';
import { guestChallenge } from '../flag-quiz/turnstile.js';

const byId = id => document.getElementById(id);
const message = text => { byId('feedback').textContent = text; };
const modeKey = 'disco-battleships-mode';
let hard = false;
try { hard = sessionStorage.getItem(modeKey) === 'hard'; } catch { /* Optional. */ }
const side = () => hard ? 10 : 8;
const empty = (g=state) => g?.clues.givens ?? '0'.repeat(side()*side());
const endpoint = action => 'disco_battleships_' + (hard ? 'hard_' : '') + action;

const prefix = 'disco-battleships';
let state, client, loading, writing, timer;
let selected = 0;

const grid = byId('board');
const fleet=n=>n===8?[3,2,2,1,1,1]:[4,3,3,2,2,2,1,1,1,1];
const total=a=>a.reduce((s,v)=>s+v,0);
function puzzleValid(p,n){
 const c=p.clues;
 return !!c&&[c.rows,c.cols].every(a=>Array.isArray(a)&&a.length===n&&a.every(v=>Number.isInteger(v)&&v>=0&&v<=n)&&total(a)===total(fleet(n)))&&typeof c.givens==='string'&&c.givens.length===n*n&&/^[012]+$/.test(c.givens);
}
function validBoard(b,g){
 return typeof b==='string'&&b.length===side()*side()&&/^[012]+$/.test(b)&&puzzleValid(g,side())&&Array.from(g.clues.givens).every((v,i)=>v==='0'||b[i]===v);
}
function neighbors(i,n,diagonal=false){
 const r=Math.floor(i/n),c=i%n,near=[];
 for(let y=-1;y<=1;y++)for(let x=-1;x<=1;x++){
  if((x===0&&y===0)||(!diagonal&&x&&y)||r+y<0||r+y>=n||c+x<0||c+x>=n)continue;
  near.push((r+y)*n+c+x);
 }return near;
}
function analyze(g,n=side()){
 const board=g.board,errors=new Set(),groups=[],seen=new Set(),countRows=Array(n).fill(0),countCols=Array(n).fill(0);
 for(let i=0;i<n*n;i++)if(board[i]==='1'){
  countRows[Math.floor(i/n)]++;countCols[i%n]++;
  for(const j of neighbors(i,n,true))if(Math.floor(j/n)!==Math.floor(i/n)&&j%n!==i%n&&board[j]==='1'){errors.add(i);errors.add(j);}
  if(seen.has(i))continue;
  const cells=[i];seen.add(i);
  for(const j of cells)for(const k of neighbors(j,n))if(board[k]==='1'&&!seen.has(k)){seen.add(k);cells.push(k);}
  const straight=cells.every(k=>Math.floor(k/n)===Math.floor(i/n))||cells.every(k=>k%n===i%n);
  if(!straight||cells.length>Math.max(...fleet(n)))cells.forEach(k=>errors.add(k));
  groups.push(cells);
 }
 const complete=Array(5).fill(0);
 for(const cells of groups)if(cells.every(i=>!errors.has(i)&&neighbors(i,n,true).every(j=>board[j]!=='0')))complete[cells.length]++;
 for(let l=1;l<complete.length;l++)if(complete[l]>fleet(n).filter(x=>x===l).length){
  for(const cells of groups)if(cells.length===l&&cells.every(i=>neighbors(i,n,true).every(j=>board[j]!=='0')))cells.forEach(i=>errors.add(i));
 }
 return {errors,complete,countRows,countCols,groups};
}
let mode='1';
function tiles(root,puzzle){
 const n=side(),cells=[],nodes=[],rowClues=[],colClues=[];
 for(let y=-1;y<n;y++)for(let x=-1;x<n;x++){
  const inside=y>=0&&x>=0,node=document.createElement(inside?'button':'span');
  if(inside){
   const i=y*n+x;node.type='button';node.className='battleships-cell';node.dataset.index=String(i);
   node.onclick=()=>{select(i);edit(mode);};node.onfocus=()=>select(i);
   node.oncontextmenu=e=>{e.preventDefault();select(i);edit('2');};
   cells.push(node);
  }else{
   node.className='battleships-clue';
   if(y===-1&&x>=0){node.textContent=String(puzzle.clues.cols[x]);colClues.push(node);}
   if(x===-1&&y>=0){node.textContent=String(puzzle.clues.rows[y]);rowClues.push(node);}
  }nodes.push(node);
 }
 root.replaceChildren(...nodes);
 return {cells,rowClues,colClues};
}
function select(i){if(!state||!Number.isInteger(i)||i<0||i>=side()*side())return;selected=i;paint();}
function locked(){return !state||state.done||state.conflict||state.submitting;}
function edit(value){
 if(locked()||Date.now()>=state.expires||state.clues.givens[selected]!=='0'||!['0','1','2'].includes(value))return;
 changed(state.board.slice(0,selected)+(state.board[selected]===value?'0':value)+state.board.slice(selected+1));
}
function paint(){
 const g=state,solved=g.done===true,n=side(),a=analyze(g);
 byId('flip').disabled=Boolean(loading||writing||g.conflict);
 grid.toggleAttribute('data-solved',solved);
 for(const id of ['undo','clear','submit','entry-tools'])byId(id).hidden=solved;
 byId('solved-status').hidden=!solved;
 const count=total(a.countRows),target=total(fleet(n));
 g.cells.forEach((cell,i)=>{
  const v=g.board[i];cell.dataset.value=v;cell.toggleAttribute('data-given',g.clues.givens[i]!=='0');
  cell.toggleAttribute('data-selected',i===selected&&!solved);
  cell.toggleAttribute('data-conflict',a.errors.has(i)&&!solved);
  for(const [name,j,edge] of [['up',i-n,i<n],['down',i+n,i>=n*(n-1)],['left',i-1,i%n===0],['right',i+1,i%n===n-1]])cell.toggleAttribute('data-'+name,v==='1'&&!edge&&g.board[j]==='1');
  cell.setAttribute('aria-label','Row '+(Math.floor(i/n)+1)+', column '+(i%n+1)+', '+({0:'unknown',1:'disco ball',2:'water'})[v]+(g.clues.givens[i]!=='0'?', given':'')+(a.errors.has(i)?', conflict':''));
  cell.setAttribute('aria-disabled',String(Boolean(locked()||g.clues.givens[i]!=='0')));cell.tabIndex=i===selected?0:-1;
 });
 for(const [nodes,counts,targets] of [[g.rowClues,a.countRows,g.clues.rows],[g.colClues,a.countCols,g.clues.cols]])nodes.forEach((node,i)=>{
  node.toggleAttribute('data-matched',counts[i]===targets[i]);node.toggleAttribute('data-conflict',counts[i]>targets[i]);
  node.setAttribute('aria-label',counts[i]+' of '+targets[i]+' disco balls');
 });
 const items=[];
 for(let l=Math.max(...fleet(n));l>=1;l--){
  const required=fleet(n).filter(x=>x===l).length;
  if(!required)continue;
  const item=document.createElement('span');item.className='fleet-item';
  const picture=document.createElement('span');picture.className='fleet-balls';
  for(let i=0;i<l;i++){const img=document.createElement('img');img.src='/play/queens-star-battle/ball.svg';img.alt='';picture.append(img);}
  const label=document.createElement('span');label.textContent=(solved?required:a.complete[l])+'/'+required;
  item.setAttribute('aria-label',l+'-ball group, '+label.textContent+' confirmed');item.toggleAttribute('data-matched',solved||a.complete[l]===required);
  item.append(picture,label);items.push(item);
 }
 byId('fleet').replaceChildren(...items);
 byId('ball-mode').setAttribute('aria-pressed',String(mode==='1'));byId('water-mode').setAttribute('aria-pressed',String(mode==='2'));
 for(const id of ['ball-mode','water-mode','erase'])byId(id).disabled=Boolean(locked());
 byId('count').textContent=count+' / '+target+' balls';
 byId('undo').disabled=Boolean(locked()||!g.history.length);byId('clear').disabled=Boolean(locked()||g.board===empty());
 byId('submit').disabled=Boolean(locked());byId('guest').hidden=byId('profile').hidden=Boolean(g.user||solved);byId('keep-board').hidden=byId('use-saved').hidden=!g.conflict;
}
byId('ball-mode').onclick=()=>{mode='1';if(state)paint();};
byId('water-mode').onclick=()=>{mode='2';if(state)paint();};
byId('erase').onclick=()=>edit('0');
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
    const g = state = {...data,user,hard,board:data.board ?? empty(data),expires:Date.now()+lifetime,
      ...tiles(byId('board'),data)};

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
      g.board = (result.board ?? board).replaceAll('0','2');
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
  if(total(analyze(state).countRows)!==total(fleet(side()))){message('Place every disco ball before submitting.');return;}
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
 const n=side(),d={ArrowLeft:-1,ArrowRight:1,ArrowUp:-n,ArrowDown:n}[e.key];
 if(d){e.preventDefault();const i=selected+d;if(i>=0&&i<n*n&&(Math.abs(d)!==1||Math.floor(i/n)===Math.floor(selected/n))){select(i);state.cells[i].focus();}}
 else if(['b','B','1'].includes(e.key)){e.preventDefault();edit('1');}
 else if(['w','W','2'].includes(e.key)){e.preventDefault();edit('2');}
 else if(['Backspace','Delete','0'].includes(e.key)){e.preventDefault();edit('0');}
};
for (const event of ['focus','pageshow','online','storage']) window.addEventListener(event,recheck);
document.addEventListener('visibilitychange',recheck);
setInterval(recheck,1000);
void load();
