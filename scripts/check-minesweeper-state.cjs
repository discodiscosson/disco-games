const fs=require('node:fs');
const path=require('node:path');
async function checkMinesweeper(source){
 const eq=(a,b,m)=>{if(a!==b)throw Error(m+': '+JSON.stringify(a)+' !== '+JSON.stringify(b));};
 function node(){return {hidden:false,disabled:false,dataset:{},attrs:new Map(),children:[],textContent:'',toggleAttribute(k,v){if(v)this.attrs.set(k,'');else this.attrs.delete(k);},setAttribute(k,v){this.attrs.set(k,v);},removeAttribute(k){this.attrs.delete(k);},replaceChildren(...c){this.children=c;},addEventListener(k,f){this[k]=f;},showModal(){this.open=true;},close(){this.open=false;},focus(){this.onfocus?.();}};}
 const nodes=new Map(),byId=id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id);};
 const document={getElementById:byId,createElement:()=>node(),querySelector:()=>null,addEventListener(){},hidden:false};
 const window={addEventListener(){}};
 const store=new Map(),sessionStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v))};
 let user=null,day='2027-01-01',now='2027-01-01T10:00:00Z',points=0,writes=0,stale=false,delay=null;
 const rows=new Map();
 // Synthetic boards only. Mine locations never appear in the client's state.
 const fixtures=[8,12].map(n=>{
  const count=n===8?10:25,mines=new Set(Array.from({length:count},(_,i)=>n*n-i-1));
  const neighbors=i=>Array.from({length:n*n},(_,j)=>j).filter(j=>j!==i&&Math.abs(i%n-j%n)<=1&&Math.abs(Math.floor(i/n)-Math.floor(j/n))<=1);
  const number=i=>String(neighbors(i).filter(j=>mines.has(j)).length);
  function reveal(board,i){
   if(board[i]!=='.')return board;
   const b=board.split('');
   if(mines.has(i)){b[i]='x';return b.join('');}
   const todo=[i];
   while(todo.length){const j=todo.pop();if(b[j]!=='.')continue;b[j]=number(j);if(b[j]==='0')todo.push(...neighbors(j));}
   return b.join('');
  }
  // Start with all safe cells uncovered except two, to exercise victory and loss quickly.
  const initial=Array.from({length:n*n},(_,i)=>mines.has(i)||i===0||i===1?'.':number(i)).join('');
  return {n,count,mines,initial,reveal};
 });
 const makeClient=()=>{
  const snapshot=h=>{const f=fixtures[+h],saved=rows.get((user?.id||'public')+day+h);return {day,number:1,available:true,reset_at:new Date(Date.parse(now)+3600000).toISOString(),server_now:now,mine_count:f.count,board:f.initial,revision:0,done:false,won:false,...saved};};
  const rpc=async(name,args)=>{
   const h=name.includes('_hard_'),f=fixtures[+h],old=snapshot(h),key=(user?.id||'public')+day+h;
   if(name.endsWith('_state'))return old;
   if(!name.endsWith('_move')||!user)throw Error('Unsigned or unknown write');
   writes++;if(delay)await delay;
   if(args.p_day!==day)return {status:'expired'};
   if(stale){stale=false;rows.set(key,{...old,revision:old.revision+1});return {...snapshot(h),status:'conflict'};}
   if(old.done)return old;
   if(args.p_revision!==old.revision)return {...old,status:'conflict'};
   const i=args.p_cell,v=old.board[i];
   const b=args.p_action==='reveal'?f.reveal(old.board,i):v==='.'||v==='f'?old.board.slice(0,i)+(v==='.'?'f':'.')+old.board.slice(i+1):old.board;
   const won=(b.match(/[0-8]/g)||[]).length===f.n*f.n-f.count&&!b.includes('x'),lost=b.includes('x');
   const row={board:b,revision:old.revision+(b!==old.board?1:0),done:won||lost,won,status:won?'solved':lost?'lost':'continue'};
   rows.set(key,row);if(won&&!old.done)points++;return row;
  };
  return {account:async()=>user,createGuest:async()=>{user={id:'guest',is_anonymous:true};},matchesSession:()=>true,rpc,publicRpc:rpc};
 };
 const code=source.replace(/^import .*;\s*$/gm,'').replace(/void load\(\);\s*$/,'');
 const app=new Function('document','window','sessionStorage','createDiscoRpcClient','guestChallenge','setInterval',code+'\nreturn {load,move,startGuest,get state(){return state;}};')(document,window,sessionStorage,makeClient,async()=> 'captcha',()=>1);
 await app.load();eq(app.state.cells.length,64,'Normal');eq(app.state.mine_count,10,'Normal mines');
 eq(app.state.board,fixtures[0].initial,'safe initial');await app.move(0,'reveal');eq(writes,0,'unsigned no write');
 await app.startGuest();eq(app.state.user.id,'guest','guest verified');
 let resume;delay=new Promise(r=>{resume=r;});const pending=app.move(0,'flag');eq(byId('flip').disabled,true,'cannot switch during action');await app.move(1,'reveal');eq(writes,1,'no parallel move');delay=null;resume();await pending;
 eq(app.state.board[0],'f','flag placed');eq(app.state.cells[0].textContent,'⚑','flag glyph unchanged');await app.move(0,'reveal');eq(writes,1,'flag protects');await app.move(0,'flag');eq(app.state.board[0],'.','flag removed');
 stale=true;await app.move(63,'flag');eq(app.state.revision,3,'conflict reload');
 await app.move(63,'flag');eq(app.state.board[63],'f','flag saved');
 await byId('flip').onclick();eq(app.state.cells.length,144,'Hard');eq(app.state.mine_count,25,'Hard mines');eq(app.state.board[143],'.','separate board');
 await app.move(143,'reveal');eq(app.state.done,true,'mine hit ends mode');eq(app.state.won,false,'loss');eq(points,0,'loss no points');eq(byId('lost-status').hidden,false,'loss displayed');eq(app.state.cells[143].dataset.symbol,'x','mine style hook');eq(app.state.cells[143].textContent,'','no old mine glyph');eq(app.state.cells[143].attrs.get('aria-label'),'Row 12, column 12, mine','accessible mine label');const afterLoss=writes;await app.move(0,'reveal');eq(writes,afterLoss,'terminal no moves');await app.load();eq(app.state.done,true,'loss persists');eq(app.state.cells[143].dataset.symbol,'x','mine style persists on reload');eq(app.state.cells[143].textContent,'','no old glyph after reload');
 await byId('flip').onclick();eq(app.state.board[63],'f','Normal flag persists');
 await app.move(0,'reveal');eq(app.state.done,true,'flood solves');eq(app.state.won,true,'won');eq(points,1,'award once');eq(byId('solved-status').hidden,false,'solved displayed');
 await app.load();await app.move(63,'flag');eq(points,1,'no duplicate award');
 day='2027-01-02';now='2027-01-02T10:00:00Z';await app.load();eq(app.state.done,false,'new day unlocked');eq(app.state.revision,0,'fresh revision');eq(app.state.board,fixtures[0].initial,'new opening');
 return 'Minesweeper lifecycle PASS: safe opening, unsigned protection, guest, flags, serialized moves, conflict reload, independent modes, terminal loss, automatic win, no duplicate award, rollover';
}
checkMinesweeper(fs.readFileSync(path.join(__dirname,'../play/minesweeper/game.js'),'utf8')).then(console.log).catch(e=>{console.error(e);process.exitCode=1;});
