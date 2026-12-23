const fs=require('node:fs');
const path=require('node:path');
async function checkHashi(source) {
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
 const document={getElementById:byId,createElement:()=>node(),createElementNS:()=>node(),querySelector:()=>null,elementFromPoint:()=>hovered,addEventListener(){},hidden:false};
 const window={addEventListener(){}};
 const store=()=>{const map=new Map();return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k)};};
 const localStorage=store(),sessionStorage=store();
 // Synthetic small-rule pictures, not any of the private scheduled puzzles.
 const puzzles=[7,10].map(n=>{
   const clues=Array(n*n).fill('.');
   for(const [i,v] of [[0,'3'],[2,'1'],[2*n,'3'],[2*n+2,'1']])clues[i]=v;
   return {clues:clues.join(''),solution:'1201'};
 });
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
     const done=args.p_submit&&args.p_board===puzzles[Number(h)].solution;
     rows.set(key,{board:args.p_board,history:args.p_history,revision:args.p_revision+1,done});
     if(done)points++;
     return {revision:args.p_revision+1,status:done?'won':args.p_submit?'invalid':'saved'};
   };
   return {account:async()=>user,createGuest:async()=>{user={id:'guest',is_anonymous:true};},matchesSession:()=>true,rpc,publicRpc:rpc};
 };
 const code=source.replace(/^import .*;\s*$/gm,'').replace(/void load\(\);\s*$/,'');
 const app=new Function('document','window','localStorage','sessionStorage','createDiscoRpcClient','guestChallenge','setTimeout','clearTimeout','setInterval',
   code+'\nreturn {load,save,select,choose,bridge,edgesFor,startGuest,changed,validBoard,puzzleValid,get state(){return state;}};')(document,window,localStorage,sessionStorage,client,async()=> 'captcha',()=>1,()=>{},()=>1);
 await app.load();eq(byId('submit').disabled,false,'submit enabled on initial incomplete board');eq(app.state.board,'0000','start');eq(app.state.cells.length,49,'Normal cells');eq(JSON.stringify(app.state.edges),JSON.stringify([[0,2],[0,14],[2,16],[14,16]]),'edge order');
 const crossing=Array(49).fill('.');for(const i of [2,14,18,30])crossing[i]='1';
 const cp={clues:crossing.join('')};eq(app.validBoard('11',cp),false,'crossing forbidden');eq(app.validBoard('10',cp),true,'single allowed');
 eq(app.bridge(0,16),false,'diagonal forbidden');eq(app.bridge(0,2),true,'first bridge');eq(app.state.board,'1000','single');eq(app.bridge(0,2),true,'second bridge');eq(app.state.board,'2000','double');eq(app.bridge(0,2),true,'third clears');eq(app.state.board,'0000','cycle');
 const cell=i=>app.state.cells[i], board=byId('board');
 board.pointerdown({pointerType:'touch',target:cell(0),pointerId:1,preventDefault(){}});
 hovered=cell(14);board.pointerup({pointerId:1,clientX:0,clientY:0});
 eq(app.state.board,'0100','touch drag');eq(board.children.at(-1).children.length,1,'SVG single bridge');eq(byId('flip').disabled,false,'mode unlocked');
 byId('undo').onclick();eq(app.state.board,'0000','undo');eq(board.children.at(-1).children.length,0,'undo route');app.choose(0);app.choose(2);eq(app.state.board,'1000','tap islands');
 await byId('flip').onclick();eq(app.state.cells.length,100,'Hard cells');eq(app.state.board,'0000','mode separate');app.bridge(0,2);
 await app.startGuest();eq(app.state.board,'1000','Hard guest adoption');await app.save(false);await byId('flip').onclick();eq(app.state.board,'1000','Normal guest adoption');await app.save(false);
 let resumeWrite;pauseWrite=new Promise(resolve=>{resumeWrite=resolve;});
 const priorCalls=submitCalls;const auto=app.save(false);
 eq(byId('submit').disabled,false,'submit stays enabled during autosave');
 await byId('submit').onclick();eq(submitCalls,priorCalls,'submit queued, no parallel write');
 pauseWrite=null;resumeWrite();await auto;
 eq(submitCalls,priorCalls+1,'queued submit executed');eq(points,0,'incomplete submit awards nothing');eq(byId('submit').disabled,false,'submit stays enabled after rejection');
 await app.save(true);eq(points,0,'incomplete no award');app.changed(puzzles[0].solution);await app.save(true);eq(points,1,'normal award');eq(byId('submit').hidden,true,'solved UI');await app.load();eq(app.state.done,true,'solved reload');await app.save(true);eq(points,1,'no repeat award');
 await byId('flip').onclick();eq(app.state.board,'1000','Hard draft');app.changed(puzzles[1].solution);await app.save(true);eq(points,2,'Hard award');
 day='2027-01-05';now='2027-01-05T10:00:00Z';await app.load();eq(app.state.board,'0000','next day');eq(app.state.done,false,'next day unlocked');
 return 'Hashi lifecycle PASS: edge order, crossing, diagonal rejection, single/double/remove, tap, touch drag, undo, modes, guest transfer, queued submit, awards, rollover';
}
checkHashi(fs.readFileSync(path.join(__dirname,'../play/hashi/game.js'),'utf8')).then(console.log).catch(e=>{console.error(e);process.exitCode=1;});
