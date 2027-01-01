/* Deterministic isolated test of actual Home and Auth scripts.
 * Hold profile/style and snapshot responses to prove ordering.
 * No browser credentials, external network or real accounts. */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = name => fs.readFileSync(path.resolve(__dirname,'../../mobile-shell',name),'utf8');
const ids = ['tango','zip','minesweeper','queens-star-battle','hashi','skyscrapers','akari','sudoku-daily','killer-sudoku-daily'];
const user = {id:'fixture-A',is_anonymous:false};
const session = {user,access_token:'fixture-token',expires_at:Math.floor(Date.now()/1000)+3600};
const deferred = () => {
  let resolve;
  const promise = new Promise(r=>{resolve=r;});
  return {promise,resolve};
};
const flush = () => new Promise(resolve=>setImmediate(resolve));
const timer = () => new Promise(resolve=>setTimeout(resolve,15));
function fixture() {
  const model = {session, kind:'loading', root:null, checks:[], profiles:[], styles:[], snapshots:[], renders:0};
  const panel = {innerHTML:''};
  const root = {isConnected:true,querySelector(selector){return selector==='[data-home-daily-panel]'?panel:null;},querySelectorAll(){return [];}};
  const other = {dataset:{homeKind:'loading'}};
  const client = {
    from(){return {select(){return this;},eq(){return this;},maybeSingle(){
      const d=deferred(); model.profiles.push(d); return d.promise;
    }};},
    rpc(name,args,options) {
      assert.equal(options?.get,true);
      if(name==='disco_profile_styles') {
        const d=deferred(); model.styles.push(d); return d.promise;
      }
      return {abortSignal(){
        if(name==='disco_mumla_snapshot'){
          const d=deferred(); model.snapshots.push(d); return d.promise;
        }
        return Promise.resolve({data:null});
      }};
    }
  };
  const ctx=vm.createContext({
    URL,URLSearchParams,Date,JSON,Intl,AbortController,console,
    setTimeout,clearTimeout,setInterval:()=>1,clearInterval:()=>{},
    publicRankingsPreviewHost:'disabled.invalid',
    games:ids.map(id=>({id,name:id,art:id,url:'/play/'+id})),
    graphic:()=>'',escapeRankingText:x=>String(x),
    location:new URL('https://www.disco.games/'),
    document:{hidden:false,addEventListener(){},getElementById(){return null;},
      querySelector(selector){
        if(selector==='[data-home-kind]') return model.kind==='registered'?null:other;
        if(selector==='.home-returning') return model.kind==='registered'?model.root:null;
        if(selector==='[data-home-kind], .home-returning') return model.root||other;
        return null;
      }},
    window:{addEventListener(){},supabase:{createClient(){return client;}}},
    stubStorage:{getItem:()=>JSON.stringify(model.session)},
    stubClient:{auth:{
      getSession:async()=>({data:{session:model.session}}),
      getUser:async token=>{
        const d=deferred(); model.checks.push({token,...d}); return d.promise;
      },
      signOut:async()=>{model.session=null;return {error:null};}
    }},
    model,root,panel,other
  });
  vm.runInContext(read('auth.js'),ctx,{filename:'auth.js'});
  vm.runInContext(read('home.js'),ctx,{filename:'home.js'});
  vm.runInContext([
    'Object.assign(shellAuthStorage,stubStorage);',
    'authClient=stubClient;',
    "function homeViewKind(){return shellAuth.loading?'loading':shellAuth.user&&!shellAuth.user.is_anonymous?'registered':'guest';}",
    "function render(){model.renders++;model.kind=homeViewKind();other.dataset.homeKind=model.kind;model.root=model.kind==='registered'?root:null;updateHome();}",
    'function updateLibraryAccount(){}',
    'function updateGuestHomeControls(){}',
    'function normalizeProfileStyle(value){return value;}',
    'homeHeader=()=>{};',
    'renderHomeGames=state=>{state.continueGames=[];};',
    'renderHomeSummary=()=>{};',
    'paintWeeklyBox=()=>{};',
    'readHomeDiscoveryRanks=async()=>{};'
  ].join('\n'),ctx);
  const run = script => vm.runInContext(script,ctx);
  return {model,panel,run};
}
function snapshot(normal=['tango'],hard=['zip']) {
  return {data:{games:[],daily:{},weekly:{},server_now:new Date().toISOString(),
    daily_disco:{active:true,locked:true,games:ids.slice(0,7),normal,hard}}};
}
async function settleProfile(model,index) {
  model.profiles[index].resolve({data:{username:'Fixture A',country_code:'SE'}});
  model.styles[index].resolve({data:{}});
  await flush();
}
(async()=>{
  const {model,panel,run}=fixture();
  const first=run('loadShellAccount()');
  await flush();
  assert.equal(model.checks.length,1);
  assert.equal(model.snapshots.length,0);
  assert.equal(model.profiles.length,0);
  model.checks[0].resolve({data:{user}});
  await flush();
  assert.equal(run('shellAuth.loading'),false);
  assert.equal(model.kind,'registered');
  assert.equal(model.snapshots.length,1);
  assert.equal(model.profiles.length,1);
  assert.equal(model.styles.length,1);
  model.snapshots[0].resolve(snapshot());
  await flush();
  assert.match(panel.innerHTML,/1\/7 Normal/);
  assert.match(panel.innerHTML,/1\/7 Hard/);
  assert.equal(run('shellAuth.profile'),null);
  const initialRenders=model.renders;
  await settleProfile(model,0);
  await first;
  assert.equal(model.snapshots.length,1,'profile completion must not reload the snapshot');
  assert.equal(model.renders,initialRenders);
  console.log('PASS: verified Home and Daily Disco finish before delayed profile reads; no duplicate snapshot');

  run('resumeShellAccount(); resumeShellAccount(); resumeShellAccount();');
  await timer();
  assert.equal(model.checks.length,2,'coalesce resume events');
  assert.equal(run('shellAuth.rechecking'),true);
  assert.match(panel.innerHTML,/1\/7 Normal/);
  assert.equal(model.snapshots.length,1);
  run('resumeShellAccount()');
  await timer();
  assert.equal(model.checks.length,2,'do not duplicate an in-flight check');
  model.checks[1].resolve({data:{user}});
  await flush();
  assert.equal(model.snapshots.length,2);
  assert.match(panel.innerHTML,/1\/7 Normal/);
  assert.match(panel.innerHTML,/Updating/);
  model.snapshots[1].resolve(snapshot(['tango','zip'],['zip']));
  await flush();
  assert.match(panel.innerHTML,/2\/7 Normal/);
  await settleProfile(model,1);
  assert.equal(model.snapshots.length,2);
  console.log('PASS: same verified session retains its progress while rechecking and refreshing');

  run("homeState.discoDay='2000-01-01';homeTick(homeState,false)");
  assert.match(panel.innerHTML,/Loading/);
  assert.doesNotMatch(panel.innerHTML,/2\/7 Normal/);
  assert.equal(run('homeState.snapshot.daily_disco'),undefined);
  console.log('PASS: Stockholm day rollover invalidates old progress');

  const pending=run('loadShellAccount()');
  await flush();
  assert.equal(model.checks.length,3);
  model.session={...session,user:{id:'fixture-B',is_anonymous:false},access_token:'fixture-B-token'};
  model.checks[2].resolve({data:{user}});
  await pending;
  assert.equal(run('shellAuth.user'),null);
  assert.equal(run('shellAuth.privateClient'),null);
  assert.notEqual(model.kind,'registered');
  assert.equal(model.snapshots.length,2);
  console.log('PASS: storage/account change during verification clears private state and cannot publish old data');

  const rejected=fixture();
  const wrong=rejected.run('loadShellAccount()');
  await flush();
  rejected.model.checks[0].resolve({data:{user:{id:'other-user',is_anonymous:false}}});
  await wrong;
  assert.equal(rejected.run('shellAuth.user'),null);
  assert.equal(rejected.model.snapshots.length,0);
  const cold=rejected.run("discoBody('guest',false,true)");
  assert.match(cold,/–\/7 Normal/);
  assert.match(cold,/Loading/);
  assert.doesNotMatch(cold,/0\/7 Normal/);
  console.log('PASS: mismatched server identity is rejected; initial progress is unknown, not zero');
})().catch(err=>{console.error(err);process.exitCode=1;});
