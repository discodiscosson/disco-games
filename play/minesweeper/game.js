import { createDiscoRpcClient } from '../shared/disco-rpc.js';
import { guestChallenge } from '../flag-quiz/turnstile.js';

const byId=id=>document.getElementById(id);
const message=text=>{byId('feedback').textContent=text;};
const modeKey='disco-minesweeper-mode';
let hard=false;
try {hard=sessionStorage.getItem(modeKey)==='hard';} catch {}
// Only the initial view is selected here. The server verifies each mode separately.
if (/^#daily-(normal|hard)$/.test(globalThis.location?.hash)) {
  hard = location.hash === '#daily-hard';
  history.replaceState(history.state, '', location.pathname + location.search);
  try { sessionStorage.setItem(modeKey, hard ? 'hard' : 'normal'); } catch { /* Optional. */ }
}
const side=()=>hard?12:8;
const mineCount=()=>hard?25:10;
const endpoint=action=>'disco_minesweeper_'+(hard?'hard_':'')+action;
let state=null,client,loading=false,writing=false,joining=false,selected=0,mode='reveal';
const grid=byId('board');

function validBoard(b) {
 return typeof b==='string'&&b.length===side()**2&&!/[^.f0-8x]/.test(b);
}
function validResult(data) {
 if(!data||!validBoard(data.board)||!Number.isSafeInteger(data.revision)||data.revision<0||
 typeof data.done!=='boolean'||typeof data.won!=='boolean')return false;
 const opened=(data.board.match(/[0-8]/g)||[]).length;
 const lost=data.board.includes('x'),won=opened===side()**2-mineCount()&&!lost;
 return opened<=side()**2-mineCount()&&data.won===won&&data.done===(won||lost);
}
function locked(){return !state||loading||writing||joining||state.done;}
function select(i){
 if(!state||i<0||i>=state.cells.length)return;
 state.cells[selected].tabIndex=-1;selected=i;state.cells[i].tabIndex=0;
}
function makeCells(){
 const cells=Array.from({length:side()**2},(_,i)=>{
  const cell=document.createElement('button');cell.type='button';cell.className='mine-cell';
  cell.onclick=()=>void move(i,mode);
  cell.oncontextmenu=e=>{e.preventDefault();void move(i,'flag');};
  cell.onfocus=()=>select(i);
  return cell;
 });
 grid.replaceChildren(...cells);
 return cells;
}
function paint(){
 const g=state;
 byId('flip').disabled=loading||writing||joining;
 byId('reveal').disabled=byId('flag').disabled=locked();
 byId('reveal').setAttribute('aria-pressed',String(mode==='reveal'));
 byId('flag').setAttribute('aria-pressed',String(mode==='flag'));
 if(!g)return;
 const opened=(g.board.match(/[0-8]/g)||[]).length,flagged=(g.board.match(/f/g)||[]).length;
 byId('count').textContent=opened+' / '+(side()**2-mineCount())+' safe';
 byId('mine-count').textContent=mineCount()+' mines · '+flagged+' flags';
 grid.toggleAttribute('data-solved',g.won);
 grid.toggleAttribute('data-lost',g.done&&!g.won);
 g.cells.forEach((cell,i)=>{
  const v=g.board[i];cell.dataset.symbol=v;
  cell.textContent=v==='f'?'⚑':v==='x'||v==='.'||v==='0'?'':v;
  cell.tabIndex=i===selected?0:-1;
  cell.setAttribute('aria-label','Row '+(Math.floor(i/side())+1)+', column '+(i%side()+1)+', '+(v==='.'?'covered':v==='f'?'flagged':v==='x'?'mine':v==='0'?'empty':v+' adjacent mines'));
  cell.setAttribute('aria-disabled',String(Boolean(locked())));
 });
 byId('solved-status').hidden=!g.won;
 byId('lost-status').hidden=!g.done||g.won;
 byId('guest').hidden=byId('profile').hidden=Boolean(g.user);
}
async function load(){
 if(loading||writing||joining)return;
 loading=true;state=null;selected=0;mode='reveal';
 grid.replaceChildren();grid.toggleAttribute('data-hard',hard);
 grid.removeAttribute('data-solved');grid.removeAttribute('data-lost');
 byId('flip').setAttribute('aria-pressed',String(hard));byId('flip').disabled=true;
 for(const id of ['play','retry','guest','profile','solved-status','lost-status'])byId(id).hidden=true;
 byId('week').textContent=byId('count').textContent=byId('mine-count').textContent='';
 message('Loading puzzle…');client=createDiscoRpcClient();
 try{
  const user=await client.account();
  const data=await (user?client.rpc(endpoint('state')):client.publicRpc(endpoint('state')));
  if(!client.matchesSession())throw Error();
  if(!data?.available){message('Today’s puzzle is unavailable.');byId('retry').hidden=false;return;}
  const lifetime=Date.parse(data.reset_at)-Date.parse(data.server_now);
  if(!validResult(data)||data.mine_count!==mineCount()||!(lifetime>0)||!/^\d{4}-\d{2}-\d{2}$/.test(data.day)||!Number.isSafeInteger(data.number))throw Error();
  state={...data,user,expires:Date.now()+lifetime,cells:makeCells()};
  byId('week').textContent="Today's puzzle #"+data.number;
  byId('play').hidden=false;message(data.done?'New puzzle tomorrow':'');
 }catch{state=null;message('Could not load the puzzle. Try again.');byId('retry').hidden=false;}
 finally{loading=false;paint();}
}
async function move(i,action){
 if(locked()||!Number.isInteger(i)||i<0||i>=side()**2||!['reveal','flag'].includes(action))return;
 const g=state,v=g.board[i];
 if(!['.','f'].includes(v)||(action==='reveal'&&v==='f'))return;
 if(!g.user){message('Play as guest or sign in to reveal cells.');return;}
 if(Date.now()>=g.expires||!client.matchesSession()){await load();return;}
 select(i);writing=true;paint();byId('retry').hidden=true;message('');
 let reload=false;
 try{
  const data=await client.rpc(endpoint('move'),{p_day:g.day,p_revision:g.revision,p_cell:i,p_action:action});
  if(!client.matchesSession()||data?.status==='expired')reload=true;
  else if(data?.status==='conflict'){reload=true;}
  else {
   if(!validResult(data)||data.revision<g.revision||data.revision>g.revision+1)throw Error();
   Object.assign(g,{board:data.board,revision:data.revision,done:data.done,won:data.won});
   if(g.done)message('New puzzle tomorrow');
  }
 }catch{byId('retry').hidden=false;message('Could not confirm the move. Reload the puzzle before trying again.');reload=true;}
 finally{writing=false;if(reload)await load();else paint();}
}
async function startGuest(){
 if(locked()||state.user)return;
 const game=state,rpc=client;joining=true;byId('guest').disabled=true;paint();
 try{
  const token=await guestChallenge(byId('guest-check'),byId('guest-widget'));
  if(state!==game)return;
  if(!await rpc.account())await rpc.createGuest(token);
  joining=false;await load();
 }catch{message('Guest verification did not finish. Try again.');}
 finally{joining=false;byId('guest').disabled=false;paint();}
}
byId('flip').onclick=async()=>{
 if(loading||writing||joining)return;hard=!hard;
 try{sessionStorage.setItem(modeKey,hard?'hard':'normal');}catch{}
 await load();
};
for(const action of ['reveal','flag'])byId(action).onclick=()=>{if(!locked()){mode=action;paint();}};
byId('guest').onclick=startGuest;byId('retry').onclick=load;
byId('cancel-guest').onclick=()=>byId('guest-check').close();
byId('open-settings').onclick=()=>byId('sudoku-settings').showModal();
byId('cancel-settings').onclick=()=>byId('sudoku-settings').close();
byId('how').onclick=()=>byId('help').showModal();byId('close-help').onclick=()=>byId('help').close();
grid.onkeydown=e=>{
 if(!state||e.ctrlKey||e.altKey||e.metaKey||document.querySelector('dialog[open]'))return;
 const n=side(),delta={ArrowLeft:-1,ArrowRight:1,ArrowUp:-n,ArrowDown:n}[e.key];
 if(delta){e.preventDefault();const i=selected+delta;if(i>=0&&i<n*n&&(Math.abs(delta)!==1||Math.floor(i/n)===Math.floor(selected/n)))state.cells[i].focus();}
 else if(e.key.toLowerCase()==='f'){e.preventDefault();void move(selected,'flag');}
 else if(e.key.toLowerCase()==='r'){e.preventDefault();void move(selected,'reveal');}
};
function recheck(e){
 if(!state||loading||writing||joining||document.hidden||document.querySelector('dialog[open]'))return;
 if(!client.matchesSession()||Date.now()>=state.expires||e)void load();
}
for(const event of ['focus','pageshow','online','storage'])window.addEventListener(event,recheck);
document.addEventListener('visibilitychange',recheck);setInterval(recheck,1000);
void load();
