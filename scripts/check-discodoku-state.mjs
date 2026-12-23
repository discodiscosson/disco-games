import fs from 'node:fs';
import {generate} from './generate-discodoku.mjs';
async function checkDiscodoku(source,generate){
 const eq=(a,b,m)=>{if(a!==b)throw Error(m+': '+JSON.stringify(a)+' !== '+JSON.stringify(b));};
 function node(){const o={hidden:false,disabled:false,dataset:{},attrs:new Map(),children:[],textContent:'',className:'',
  toggleAttribute(k,v){const on=v===undefined?!this.attrs.has(k):v;if(on)this.attrs.set(k,'');else this.attrs.delete(k);return on;},
  setAttribute(k,v){this.attrs.set(k,String(v));},removeAttribute(k){this.attrs.delete(k);},replaceChildren(...c){this.children=c;},
  append(...c){this.children.push(...c);},addEventListener(k,f){this[k]=f;},showModal(){this.open=true;},close(){this.open=false;},
  querySelector(sel){return this.children.find(x=>'.'+x.className===sel)??null;},focus(){this.onfocus?.();}};
  o.classList={add(k){o.className+=' '+k;}};return o;}
 const nodes=new Map(),byId=id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id);};
 const document={documentElement:{dataset:{theme:'light'}},getElementById:byId,createElement:()=>node(),querySelector:()=>null,addEventListener(){},hidden:false};
 byId('help').querySelector=()=>node();
 const window={addEventListener(){},setDiscoTheme(v){document.documentElement.dataset.theme=v;}};
 const store=()=>{const map=new Map();return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k)};};
 const localStorage=store(),sessionStorage=store();
 const puzzles=[6,9].map(n=>generate(n,31415+n)),answer=p=>Array.from(p.solution,x=>'00'+x).join('');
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
   const done=args.p_submit&&args.p_board===answer(puzzles[Number(h)]);
   rows.set(key,{board:args.p_board,history:args.p_history,revision:args.p_revision+1,done});
   if(done)points++;
   return {revision:args.p_revision+1,status:done?'won':args.p_submit?'invalid':'saved'};
  };
  return {account:async()=>user,createGuest:async()=>{user={id:'guest',is_anonymous:true};},matchesSession:()=>true,rpc,publicRpc:rpc};
 };
 const code=source.replace(/^import .*;\s*$/gm,'').replace(/void load\(\);\s*$/,'');
 const app=new Function('document','window','localStorage','sessionStorage','createDiscoRpcClient','guestChallenge','setTimeout','clearTimeout','setInterval',
  code+'\nreturn {load,save,select,edit,startGuest,changed,validBoard,puzzleValid,analyze,token,digit,cageMap,get state(){return state;}};')(document,window,localStorage,sessionStorage,client,async()=> 'captcha',()=>1,()=>{},()=>1);
 await app.load();eq(app.state.board,'0'.repeat(108),'Normal blank');eq(app.state.cells.length,36,'Normal cells');eq(byId('digits').children.length,6,'keypad');
 const i=0;
 eq(app.validBoard('240'+app.state.board.slice(3),app.state),false,'Normal note bounds');
 const ids=app.cageMap(app.state.clues,6);
 eq(ids.every(i=>i>=0),true,'cage coverage');
 eq(app.state.cells.filter(c=>c.dataset.clue).length,app.state.clues.length,'one clue per cage');
 eq(app.validBoard('007'+app.state.board.slice(3),app.state),false,'Normal digit bounds');
 app.state.cells[i].onclick();byId('digits').children[0].onclick();eq(app.digit(app.state.board,i),1,'touch entry');
 byId('notes').onclick();byId('digits').children[1].onclick();eq(app.token(app.state.board,i),514,'candidate 2');
 byId('board').onkeydown({key:'3',preventDefault(){}});eq(app.token(app.state.board,i),518,'second candidate');
 byId('board').onkeydown({key:'3',preventDefault(){}});eq(app.token(app.state.board,i),514,'toggle candidate');
 byId('undo').onclick();eq(app.token(app.state.board,i),518,'undo');
 byId('clear').onclick();byId('confirm-clear').onclick();eq(app.state.board,'0'.repeat(108),'clear');
 byId('undo').onclick();eq(app.token(app.state.board,i),518,'undo clear');
 byId('submit').onclick();eq(byId('feedback').textContent,'Fill every cell before submitting.','incomplete feedback');
 byId('notes').onclick();
 for(const k of [0,1]){app.select(k);app.edit(1);}
 eq(app.analyze(app.state).errors.size>=2,true,'duplicate row flagged');
 app.changed(answer(puzzles[0]));eq(app.analyze(app.state).errors.size,0,'correct solution');eq(app.analyze(app.state).matched.size,app.state.clues.length,'all cages matched');
 app.select(i);byId('notes').onclick();app.edit(2);byId('notes').onclick();
 byId('open-settings').click();eq(byId('sudoku-settings').open,true,'settings');byId('settings-dark-mode').checked=true;byId('settings-dark-mode').change();eq(document.documentElement.dataset.theme,'dark','theme toggle');byId('cancel-settings').click();
 await byId('flip').onclick();eq(app.state.cells.length,81,'Hard cells');eq(app.state.board,'0'.repeat(243),'separate modes');
 const j=0;app.select(j);app.edit(9);await app.startGuest();eq(app.state.user.id,'guest','guest verified');eq(app.digit(app.state.board,j),9,'Hard guest transfer');await app.save(false);
 await byId('flip').onclick();eq(app.token(app.state.board,i),514,'Normal guest transfer');await app.save(false);await app.load();eq(app.token(app.state.board,i),514,'server resume notes');
 app.changed('0'.repeat(108));await app.save(true);eq(points,0,'incorrect no points');eq(byId('feedback').textContent,'Not quite. Keep going.','incorrect feedback');
 fail=true;app.changed(answer(puzzles[0]));await app.save(false);eq(byId('retry').hidden,false,'failed save retry visible');await app.save(false);eq(app.state.dirty,false,'retry saved');
 let resume;pauseWrite=new Promise(r=>resume=r);const prior=submitCalls;const auto=app.save(false);eq(byId('submit').disabled,false,'submit enabled during autosave');
 await app.save(true);eq(submitCalls,prior,'queued submit not parallel');pauseWrite=null;resume();await auto;eq(points,1,'queued correct Normal award');
 eq(byId('solved-status').hidden,false,'solved UI');await app.load();eq(app.state.done,true,'solved reload');await app.save(true);eq(points,1,'no repeat award');
 await byId('flip').onclick();eq(app.digit(app.state.board,j),9,'Hard resumed');app.changed(answer(puzzles[1]));await app.save(true);eq(points,2,'Hard award');
 day='2027-01-11';now='2027-01-11T10:00:00Z';await app.load();eq(app.state.board,'0'.repeat(243),'weekly rollover');eq(app.state.done,false,'new week unlocked');
 user={id:'registered',is_anonymous:false};await app.load();eq(app.state.user.id,'registered','registered account load');eq(app.state.board,'0'.repeat(243),'account isolation');
 return 'Discodoku simulated lifecycle PASS: clues, sums, candidates, keyboard/touch, theme, undo, clear, guest transfer, resume, retry, queued submit, awards, rollover and account switch';
}
console.log(await checkDiscodoku(fs.readFileSync(new URL('../play/discodoku/game.js',import.meta.url),'utf8'),generate));
