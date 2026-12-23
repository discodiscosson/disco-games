const fs=require('node:fs');
const path=require('node:path');
async function checkNonogram(source) {
 const eq=(a,b,m)=>{if(a!==b)throw Error(m+': '+JSON.stringify(a)+' !== '+JSON.stringify(b));};
 function node(){return {hidden:false,disabled:false,dataset:{},attrs:new Map(),children:[],textContent:'',
   toggleAttribute(k,v){const on=v===undefined?!this.attrs.has(k):v;if(on)this.attrs.set(k,'');else this.attrs.delete(k);return on;},
   setAttribute(k,v){this.attrs.set(k,v);},removeAttribute(k){this.attrs.delete(k);},
   replaceChildren(...c){this.children=c;},append(...c){this.children.push(...c);},contains(n){return this.children.includes(n);},
   closest(){return this;},scrollTo(){},setPointerCapture(){},addEventListener(k,f){this[k]=f;},
   showModal(){this.open=true;},close(){this.open=false;},querySelector(){return node();},focus(){this.onfocus?.();}};}
 const nodes=new Map();
 const byId=id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id);};
 let hovered=null;
 const document={getElementById:byId,createElement:()=>node(),querySelector:()=>null,elementFromPoint:()=>hovered,addEventListener(){},hidden:false};
 const window={addEventListener(){}};
 const store=()=>{const map=new Map();return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k)};};
 const localStorage=store(),sessionStorage=store();
 // Synthetic small-rule pictures, not any of the private scheduled puzzles.
 const puzzles=[15,25].map(n=>({rows:Array.from({length:n},()=>[n]),cols:Array.from({length:n},()=>[n]),solution:'1'.repeat(n*n)}));
 let pauseWrite=null,submitCalls=0;
 const rows=new Map();let user=null,day='2027-01-04',points=0,now='2027-01-04T10:00:00Z';
 const client=()=>{
   const snapshot=h=>{const {solution,...clues}=puzzles[Number(h)];return {...clues,day,number:day.endsWith('11')?2:1,available:true,
     reset_at:new Date(Date.parse(now)+3600000).toISOString(),server_now:now,board:null,history:[],revision:0,done:false,...rows.get((user?.id||'anon')+day+h)};};
   const rpc=async(name,args)=>{
     const h=name.includes('_hard_'),key=(user?.id||'anon')+day+h,old=snapshot(h);
     if(name.endsWith('_state'))return old;
     if(!name.endsWith('_write')||!user)throw Error('Unexpected RPC '+name);
     if(pauseWrite&&!args.p_submit)await pauseWrite;
     if(args.p_submit)submitCalls++;
     if(args.p_day!==day)return {status:'expired'};
     if(old.done)return {...old,status:'solved'};
     if(args.p_revision!==old.revision)return {...old,status:'conflict'};
     const done=args.p_submit&&args.p_board.replaceAll('.','0')===puzzles[Number(h)].solution;
     rows.set(key,{board:args.p_board,history:args.p_history,revision:args.p_revision+1,done});
     if(done)points++;
     return {revision:args.p_revision+1,status:done?'won':args.p_submit?'invalid':'saved'};
   };
   return {account:async()=>user,createGuest:async()=>{user={id:'guest',is_anonymous:true};},matchesSession:()=>true,rpc,publicRpc:rpc};
 };
 const code=source.replace(/^import .*;\s*$/gm,'').replace(/void load\(\);\s*$/,'');
 const app=new Function('document','window','localStorage','sessionStorage','createDiscoRpcClient','guestChallenge','setTimeout','clearTimeout','setInterval',
   code+'\nreturn {load,save,select,edit,startGuest,changed,validClues,get state(){return state;}};')(document,window,localStorage,sessionStorage,client,async()=> 'captcha',()=>1,()=>{},()=>1);
 await app.load();eq(byId('submit').disabled,false,'submit enabled on initial incomplete board');eq(app.state.board.length,225,'Normal size');eq(byId('board').children.length,256,'clues plus cells');eq(byId('count').textContent,'15×15','dimensions');
 eq(app.validClues(Array(15).fill([10,6]),15),false,'invalid clue sum');
 eq(byId('board').children[1].children[0].textContent,15,'column clue');
 const cell=i=>app.state.cells[i];
 cell(2).onclick({detail:1,pointerType:'touch'});eq(app.state.board[2],'1','touch fill');
 byId('cross').onclick();cell(3).onclick({detail:1,pointerType:'touch'});eq(app.state.board[3],'0','touch cross');
 byId('fill').onclick();const board=byId('board'),history=app.state.history.length;
 board.pointerdown({pointerType:'mouse',button:0,target:cell(4),pointerId:1,preventDefault(){}});
 hovered=cell(5);board.pointermove({pointerId:1,clientX:0,clientY:0});
 board.pointerup({pointerId:1});eq(byId('flip').disabled,false,'mode unlock after stroke');eq(app.state.board.slice(4,6),'11','drag fills');eq(app.state.history.length,history+1,'one stroke one undo');
 byId('undo').onclick();eq(app.state.board.slice(4,6),'..','stroke undo');
 byId('erase').onclick();board.pointerdown({pointerType:'mouse',button:0,target:cell(4),pointerId:2,preventDefault(){}});
 hovered=cell(2);board.pointermove({pointerId:2,clientX:0,clientY:0});board.pointerup({pointerId:2});
 eq(app.state.board[2],'.','erase drag from blank');byId('undo').onclick();eq(app.state.board[2],'1','erase undo');
 byId('zoom').onclick();eq(byId('board-scroll').attrs.has('data-fit'),true,'fit');byId('zoom').onclick();
 await byId('flip').onclick();eq(app.state.board.length,625,'Hard size');eq(byId('board').children.length,676,'Hard clues plus cells');eq(app.state.board[2],'.','independent draft');
 app.select(3);app.edit('0');await app.startGuest();eq(app.state.user.id,'guest','guest verified');eq(app.state.board[3],'0','Hard unsigned adoption');
 await app.save(false);await byId('flip').onclick();eq(app.state.board[2],'1','Normal unsigned adoption');await app.save(false);

 let resumeWrite;pauseWrite=new Promise(resolve=>{resumeWrite=resolve;});
 const priorCalls=submitCalls;const auto=app.save(false);
 eq(byId('submit').disabled,false,'submit stays enabled during autosave');
 await byId('submit').onclick();eq(submitCalls,priorCalls,'submit queued, no parallel write');
 pauseWrite=null;resumeWrite();await auto;
 eq(submitCalls,priorCalls+1,'queued submit executed');eq(points,0,'incomplete submit awards nothing');eq(byId('submit').disabled,false,'submit stays enabled after rejection');
 app.changed('1'+'.'.repeat(224));await app.save(true);eq(points,0,'invalid no award');eq(byId('board').attrs.has('data-solved'),false,'invalid unlocked');
 app.changed(puzzles[0].solution);await app.save(true);eq(points,1,'Normal award');eq(byId('submit').hidden,true,'solved hides submit');
 await app.load();eq(app.state.done,true,'solved reload');await app.save(true);eq(points,1,'duplicate no point');
 await byId('flip').onclick();eq(app.state.done,false,'Hard unsolved');eq(app.state.board[3],'0','Hard retained');
 app.changed(puzzles[1].solution);await app.save(true);eq(points,2,'Hard award');
 day='2027-01-11';now='2027-01-11T10:00:00Z';await app.load();eq(app.state.done,false,'new week unlocked');eq(app.state.board,'.'.repeat(625),'new week fresh');
 eq(byId('board').attrs.has('data-solved'),false,'new week removes solved');
 return 'Nonogram: clues, brush, drag/undo, zoom, separate modes, guest draft adoption, invalid/valid solves, awards, reload and rollover PASS';
}
checkNonogram(fs.readFileSync(path.join(__dirname,'../play/nonogram/game.js'),'utf8')).then(console.log).catch(e=>{console.error(e);process.exitCode=1;});
