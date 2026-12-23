import { createDiscoRpcClient } from '../shared/disco-rpc.js';
import { guestChallenge } from '../flag-quiz/turnstile.js';

const byId = id => document.getElementById(id);
const message = text => { byId('feedback').textContent = text; };
const modeKey = 'disco-slitherlink-mode';
let hard = false;
try { hard = sessionStorage.getItem(modeKey) === 'hard'; } catch { /* Optional. */ }
const side = () => hard ? 10 : 7;
const empty = () => '0'.repeat(2*side()*(side()+1));
const endpoint = action => 'disco_slitherlink_' + (hard ? 'hard_' : '') + action;

const prefix = 'disco-slitherlink';
let state, client, loading, writing, timer;
let selected = 0;

const grid = byId('board');
function geometry(n){
 const range=k=>Array.from({length:k},(_,i)=>i),h=(r,c)=>r*n+c,v=(r,c)=>n*(n+1)+r*(n+1)+c,p=(r,c)=>r*(n+1)+c;
 const edges=[...range(n+1).flatMap(r=>range(n).map(c=>[p(r,c),p(r,c+1)])),...range(n).flatMap(r=>range(n+1).map(c=>[p(r,c),p(r+1,c)]))];
 const cells=range(n*n).map(i=>{const r=Math.floor(i/n),c=i%n;return [h(r,c),h(r+1,c),v(r,c),v(r,c+1)];});
 const vertices=range((n+1)**2).map(()=>[]);edges.forEach((a,i)=>a.forEach(k=>vertices[k].push(i)));
 return {edges,cells,vertices,h,v,p};
}
function puzzleValid(p,n){return typeof p.clues==='string'&&p.clues.length===n*n&&/^[.0-3]+$/.test(p.clues)&&/[0-3]/.test(p.clues);}
function validBoard(b,g){return typeof b==='string'&&b.length===2*side()*(side()+1)&&/^[012]+$/.test(b)&&puzzleValid(g,side());}
function analyze(g,n=side()){
 const geo=geometry(n),b=g.board,errors=new Set(),matched=new Set(),wrong=new Set(),degree=geo.vertices.map(a=>a.filter(i=>b[i]==='1').length);
 let count=0;for(let i=0;i<b.length;i++)if(b[i]==='1')count++;
 geo.vertices.forEach((a,i)=>{if(degree[i]>2||(degree[i]===1&&a.every(k=>b[k]!=='0')))a.filter(k=>b[k]==='1').forEach(k=>errors.add(k));});
 geo.cells.forEach((a,i)=>{if(g.clues[i]==='.')return;const target=Number(g.clues[i]),on=a.filter(k=>b[k]==='1').length,open=a.filter(k=>b[k]==='0').length;
  if(on>target||on+open<target)wrong.add(i);else if(on===target)matched.add(i);
 });
 const seen=new Set(),groups=[];
 for(let i=0;i<b.length;i++)if(b[i]==='1'&&!seen.has(i)){
  const group=[i];seen.add(i);
  for(const j of group)for(const p of geo.edges[j])for(const k of geo.vertices[p])if(b[k]==='1'&&!seen.has(k)){seen.add(k);group.push(k);}
  const closed=group.every(j=>geo.edges[j].every(p=>degree[p]===2));groups.push({group,closed});
 }
 for(const x of groups)if(x.closed&&groups.length>1)x.group.forEach(i=>errors.add(i));
 const loop=count>0&&groups.length===1&&groups[0].closed;
 const complete=loop&&errors.size===0&&wrong.size===0&&matched.size===g.clues.replaceAll('.','').length;
 return {errors,matched,wrong,degree,count,loop,complete};
}
let mode='1',drag=null;
function tiles(root,puzzle){
 const n=side(),geo=geometry(n),cells=[],dots=[],clueNodes=[],nodes=[],coords=[];
 for(let r=0;r<=2*n;r++)for(let c=0;c<=2*n;c++){
  const evenR=r%2===0,evenC=c%2===0,isEdge=evenR!==evenC,node=document.createElement(isEdge?'button':'span');
  if(isEdge){
   const i=evenR?geo.h(r/2,(c-1)/2):geo.v((r-1)/2,c/2);
   node.type='button';node.className='slitherlink-edge '+(evenR?'edge-horizontal':'edge-vertical');node.dataset.index=String(i);
   node.onclick=e=>{if(!e||e.detail===0){select(i);edit(mode);}};
   node.oncontextmenu=e=>{e.preventDefault();select(i);edit('2');};
   node.onfocus=()=>select(i);cells[i]=node;coords[i]=[r,c];
  }else if(evenR){
   node.className='slitherlink-dot';node.setAttribute('aria-hidden','true');dots.push(node);
  }else{
   const i=((r-1)/2)*n+(c-1)/2,value=puzzle.clues[i];
   node.className='slitherlink-clue';node.dataset.clue=value;node.textContent=value==='.'?'':value;clueNodes.push(node);
  }
  nodes.push(node);
 }
 root.replaceChildren(...nodes);return {cells,dots,clueNodes,coords};
}
function select(i){if(!state||!Number.isInteger(i)||i<0||i>=state.cells.length)return;selected=i;paint();}
function locked(){return !state||state.done||state.conflict||state.submitting;}
function edit(value,force=false,undo=false){
 if(locked()||Date.now()>=state.expires||!['0','1','2'].includes(value))return;
 changed(state.board.slice(0,selected)+(!force&&state.board[selected]===value?'0':value)+state.board.slice(selected+1),undo);
}
function paint(){
 const g=state,solved=g.done===true,a=analyze(g);
 byId('flip').disabled=Boolean(loading||writing||g.conflict);
 grid.toggleAttribute('data-solved',solved);
 for(const id of ['undo','clear','submit','entry-tools'])byId(id).hidden=solved;
 byId('solved-status').hidden=!solved;
 g.cells.forEach((cell,i)=>{
  const v=g.board[i];cell.dataset.value=v;cell.toggleAttribute('data-selected',i===selected&&!solved);
  cell.toggleAttribute('data-conflict',a.errors.has(i)&&!solved);
  const [r,c]=g.coords[i];cell.setAttribute('aria-label',(r%2?'Vertical':'Horizontal')+' edge, row '+(Math.floor(r/2)+1)+', column '+(Math.floor(c/2)+1)+', '+({0:'unknown',1:'line',2:'excluded'})[v]);
  cell.setAttribute('aria-disabled',String(Boolean(locked())));cell.tabIndex=i===selected?0:-1;
 });
 g.dots.forEach((dot,i)=>{dot.toggleAttribute('data-active',a.degree[i]>0);dot.toggleAttribute('data-conflict',a.degree[i]>2&&!solved);});
 g.clueNodes.forEach((node,i)=>{node.toggleAttribute('data-matched',a.matched.has(i));node.toggleAttribute('data-conflict',a.wrong.has(i)&&!solved);});
 byId('line-mode').setAttribute('aria-pressed',String(mode==='1'));byId('exclude-mode').setAttribute('aria-pressed',String(mode==='2'));
 for(const id of ['line-mode','exclude-mode','erase'])byId(id).disabled=Boolean(locked());
 byId('count').textContent=a.matched.size+' / '+g.clues.replaceAll('.','').length+' clues';
 byId('undo').disabled=Boolean(locked()||!g.history.length);byId('clear').disabled=Boolean(locked()||g.board===empty());
 byId('submit').disabled=Boolean(locked());byId('guest').hidden=byId('profile').hidden=Boolean(g.user||solved);byId('keep-board').hidden=byId('use-saved').hidden=!g.conflict;
}
byId('line-mode').onclick=()=>{mode='1';if(state)paint();};
byId('exclude-mode').onclick=()=>{mode='2';if(state)paint();};
byId('erase').onclick=()=>edit('0');
function edgeAt(node){const e=node?.closest?.('.slitherlink-edge');return e&&grid.contains(e)?Number(e.dataset.index):-1;}
function dragEdge(i){
 if(!drag||drag.game!==state||i<0||drag.seen.has(i)||locked())return;
 drag.seen.add(i);select(i);const before=state.board;edit(drag.value,true,drag.edited);if(state.board!==before)drag.edited=true;
}
grid.onpointerdown=e=>{
 if(e.button!==0||locked()||drag)return;
 const i=edgeAt(e.target);if(i<0)return;e.preventDefault();
 drag={id:e.pointerId,game:state,value:state.board[i]===mode?'0':mode,seen:new Set(),edited:false,x:e.clientX,y:e.clientY};
 grid.setPointerCapture?.(e.pointerId);dragEdge(i);
};
grid.onpointermove=e=>{
 if(!drag||drag.id!==e.pointerId)return;
 const dx=e.clientX-drag.x,dy=e.clientY-drag.y,steps=Math.max(1,Math.ceil(Math.hypot(dx,dy)/5));
 for(let k=1;k<=steps;k++)dragEdge(edgeAt(document.elementFromPoint(drag.x+dx*k/steps,drag.y+dy*k/steps)));
 drag.x=e.clientX;drag.y=e.clientY;
};
function endDrag(e){if(drag?.id===e.pointerId)drag=null;}
grid.onpointerup=grid.onpointercancel=grid.onlostpointercapture=endDrag;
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
  drag=null;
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
  if(!analyze(state).complete){message('Complete one loop and match every clue before submitting.');return;}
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
 const [r,c]=state.coords[selected],d={ArrowLeft:[0,-1],ArrowRight:[0,1],ArrowUp:[-1,0],ArrowDown:[1,0]}[e.key];
 if(d){
  e.preventDefault();const candidates=state.coords.map(([y,x],i)=>({i,dy:y-r,dx:x-c})).filter(p=>d[0]?p.dy*d[0]>0:p.dx*d[1]>0);
  candidates.sort((a,b)=>(Math.abs(a.dy)+Math.abs(a.dx))-(Math.abs(b.dy)+Math.abs(b.dx))||(d[0]?Math.abs(a.dx)-Math.abs(b.dx):Math.abs(a.dy)-Math.abs(b.dy)));
  if(candidates.length){select(candidates[0].i);state.cells[selected].focus();}
 }else if(['l','L','1'].includes(e.key)){e.preventDefault();edit('1');}
 else if(['x','X','2'].includes(e.key)){e.preventDefault();edit('2');}
 else if(['Backspace','Delete','0'].includes(e.key)){e.preventDefault();edit('0');}
};
for (const event of ['focus','pageshow','online','storage']) window.addEventListener(event,recheck);
document.addEventListener('visibilitychange',recheck);
setInterval(recheck,1000);
void load();
