const fs=require('node:fs');
const path=require('node:path');
async function checkSkyscrapers(source) {
 const eq=(a,b,m)=>{if(a!==b)throw Error(m+': '+JSON.stringify(a)+' !== '+JSON.stringify(b));};
 function node(){return {hidden:false,disabled:false,dataset:{},attrs:new Map(),children:[],textContent:'',
  toggleAttribute(k,v){const on=v===undefined?!this.attrs.has(k):v;if(on)this.attrs.set(k,'');else this.attrs.delete(k);return on;},
  setAttribute(k,v){this.attrs.set(k,String(v));},removeAttribute(k){this.attrs.delete(k);},replaceChildren(...c){this.children=c;},
  addEventListener(k,f){this[k]=f;},showModal(){this.open=true;},close(){this.open=false;},querySelector(){return node();},focus(){this.onfocus?.();}};}
 const nodes=new Map(),byId=id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id);};
 const document={getElementById:byId,createElement:()=>node(),querySelector:()=>null,addEventListener(){},hidden:false};
 const window={addEventListener(){}};
 const store=()=>{const map=new Map();return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k)};};
 const localStorage=store(),sessionStorage=store();
 const visible=row=>{let m=0,c=0;for(const x of row)if(x>m){m=x;c++;}return c;};
 const puzzles=[4,6].map(n=>{
  const grid=Array.from({length:n},(_,r)=>Array.from({length:n},(_,c)=>(r+c)%n+1));
  const cols=Array.from({length:n},(_,c)=>grid.map(r=>r[c]));
  return {clues:[...cols.map(visible),...cols.map(c=>visible([...c].reverse())),...grid.map(visible),...grid.map(r=>visible([...r].reverse()))].join(''),solution:grid.flat().join('')};
 });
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
   const done=args.p_submit&&args.p_board===puzzles[Number(h)].solution;
   rows.set(key,{board:args.p_board,history:args.p_history,revision:args.p_revision+1,done});
   if(done)points++;
   return {revision:args.p_revision+1,status:done?'won':args.p_submit?'invalid':'saved'};
  };
  return {account:async()=>user,createGuest:async()=>{user={id:'guest',is_anonymous:true};},matchesSession:()=>true,rpc,publicRpc:rpc};
 };
 const code=source.replace(/^import .*;\s*$/gm,'').replace(/void load\(\);\s*$/,'');
 const app=new Function('document','window','localStorage','sessionStorage','createDiscoRpcClient','guestChallenge','setTimeout','clearTimeout','setInterval',
  code+'\nreturn {load,save,select,edit,startGuest,changed,validBoard,puzzleValid,duplicateCells,get state(){return state;}};')(document,window,localStorage,sessionStorage,client,async()=> 'captcha',()=>1,()=>{},()=>1);
 await app.load();eq(app.state.board,'0'.repeat(16),'Normal blank');eq(app.state.cells.length,16,'Normal cells');eq(byId('board').children.length,36,'Normal clue grid');
 eq(byId('board').children[1].textContent,puzzles[0].clues[0],'top clue order');
 eq(byId('board').children[6].textContent,puzzles[0].clues[8],'left clue order');
 eq(byId('board').children[11].textContent,puzzles[0].clues[12],'right clue order');
 eq(byId('board').children[31].textContent,puzzles[0].clues[4],'bottom clue order');
 eq(byId('digits').children.length,5,'Normal number keys');
 eq(app.validBoard('5'.repeat(16)),false,'Normal bounds');
 app.state.cells[0].onclick();byId('digits').children[0].onclick();eq(app.state.board[0],'1','touch keypad');
 byId('board').onkeydown({key:'ArrowRight',preventDefault(){}});byId('board').onkeydown({key:'1',preventDefault(){}});
 eq(app.state.board.slice(0,2),'11','keyboard entry');eq(app.duplicateCells(app.state.board,4).size,2,'duplicate detection');
 byId('undo').onclick();eq(app.state.board.slice(0,2),'10','undo');
 byId('clear').onclick();byId('confirm-clear').onclick();eq(app.state.board,'0'.repeat(16),'clear');
 byId('undo').onclick();eq(app.state.board[0],'1','undo clear');
 byId('submit').onclick();eq(byId('feedback').textContent,'Fill every cell before submitting.','incomplete feedback');
 await byId('flip').onclick();eq(app.state.cells.length,36,'Hard cells');eq(byId('board').children.length,64,'Hard clue grid');eq(byId('digits').children.length,7,'Hard keypad');eq(app.state.board,'0'.repeat(36),'separate modes');
 app.select(2);app.edit('6');await app.startGuest();eq(app.state.user.id,'guest','guest verified');eq(app.state.board[2],'6','Hard guest transfer');await app.save(false);
 await byId('flip').onclick();eq(app.state.board[0],'1','Normal guest transfer');await app.save(false);await app.load();eq(app.state.board[0],'1','server resume');
 app.changed('1'.repeat(16));await app.save(true);eq(points,0,'incorrect complete no points');eq(byId('feedback').textContent,'Not quite. Keep going.','incorrect feedback');
 fail=true;app.changed(puzzles[0].solution);await app.save(false);eq(byId('retry').hidden,false,'failed save retry visible');await app.save(false);eq(app.state.dirty,false,'retry saved');
 let resume;pauseWrite=new Promise(r=>resume=r);const prior=submitCalls;const auto=app.save(false);eq(byId('submit').disabled,false,'submit enabled during autosave');
 await app.save(true);eq(submitCalls,prior,'queued submit not parallel');pauseWrite=null;resume();await auto;eq(points,1,'queued correct Normal award');
 eq(byId('solved-status').hidden,false,'solved UI');await app.load();eq(app.state.done,true,'solved reload');await app.save(true);eq(points,1,'no repeat award');
 await byId('flip').onclick();eq(app.state.board[2],'6','Hard resumed');app.changed(puzzles[1].solution);await app.save(true);eq(points,2,'Hard award');
 day='2027-01-05';now='2027-01-05T10:00:00Z';await app.load();eq(app.state.board,'0'.repeat(36),'rollover');eq(app.state.done,false,'new day unlocked');
 user={id:'registered',is_anonymous:false};await app.load();eq(app.state.user.id,'registered','registered account load');eq(app.state.board,'0'.repeat(36),'account isolation');
 return 'Skyscrapers mocked lifecycle PASS: clues, mode sizes, touch, keyboard, duplicates, undo, clear, guest transfer, resume, rejected solve, retry, queued submit, awards, rollover and account switch';
}
checkSkyscrapers(fs.readFileSync(path.join(__dirname,'../play/skyscrapers/game.js'),'utf8')).then(console.log).catch(e=>{console.error(e);process.exitCode=1;});
