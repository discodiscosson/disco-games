import fs from 'node:fs';
import {generate} from './generate-akari.mjs';
async function checkAkari(source, generator){
 const eq=(a,b,m)=>{if(a!==b)throw Error(m+': '+JSON.stringify(a)+' !== '+JSON.stringify(b));};
 function node(){return {hidden:false,disabled:false,dataset:{},attrs:new Map(),children:[],textContent:'',
  toggleAttribute(k,v){const on=v===undefined?!this.attrs.has(k):v;if(on)this.attrs.set(k,'');else this.attrs.delete(k);return on;},
  setAttribute(k,v){this.attrs.set(k,String(v));},removeAttribute(k){this.attrs.delete(k);},replaceChildren(...c){this.children=c;},
  addEventListener(k,f){this[k]=f;},showModal(){this.open=true;},close(){this.open=false;},querySelector(){return node();},focus(){this.onfocus?.();}};}
 const nodes=new Map(),byId=id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id);};
 const document={documentElement:{dataset:{theme:'light'}},getElementById:byId,createElement:()=>node(),querySelector:()=>null,addEventListener(){},hidden:false};
 const window={addEventListener(){},setDiscoTheme(v){document.documentElement.dataset.theme=v;}};
 const store=()=>{const map=new Map();return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k)};};
 const localStorage=store(),sessionStorage=store();
 const puzzles=[7,10].map(n=>generator(n,31415+n));
 const rows=new Map();let user=null,day='2027-01-04',now='2027-01-04T10:00:00Z',points=0,submitCalls=0,pauseWrite=null,fail=false;
 const client=()=>{
  const snapshot=h=>{const {solution,...clues}=puzzles[Number(h)];return {...clues,day,number:1,available:true,
    reset_at:new Date(Date.parse(now)+3600000).toISOString(),server_now:now,board:null,history:[],revision:0,done:false,...rows.get((user?.id||'anon')+day+h)};};
  const rpc=async(name,args)=>{
   const h=name.includes('_hard_'),key=(user?.id||'anon')+day+h,old=snapshot(h);
   if(name.endsWith('_state'))return old;
   if(!name.endsWith('_write')||!user)throw Error('Unexpected RPC '+name);
   if(fail){fail=false;throw Error('network');}
   if(pauseWrite&&!args.p_submit)await pauseWrite;
   if(args.p_submit)submitCalls++;
   if(args.p_day!==day)return {status:'expired'};
   if(old.done)return {...old,status:'solved'};
   if(args.p_revision!==old.revision)return {...old,status:'conflict'};
   const done=args.p_submit&&args.p_board.replaceAll('2','0')===puzzles[Number(h)].solution;
   rows.set(key,{board:args.p_board,history:args.p_history,revision:args.p_revision+1,done});
   if(done)points++;
   return {revision:args.p_revision+1,status:done?'won':args.p_submit?'invalid':'saved'};
  };
  return {account:async()=>user,createGuest:async()=>{user={id:'guest',is_anonymous:true};},matchesSession:()=>true,rpc,publicRpc:rpc};
 };
 const code=source.replace(/^import .*;\s*$/gm,'').replace(/void load\(\);\s*$/,'');
 const app=new Function('document','window','localStorage','sessionStorage','createDiscoRpcClient','guestChallenge','setTimeout','clearTimeout','setInterval',
  code+'\nreturn {load,save,select,edit,startGuest,changed,validBoard,puzzleValid,analyze,get state(){return state;}};')(document,window,localStorage,sessionStorage,client,async()=> 'captcha',()=>1,()=>{},()=>1);
 for(const [k,n] of [7,10].entries()){
  const p=puzzles[k],a=app.analyze(p.clues,p.solution,n);
  eq(a.lit.size,Array.from(p.clues).filter(c=>c==='.').length,'all open cells lit');
  eq(a.conflicts.size,0,'no visible balls');eq(a.wrongWalls.size,0,'wall counts valid');
  eq(a.matchedWalls.size,Array.from(p.clues).filter(c=>/^[0-4]$/.test(c)).length,'all numbered walls match');
 }
 const fixed=app.analyze('....0....','100000001',3);eq(fixed.lit.size,8,'illustrated example');
 eq(fixed.conflicts.size,0,'example conflict');eq(fixed.matchedWalls.has(4),true,'zero wall example');
 const line=app.analyze('.........','110000000',3);eq(line.conflicts.size,2,'mutual visibility detected');
 const stopped=app.analyze('.X.......','101000000',3);eq(stopped.conflicts.size,0,'wall stops light');
 await app.load();eq(app.state.board,'0'.repeat(49),'Normal blank');eq(app.state.cells.length,49,'Normal cells');
 const i=app.state.clues.indexOf('.'),wall=Array.from(app.state.clues).findIndex(c=>c!=='.');
 eq(app.validBoard(app.state.board.slice(0,wall)+'1'+app.state.board.slice(wall+1),app.state),false,'wall blocked');
 app.state.cells[i].onclick();eq(app.state.board[i],'1','touch ball placement');
 app.state.cells[i].onclick();eq(app.state.board[i],'0','touch remove ball');
 byId('mark-mode').onclick();app.state.cells[i].onclick();eq(app.state.board[i],'2','touch mark');
 byId('ball-mode').onclick();byId('board').onkeydown({key:'b',preventDefault(){}});eq(app.state.board[i],'1','keyboard ball');
 byId('undo').onclick();eq(app.state.board[i],'2','undo');
 byId('clear').onclick();byId('confirm-clear').onclick();eq(app.state.board,'0'.repeat(49),'clear');
 byId('undo').onclick();eq(app.state.board[i],'2','undo clear');
 byId('submit').onclick();eq(byId('feedback').textContent,'Light up every open cell before submitting.','incomplete feedback');
 byId('open-settings').click();eq(byId('sudoku-settings').open,true,'settings');byId('settings-dark-mode').checked=true;byId('settings-dark-mode').change();eq(document.documentElement.dataset.theme,'dark','theme toggle');byId('cancel-settings').click();
 await byId('flip').onclick();eq(app.state.cells.length,100,'Hard cells');eq(app.state.board,'0'.repeat(100),'separate modes');
 const j=app.state.clues.indexOf('.');app.select(j);app.edit('1');await app.startGuest();eq(app.state.user.id,'guest','guest verified');eq(app.state.board[j],'1','Hard guest transfer');await app.save(false);
 await byId('flip').onclick();eq(app.state.board[i],'2','Normal guest transfer');await app.save(false);await app.load();eq(app.state.board[i],'2','server resume');
 app.changed('0'.repeat(49));await app.save(true);eq(points,0,'incorrect no points');eq(byId('feedback').textContent,'Not quite. Keep going.','incorrect feedback');
 fail=true;app.changed(puzzles[0].solution);await app.save(false);eq(byId('retry').hidden,false,'failed save retry visible');await app.save(false);eq(app.state.dirty,false,'retry saved');
 let resume;pauseWrite=new Promise(r=>resume=r);const prior=submitCalls;const auto=app.save(false);eq(byId('submit').disabled,false,'submit enabled during autosave');
 await app.save(true);eq(submitCalls,prior,'queued submit not parallel');pauseWrite=null;resume();await auto;eq(points,1,'queued correct Normal award');
 eq(byId('solved-status').hidden,false,'solved UI');await app.load();eq(app.state.done,true,'solved reload');await app.save(true);eq(points,1,'no repeat award');
 await byId('flip').onclick();eq(app.state.board[j],'1','Hard resumed');app.changed(puzzles[1].solution);await app.save(true);eq(points,2,'Hard award');
 day='2027-01-05';now='2027-01-05T10:00:00Z';await app.load();eq(app.state.board,'0'.repeat(100),'rollover');eq(app.state.done,false,'new day unlocked');
 user={id:'registered',is_anonymous:false};await app.load();eq(app.state.user.id,'registered','registered account load');eq(app.state.board,'0'.repeat(100),'account isolation');
 return 'Akari mocked lifecycle PASS: original ball placement, marks, lighting, walls, conflicts, keyboard, touch, theme, undo, clear, guest transfer, resume, retry, queued submit, awards, rollover and account switch';
}
console.log(await checkAkari(fs.readFileSync(new URL('../play/akari/game.js',import.meta.url),'utf8'),generate));
