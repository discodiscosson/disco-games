const fs = require('node:fs');
const path = require('node:path');
async function checkTango(source) {
  function equal(a,b,m){if(a!==b)throw Error(m+': '+JSON.stringify(a)+' !== '+JSON.stringify(b));}
  function node(){return {hidden:false,disabled:false,dataset:{},attrs:new Map(),children:[],textContent:'',style:{setProperty(){}},
    toggleAttribute(k,v){if(v)this.attrs.set(k,'');else this.attrs.delete(k);},setAttribute(k,v){this.attrs.set(k,v);},removeAttribute(k){this.attrs.delete(k);},replaceChildren(...c){this.children=c;},
    addEventListener(k,f){this[k]=f;},showModal(){this.open=true;},close(){this.open=false;},querySelector(){return node();},focus(){this.onfocus?.();}};}
  const nodes=new Map();
  const byId=id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id);};
  const document={getElementById:byId,createElement:()=>node(),querySelector:()=>null,querySelectorAll:()=>[],addEventListener(){},hidden:false};
  const window={addEventListener(){}};
  const store=()=>{const map=new Map();return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k)};};
  const localStorage=store(),sessionStorage=store();
  const puzzles=[6,8].map(n=>{const line=n===6?'001011':'00110011';const solution=Array.from({length:n},(_,i)=>i%2?line.replace(/[01]/g,c=>c==='0'?'1':'0'):line).join('');
    return {givens:solution[0]+'.'.repeat(n*n-1),horizontal:'='+'.'.repeat(n*(n-1)-1),vertical:'!'+'.'.repeat(n*(n-1)-1),solution};});
  let pauseWrite=null,submitCalls=0;
 const rows=new Map();let user=null,day='2027-01-01',points=0,now='2027-01-01T10:00:00Z';
  function createDiscoRpcClient(){
    const snapshot=hard=>{
      const puzzle=puzzles[Number(hard)], {solution,...clues}=puzzle;
      return {...clues,day,number:day.endsWith('02')?2:1,available:true,reset_at:new Date(Date.parse(now)+3600000).toISOString(),server_now:now,
      board:null,history:[],revision:0,done:false,...rows.get((user?.id||'anon')+day+hard)};
    };
    const rpc=async(name,args)=>{
      const h=name.includes('_hard_'),key=(user?.id||'anon')+day+h,old=snapshot(h);
      if(name.endsWith('_state'))return old;
      if(name.endsWith('_write')){
        if(!user)throw Error('Unsigned write');
        if(pauseWrite&&!args.p_submit)await pauseWrite;
     if(args.p_submit)submitCalls++;
     if(args.p_day!==day)return {status:'expired'};
        if(old.done)return {...old,status:'solved'};
        if(args.p_revision!==old.revision)return {...old,status:'conflict'};
        equal(args.p_board[0],puzzles[Number(h)].givens[0],'fixed clue');
        const done=args.p_submit&&args.p_board===puzzles[Number(h)].solution;
        const row={board:args.p_board,history:args.p_history,revision:args.p_revision+1,done};
        rows.set(key,row);if(done)points++;
        return {revision:row.revision,status:done?'won':args.p_submit?'invalid':'saved'};
      }
      throw Error(name);
    };
    return {account:async()=>user,createGuest:async()=>{user={id:'guest',is_anonymous:true};},matchesSession:()=>true,rpc,publicRpc:rpc};
  }
  const code=source.replace(/^import .*;\s*$/gm,'').replace(/void load\(\);\s*$/,'');
  const app=new Function('document','window','localStorage','sessionStorage','createDiscoRpcClient','guestChallenge','setTimeout','clearTimeout','setInterval',
    code+'\nreturn {load,save,select,edit,startGuest,changed,key,get state(){return state;}};')(document,window,localStorage,sessionStorage,createDiscoRpcClient,async()=> 'captcha',()=>1,()=>{},()=>1);
  await app.load();equal(byId('submit').disabled,false,'submit enabled on initial incomplete board'); equal(app.state.board.length,36,'Normal size');
  equal(byId('count').textContent,'1 / 36 cells','initial count');
  equal(app.state.cells[0].attrs.get('aria-disabled'),'true','fixed accessibility');
  equal(app.state.cells[0].dataset.east,'=','horizontal link');equal(app.state.cells[0].dataset.south,'×','vertical link');
  app.select(0);app.edit('1');equal(app.state.board[0],'0','fixed immutability');
  app.select(2);app.edit('1');equal(app.state.board[2],'1','Normal edit');
  await byId('flip').onclick();equal(app.state.board.length,64,'Hard size');equal(app.state.board[2],'.','separate draft');
  app.select(3);app.edit('0');await app.startGuest();equal(app.state.user.id,'guest','guest verified');equal(app.state.board[3],'0','Hard unsigned adoption');
  await app.save(false);await byId('flip').onclick();equal(app.state.board[2],'1','Normal unsigned adoption');await app.save(false);

 let resumeWrite;pauseWrite=new Promise(resolve=>{resumeWrite=resolve;});
 const priorCalls=submitCalls;const auto=app.save(false);
 equal(byId('submit').disabled,false,'submit stays enabled during autosave');
 await byId('submit').onclick();equal(submitCalls,priorCalls,'submit queued, no parallel write');
 pauseWrite=null;resumeWrite();await auto;
 equal(submitCalls,priorCalls+1,'queued submit executed');equal(points,0,'incomplete submit awards nothing');equal(byId('submit').disabled,false,'submit stays enabled after rejection');
  app.changed('0'.repeat(36));await app.save(true);equal(points,0,'invalid awards none');equal(byId('board').attrs.has('data-solved'),false,'invalid no solved state');
  app.changed(puzzles[0].solution);await app.save(true);equal(points,1,'Normal award');equal(byId('board').attrs.has('data-solved'),true,'green solved state');equal(byId('submit').hidden,true,'solved hides submit');
  await app.load();equal(app.state.done,true,'solved survives reload');await app.save(true);equal(points,1,'repeat no point');
  await byId('flip').onclick();equal(app.state.done,false,'Hard unsolved');equal(app.state.board[3],'0','Hard retained');equal(byId('submit').hidden,false,'active submit visible');
  app.changed(puzzles[1].solution);await app.save(true);equal(points,2,'Hard award');
  day='2027-01-02';now='2027-01-02T10:00:00Z';await app.load();equal(app.state.done,false,'new day unlocked');equal(app.state.board,puzzles[1].givens,'new day fresh');
  equal(byId('board').attrs.has('data-solved'),false,'new day removes solved');
  return 'Tango: Normal/Hard, fixed clues, links, draft adoption, invalid/valid solves, independent scoring, reload and rollover PASS';
}
checkTango(fs.readFileSync(path.join(__dirname,'../play/tango/game.js'),'utf8')).then(console.log).catch(e=>{console.error(e);process.exitCode=1;});
