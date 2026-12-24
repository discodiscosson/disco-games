import fs from 'node:fs';
async function checkDaily(source,cageSource,genSource){
 const eq=(a,b,m)=>{if(a!==b)throw Error(m+': '+JSON.stringify([a,b]));};
 const {bank}=new Function(genSource.replace(/^export /gm,'')+'\nreturn {bank};')();
 const {applyCages}=new Function(cageSource.replace(/^export /gm,'')+'\nreturn {applyCages};')();
 const puzzles=bank(2,[314159,271828]);
 function node(){return {hidden:false,disabled:false,dataset:{},attrs:new Map(),children:[],textContent:'',innerHTML:'',
  hasAttribute(k){return this.attrs.has(k);},setAttribute(k,v){this.attrs.set(k,String(v));},toggleAttribute(k,v){if(v)this.attrs.set(k,'');else this.attrs.delete(k);},
  append(...c){for(const x of c)x.parentElement=this;this.children.push(...c);},addEventListener(k,f){this[k+'Handler']=f;},click(){return this.clickHandler?.();},focus(){this.focusHandler?.();},showModal(){this.open=true;},close(){this.open=false;}};}
 const store=()=>{const map=new Map();return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k),map};};
 const localStorage=store(),sessionStorage=store(),rows=new Map();let user=null,day='2026-12-24',number=1,points=0,fail=false;
 const modes={};
 function make(daily,killer=false){
  const nodes=new Map(),byId=id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id);};
  const grid=byId('board');if(killer)grid.attrs.set('data-killer','');if(daily)grid.attrs.set('data-daily','');
  const listeners={},doc={getElementById:byId,createElement:()=>node(),querySelector:()=>byId('title'),documentElement:{dataset:{theme:'light'}},addEventListener:(k,f)=>listeners[k]=f,hidden:false};
  const window={addEventListener(){},setDiscoTheme(v){doc.documentElement.dataset.theme=v;}};
  const client=()=>{
   const snapshot=(h,isDaily)=>{
    const date=isDaily?day:'2026-12-21',key=[user?.id,isDaily,h,date].join(':');
    const p=puzzles[Number(h)][isDaily?number-1:0];
    const row=rows.get(key);
    return {week:date,number:isDaily?number:undefined,givens:p.givens,board:null,notes:null,revision:0,status:'play',reset_at:new Date(Date.now()+3600000).toISOString(),server_now:new Date().toISOString(),...row};
   };
   const rpc=async(name,args)=>{
    const isDaily=name.startsWith('disco_sudoku_daily_'),h=name.includes('_hard_');
    const old=snapshot(h,isDaily),key=[user?.id,isDaily,h,old.week].join(':');
    if(name.endsWith('_state'))return old;
    if(!name.endsWith('_write')||!user)throw Error('Unexpected RPC '+name);
    if(fail){fail=false;throw Error('Network');}
    if(args.p_week!==old.week)return {status:'stale'};
    if(old.status==='solved')return old;
    if(args.p_revision!==old.revision)return {...old,status:'conflict'};
    const correct=args.p_submit&&args.p_board===puzzles[Number(h)][isDaily?number-1:0].solution;
    const row={board:args.p_board,notes:args.p_notes,revision:args.p_revision+1,status:correct?'solved':'continue'};
    rows.set(key,row);if(correct)points++;
    return {status:correct?'solved':args.p_submit?'incorrect':'saved',revision:row.revision};
   };
   return {account:async()=>user,createGuest:async()=>{user={id:'guest',is_anonymous:true};},matchesSession:()=>true,rpc,publicRpc:rpc};
  };
  const clean=source.replace(/^import .*;\s*$/gm,'').replace(/await import\('[^']+'\)/,'cageRendererFixture').replace(/void load\(\);\s*$/,'');
  const app=new Function('document','window','performance','localStorage','sessionStorage','createDiscoRpcClient','guestChallenge','setTimeout','clearTimeout','setInterval','cageRendererFixture',
  clean+'\nreturn {load,edit,select,undo,save,switchMode,startGuest,recheck,endpoint,cacheKey,get state(){return state;}};')(doc,window,{getEntriesByType:()=>[]},localStorage,sessionStorage,client,async()=> 'captcha',()=>1,()=>{},()=>1,{applyCages});
  return {app,byId,doc,listeners};
 }
 const weekly=make(false),daily=make(true);
 await weekly.app.load();await daily.app.load();
 eq(weekly.app.endpoint('state'),'disco_sudoku_state','Weekly RPC unchanged');
 eq(daily.app.endpoint('state'),'disco_sudoku_daily_state','Daily RPC');
 eq(daily.byId('title').textContent,'Sudoku Daily','title');
 eq(daily.byId('week').textContent,'Today’s puzzle #1','Daily label');
 eq(weekly.byId('week').textContent,'Week of Dec 21','Weekly label');
 eq(daily.byId('board').children.length,9,'9 rows');
 eq(daily.byId('board').children.flatMap(r=>r.children).length,81,'81 cells');
 const normal=puzzles[0][0],hard=puzzles[1][0],empty=normal.givens.indexOf('0'),second=normal.givens.indexOf('0',empty+1),locked=normal.givens.search(/[1-9]/),hardEmpty=hard.givens.indexOf('0');
 daily.app.select(locked);daily.app.edit(9);eq(daily.app.state.board[locked],normal.givens[locked],'fixed clue cannot change');
 weekly.app.select(empty);weekly.app.edit(9);daily.app.select(empty);daily.app.edit(1);daily.app.select(second);daily.byId('notes').click();daily.app.edit(3);
 eq(daily.app.state.notes[second],4,'notes');daily.app.undo();eq(daily.app.state.notes[second],0,'undo notes');daily.app.edit(4);daily.byId('notes').click();
 eq(weekly.app.state.board[empty],'9','independent weekly draft');
 await daily.app.switchMode();eq(daily.app.endpoint('state'),'disco_sudoku_daily_hard_state','Hard endpoint');
 eq(daily.app.state.board.join(''),hard.givens,'Hard independent');daily.app.select(hardEmpty);daily.app.edit(7);
 await daily.app.startGuest();eq(daily.app.state.user.id,'guest','guest verified');eq(daily.app.state.board[hardEmpty],'7','Hard guest draft');
 await daily.app.save(false);await daily.app.switchMode();eq(daily.app.state.board[empty],'1','Normal guest transfer');eq(daily.app.state.notes[second],8,'Normal notes transfer');
 await daily.app.save(false);await daily.app.load();eq(daily.app.state.notes[second],8,'resume notes');
 for(let i=0;i<81;i++){daily.app.select(i);daily.app.edit(1);}await daily.app.save(true);eq(points,0,'incorrect no point');
 for(let i=0;i<81;i++){daily.app.select(i);daily.app.edit(Number(normal.solution[i]));}
 fail=true;await daily.app.save(false);eq(daily.byId('retry').hidden,false,'retry offered');await daily.app.save(false);
 await daily.app.save(true);eq(points,1,'Daily Normal point');eq(daily.app.state.solved,true,'solved state');eq(daily.byId('feedback').innerHTML.includes('tomorrow'),true,'tomorrow message');
 await daily.app.save(true);eq(points,1,'duplicate no point');
 await daily.app.switchMode();for(let i=0;i<81;i++){daily.app.select(i);daily.app.edit(Number(puzzles[1][0].solution[i]));}await daily.app.save(true);eq(points,2,'Hard point');
 day='2026-12-25';number=2;await daily.app.load();eq(daily.app.state.board.join(''),puzzles[1][1].givens,'next day givens');eq(daily.byId('week').textContent,'Today’s puzzle #2','new number');
 await weekly.app.load();eq(weekly.app.state.week,'2026-12-21','weekly still same date');
 return 'Sudoku Daily simulated source PASS: separate modes, Weekly isolation, 81 cells, notes, undo, guest transfer, resume, retry, incorrect/correct, duplicate award, day rollover';
}
console.log(await checkDaily(...['../play/sudoku/game.js','../play/killer-sudoku/cages.js','./generate-sudoku-daily.mjs'].map(p=>fs.readFileSync(new URL(p,import.meta.url),'utf8'))));
