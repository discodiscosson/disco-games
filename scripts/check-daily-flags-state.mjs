import fs from 'node:fs';
async function checkDailyFlags(source) {
 const eq=(a,b,m)=>{if(a!==b)throw Error(m+': '+JSON.stringify([a,b]));};
 const names=['France','Sweden','Nepal','Qatar','Eritrea','Japan','Canada','Chile','Kenya','Fiji'];
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="60" height="40"/>';
 let user=null,day='2026-12-28',rounds=new Map(),points=0,failWrite=false,currentSession=true,reloaded=0;
 const row=()=>rounds.get(user?.id+':'+day);
 const snapshot=()=>{
   const r=row(),answers=r?.answers||[],index=answers.length,correct_count=answers.filter(a=>a.status==='correct').length,done=index===10;
   return {day,available:true,number:day.endsWith('28')?1:2,started:!!r,done,won:done&&correct_count===10,index,correct_count,answers:JSON.parse(JSON.stringify(answers)),reset_at:new Date(Date.now()+3600000).toISOString(),server_now:new Date().toISOString(),
     question:r&&!done?{svg,checked:true,continent:'Europe'}:null};
 };
 const rpc=async(name,args)=>{
  if(name.endsWith('_names'))return names;
  if(name.endsWith('_state'))return snapshot();
  if(!user)throw Error('Missing user');
  if(args.p_day!==day)return {status:'stale'};
  if(name.endsWith('_start')){
    if(!row())rounds.set(user.id+':'+day,{answers:[]});
    return snapshot();
  }
  if(name.endsWith('_answer')){
   if(!row())return {status:'not_started'};
   const a=row().answers,i=args.p_index;
   if(i>a.length)return {status:'conflict'};
   if(i===a.length){
    a.push({index:i,status:args.p_guess===null?'skipped':args.p_guess===names[i]?'correct':'wrong',name:names[i],guess:args.p_guess});
    if(a.length===10&&a.every(x=>x.status==='correct'))points++;
   }
   if(failWrite){failWrite=false;throw Error('Network lost after write');}
   const d=snapshot();return {status:'accepted',result:a[i],correct_count:d.correct_count,done:d.done,won:d.won};
  }
  throw Error('Unexpected RPC '+name);
 };
 const make=()=>{
  const nodes=new Map();
  const node=()=>({hidden:false,disabled:false,open:false,dataset:{},style:{},children:[],textContent:'',
    classList:{toggle(){}},querySelector(){return this;},append(...a){this.children.push(...a);},replaceChildren(...a){this.children=a;},setAttribute(){},
    async decode(){},showModal(){this.open=true;},close(){this.open=false;}});
  const byId=id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id)};
  const document={hidden:false,getElementById:byId,createElement:node,querySelector:q=>q==='dialog[open]'?(byId('capital-result').open?byId('capital-result'):null):byId('main'),addEventListener(){}};
  const keyboard={enabled:false,reset(){},setEnabled(v){this.enabled=v;}};
  const client={account:async()=>user,createGuest:async()=>{user={id:'guest',is_anonymous:true};},publicRpc:rpc,rpc,matchesSession:()=>currentSession};
  const code=source.replace(/^import .*;\s*$/gm,'').replace(/void load\(\);\s*$/,'');
  const app=new Function('document','window','location','createDiscoRpcClient','createDiscoKeyboard','createSuggestions','guestChallenge','shouldShowAnswers','setInterval',
   code+'\nreturn {load,start,submit,refreshIfNeeded,getState:()=>state};'
  )(document,{scrollTo(){},addEventListener(){}},{reload(){reloaded++;}},()=>client,()=>keyboard,()=>()=>[],async()=> 'captcha',()=>true,()=>0);
  return {app,byId,keyboard};
 };
 let ui=make();
 await ui.app.load();eq(ui.byId('start-guest').hidden,false,'Guest gate');eq(ui.byId('start').disabled,true,'Unsigned start disabled');
 await ui.byId('start-guest').onclick();eq(ui.byId('start').disabled,false,'Guest verified');
 await ui.app.start();eq(ui.byId('position').textContent,'Flag 1 of 10','Start');eq(ui.byId('marks').children.length,10,'Ten marks');eq(ui.keyboard.enabled,true,'Keyboard enabled');
 await ui.app.submit(names[0]);eq(ui.byId('capital-result-title').textContent,'Correct','Correct verdict');eq(points,0,'No individual points');eq(ui.keyboard.enabled,false,'Modal locks keyboard');
 ui.byId('capital-result').close();await ui.app.load({resume:true});
 eq(ui.byId('position').textContent,'Flag 2 of 10','Resume after answer');
 failWrite=true;await ui.app.submit(names[1]);eq(ui.byId('retry').hidden,false,'Lost response recovery offered');eq(row().answers.length,2,'Answer committed once');
 ui=make();await ui.app.load();eq(ui.byId('start').textContent,'Continue today’s round','Resume checkpoint');await ui.app.start();eq(ui.byId('position').textContent,'Flag 3 of 10','Server resume');
 for(let i=2;i<10;i++){await ui.app.submit(names[i]);ui.byId('capital-result').close();await ui.app.load({resume:true});}
 eq(ui.byId('summary-title').textContent,'Perfect round!','Perfect');eq(ui.byId('score').textContent,'10 / 10 correct','Perfect count');eq(points,1,'One point');
 await ui.app.start();eq(points,1,'Cannot restart');await ui.app.load();eq(ui.byId('summary').hidden,false,'Finished state persisted');
 user={id:'registered'};ui=make();await ui.app.load();await ui.app.start();
 await ui.app.submit(null);eq(ui.byId('capital-result-title').textContent,'Skipped','Skip verdict');ui.byId('capital-result').close();await ui.app.load({resume:true});
 await ui.app.submit('Wrong');eq(ui.byId('capital-result-title').textContent,'Incorrect','Wrong verdict');ui.byId('capital-result').close();await ui.app.load({resume:true});
 for(let i=2;i<10;i++){await ui.app.submit(names[i]);ui.byId('capital-result').close();await ui.app.load({resume:true});}
 eq(ui.byId('score').textContent,'8 / 10 correct','Imperfect');eq(points,1,'No imperfect award');eq(ui.byId('points').textContent,'0 points · 10/10 needed','No award message');
 day='2026-12-29';await ui.app.load();eq(ui.byId('start').textContent,'Start today’s round','New day');await ui.app.start();eq(ui.byId('position').textContent,'Flag 1 of 10','Reset');
 currentSession=false;await ui.app.submit(names[0]);eq(reloaded,1,'Account change');eq(row().answers.length,0,'No answer written to changed session');
 return 'Daily Flags PASS: guest gate, ten questions, result sheets, lost response, server resume, perfect and imperfect score, daily reset, account switch';
}

console.log(await checkDailyFlags(fs.readFileSync(new URL('../play/daily-flags/game.js',import.meta.url),'utf8')));
