import fs from 'node:fs';
import {generate} from './generate-battleships.mjs';
async function checkBattleships(source,generate){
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
 const puzzles=[8,10].map(n=>generate(n,31415+n)),answer=p=>p.solution;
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
  code+'\nreturn {load,save,select,edit,startGuest,changed,validBoard,puzzleValid,analyze,fleet,get state(){return state;}};')(document,window,localStorage,sessionStorage,client,async()=> 'captcha',()=>1,()=>{},()=>1);
 await app.load();
 eq(app.state.board,puzzles[0].clues.givens,'Normal givens');eq(app.state.cells.length,64,'Normal cells');eq(byId('board').children.length,81,'Normal clue grid');
 eq(app.state.rowClues.length,8,'row clues');eq(app.state.colClues.length,8,'column clues');
 const fixed=app.state.clues.givens.indexOf('1'),i=app.state.clues.givens.indexOf('0'),initial=app.state.board;
 app.select(fixed);app.edit('0');eq(app.state.board,initial,'given locked');
 eq(app.validBoard(initial.slice(0,fixed)+'0'+initial.slice(fixed+1),app.state),false,'given validation');
 app.state.cells[i].onclick();eq(app.state.board[i],'1','touch ball');
 app.state.cells[i].onclick();eq(app.state.board[i],'0','toggle ball');
 byId('water-mode').onclick();app.state.cells[i].onclick();eq(app.state.board[i],'2','touch water');
 byId('board').onkeydown({key:'b',preventDefault(){}});eq(app.state.board[i],'1','keyboard ball');
 byId('undo').onclick();eq(app.state.board[i],'2','undo');
 byId('clear').onclick();byId('confirm-clear').onclick();eq(app.state.board,initial,'clear preserves givens');
 byId('undo').onclick();eq(app.state.board[i],'2','undo clear');
 byId('submit').onclick();eq(byId('feedback').textContent,'Place every disco ball before submitting.','incomplete feedback');
 const synthetic={board:'1'+'0'.repeat(8)+'1'+'0'.repeat(54)};
 eq(app.analyze(synthetic,8).errors.size,2,'diagonal contact flagged');
 const bent={board:'11'+'0'.repeat(6)+'1'+'0'.repeat(55)};
 eq(app.analyze(bent,8).errors.size,3,'bent ship flagged');
 const a=app.analyze({board:answer(puzzles[0])},8);
 eq(a.errors.size,0,'correct board no conflicts');eq(a.complete[1],3,'three single ships');eq(a.complete[2],2,'two double ships');eq(a.complete[3],1,'one triple ship');
 eq(a.countRows.join(','),puzzles[0].clues.rows.join(','),'row sums');
 eq(a.countCols.join(','),puzzles[0].clues.cols.join(','),'column sums');
 byId('open-settings').click();eq(byId('sudoku-settings').open,true,'settings');byId('settings-dark-mode').checked=true;byId('settings-dark-mode').change();eq(document.documentElement.dataset.theme,'dark','theme toggle');byId('cancel-settings').click();
 await byId('flip').onclick();eq(app.state.cells.length,100,'Hard cells');eq(byId('board').children.length,121,'Hard clue grid');eq(app.state.board,puzzles[1].clues.givens,'Hard givens');
 const j=app.state.clues.givens.indexOf('0');app.select(j);app.edit('1');await app.startGuest();eq(app.state.user.id,'guest','guest verified');eq(app.state.board[j],'1','Hard guest transfer');await app.save(false);
 await byId('flip').onclick();eq(app.state.board[i],'2','Normal guest transfer');await app.save(false);await app.load();eq(app.state.board[i],'2','server resume water');
 app.changed(puzzles[0].clues.givens);await app.save(true);eq(points,0,'incorrect no points');eq(byId('feedback').textContent,'Not quite. Keep going.','incorrect feedback');
 const implicit=puzzles[0].solution.split('').map((v,k)=>v==='2'&&puzzles[0].clues.givens[k]==='0'?'0':v).join('');
 fail=true;app.changed(implicit);await app.save(false);eq(byId('retry').hidden,false,'failed save retry visible');await app.save(false);eq(app.state.dirty,false,'retry saved');
 let resume;pauseWrite=new Promise(r=>resume=r);const prior=submitCalls;const auto=app.save(false);eq(byId('submit').disabled,false,'submit enabled during autosave');
 await app.save(true);eq(submitCalls,prior,'queued submit not parallel');pauseWrite=null;resume();await auto;eq(points,1,'queued correct Normal award');
 eq(app.state.board,answer(puzzles[0]),'unknown water normalized');eq(byId('solved-status').hidden,false,'solved UI');await app.load();eq(app.state.done,true,'solved reload');await app.save(true);eq(points,1,'no repeat award');
 await byId('flip').onclick();eq(app.state.board[j],'1','Hard resumed');app.changed(answer(puzzles[1]));await app.save(true);eq(points,2,'Hard award');
 day='2027-01-11';now='2027-01-11T10:00:00Z';await app.load();eq(app.state.board,puzzles[1].clues.givens,'weekly rollover');eq(app.state.done,false,'new week unlocked');
 user={id:'registered',is_anonymous:false};await app.load();eq(app.state.user.id,'registered','registered account load');eq(app.state.board,puzzles[1].clues.givens,'account isolation');
 return 'Battleships simulated lifecycle PASS: fleet, given clues, diagonal contacts, water normalization, keyboard/touch, theme, undo, clear, guest transfer, resume, retry, queued submit, awards, rollover and account switch';
}
console.log(await checkBattleships(fs.readFileSync(new URL('../play/battleships/game.js',import.meta.url),'utf8'),generate));
