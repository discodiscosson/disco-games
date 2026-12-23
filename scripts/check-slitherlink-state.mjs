import fs from 'node:fs';
import {generate} from './generate-slitherlink.mjs';
async function checkSlitherlink(source,generate){
 const eq=(a,b,m)=>{if(a!==b)throw Error(m+': '+JSON.stringify(a)+' !== '+JSON.stringify(b));};
 function node(){const o={hidden:false,disabled:false,dataset:{},attrs:new Map(),children:[],textContent:'',className:'',
  toggleAttribute(k,v){const on=v===undefined?!this.attrs.has(k):v;if(on)this.attrs.set(k,'');else this.attrs.delete(k);return on;},
  setAttribute(k,v){this.attrs.set(k,String(v));},removeAttribute(k){this.attrs.delete(k);},replaceChildren(...c){this.children=c;},
  append(...c){this.children.push(...c);},addEventListener(k,f){this[k]=f;},showModal(){this.open=true;},close(){this.open=false;},
  querySelector(sel){return this.children.find(x=>'.'+x.className===sel)??null;},focus(){this.onfocus?.();}};
  o.closest=sel=>sel==='.slitherlink-edge'&&o.className.split(' ').includes('slitherlink-edge')?o:null;
  o.contains=e=>o.children.includes(e);
  o.classList={add(k){o.className+=' '+k;}};return o;}
 const nodes=new Map(),byId=id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id);};
 let hit=null;
 const document={elementFromPoint:()=>hit,documentElement:{dataset:{theme:'light'}},getElementById:byId,createElement:()=>node(),querySelector:()=>null,addEventListener(){},hidden:false};
 byId('help').querySelector=()=>node();
 const window={addEventListener(){},setDiscoTheme(v){document.documentElement.dataset.theme=v;}};
 const store=()=>{const map=new Map();return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k)};};
 const localStorage=store(),sessionStorage=store();
 const puzzles=[7,10].map(n=>generate(n,31415+n)),answer=p=>p.solution;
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
   const done=args.p_submit&&args.p_board.replaceAll('0','2')===answer(puzzles[Number(h)]);
   rows.set(key,{board:done?answer(puzzles[Number(h)]):args.p_board,history:args.p_history,revision:args.p_revision+1,done});
   if(done)points++;
   return {revision:args.p_revision+1,status:done?'won':args.p_submit?'invalid':'saved',...(done?{board:answer(puzzles[Number(h)])}:{})};
  };
  return {account:async()=>user,createGuest:async()=>{user={id:'guest',is_anonymous:true};},matchesSession:()=>true,rpc,publicRpc:rpc};
 };
 const code=source.replace(/^import .*;\s*$/gm,'').replace(/void load\(\);\s*$/,'');
 const app=new Function('document','window','localStorage','sessionStorage','createDiscoRpcClient','guestChallenge','setTimeout','clearTimeout','setInterval',
  code+'\nreturn {load,save,select,edit,startGuest,changed,validBoard,puzzleValid,analyze,geometry,get state(){return state;}};')(document,window,localStorage,sessionStorage,client,async()=> 'captcha',()=>1,()=>{},()=>1);
 await app.load();
 eq(app.state.board,'0'.repeat(112),'Normal blank');eq(app.state.cells.length,112,'Normal edges');eq(byId('board').children.length,225,'Normal grid');
 eq(app.state.dots.length,64,'junctions');eq(app.state.clueNodes.length,49,'clues');
 const i=0,initial=app.state.board;
 eq(app.validBoard('3'+initial.slice(1),app.state),false,'invalid edge state');
 app.state.cells[i].onclick();eq(app.state.board[i],'1','keyboard click');
 app.state.cells[i].onclick();eq(app.state.board[i],'0','toggle line');
 byId('exclude-mode').onclick();app.state.cells[i].onclick();eq(app.state.board[i],'2','exclude');
 byId('board').onkeydown({key:'l',preventDefault(){}});eq(app.state.board[i],'1','keyboard line');
 byId('undo').onclick();eq(app.state.board[i],'2','undo');
 byId('clear').onclick();byId('confirm-clear').onclick();eq(app.state.board,initial,'clear');
 byId('undo').onclick();eq(app.state.board[i],'2','undo clear');
 byId('submit').onclick();eq(byId('feedback').textContent,'Complete one loop and match every clue before submitting.','incomplete feedback');
 byId('line-mode').onclick();
 const before=app.state.board,grid=byId('board');
 grid.onpointerdown({button:0,pointerId:1,target:app.state.cells[1],clientX:0,clientY:0,preventDefault(){}});
 hit=app.state.cells[2];grid.onpointermove({pointerId:1,clientX:15,clientY:0});
 grid.onpointerup({pointerId:1});eq(app.state.board.slice(1,3),'11','drag draws two edges');
 byId('undo').onclick();eq(app.state.board,before,'undo entire stroke');
 const geo=app.geometry(7);
 const mk=ids=>Array.from({length:112},(_,j)=>ids.includes(j)?'1':'2').join('');
 const branch=mk(geo.vertices[8+1].slice(0,3));
 eq(app.analyze({board:branch,clues:'.'.repeat(49)},7).errors.size>=3,true,'branch rejected');
 const two=mk([...geo.cells[0],...geo.cells[48]]);
 eq(app.analyze({board:two,clues:'.'.repeat(49)},7).loop,false,'two loops rejected');
 const a=app.analyze({board:answer(puzzles[0]),clues:puzzles[0].clues},7);
 eq(a.errors.size,0,'correct board no conflicts');eq(a.complete,true,'complete single loop');
 eq(a.matched.size,puzzles[0].clues.replaceAll('.','').length,'all clues match');
 byId('open-settings').click();eq(byId('sudoku-settings').open,true,'settings');byId('settings-dark-mode').checked=true;byId('settings-dark-mode').change();eq(document.documentElement.dataset.theme,'dark','theme toggle');byId('cancel-settings').click();
 await byId('flip').onclick();eq(app.state.cells.length,220,'Hard edges');eq(byId('board').children.length,441,'Hard grid');eq(app.state.board,'0'.repeat(220),'Hard blank');
 const j=0;app.select(j);app.edit('1');await app.startGuest();eq(app.state.user.id,'guest','guest verified');eq(app.state.board[j],'1','Hard guest transfer');await app.save(false);
 await byId('flip').onclick();eq(app.state.board[i],'2','Normal guest transfer');await app.save(false);await app.load();eq(app.state.board[i],'2','server resume exclude');
 app.changed('0'.repeat(112));await app.save(true);eq(points,0,'incorrect no points');eq(byId('feedback').textContent,'Not quite. Keep going.','incorrect feedback');
 const implicit=puzzles[0].solution.replaceAll('2','0');
 fail=true;app.changed(implicit);await app.save(false);eq(byId('retry').hidden,false,'failed save retry visible');await app.save(false);eq(app.state.dirty,false,'retry saved');
 let resume;pauseWrite=new Promise(r=>resume=r);const prior=submitCalls;const auto=app.save(false);eq(byId('submit').disabled,false,'submit enabled during autosave');
 await app.save(true);eq(submitCalls,prior,'queued submit not parallel');pauseWrite=null;resume();await auto;eq(points,1,'queued correct Normal award');
 eq(app.state.board,answer(puzzles[0]),'unknown edges normalized');eq(byId('solved-status').hidden,false,'solved UI');await app.load();eq(app.state.done,true,'solved reload');await app.save(true);eq(points,1,'no repeat award');
 await byId('flip').onclick();eq(app.state.board[j],'1','Hard resumed');app.changed(answer(puzzles[1]));await app.save(true);eq(points,2,'Hard award');
 day='2027-01-11';now='2027-01-11T10:00:00Z';await app.load();eq(app.state.board,'0'.repeat(220),'weekly rollover');eq(app.state.done,false,'new week unlocked');
 user={id:'registered',is_anonymous:false};await app.load();eq(app.state.user.id,'registered','registered account load');eq(app.state.board,'0'.repeat(220),'account isolation');
 return 'Slitherlink simulated lifecycle PASS: single loop, clue counts, branches, multiple loops, drag and stroke undo, excluded-edge normalization, keyboard/touch, theme, undo, clear, guest transfer, resume, retry, queued submit, awards, rollover and account switch';
}
console.log(await checkSlitherlink(fs.readFileSync(new URL('../play/slitherlink/game.js',import.meta.url),'utf8'),generate));
