// Run the real auth module with memory-only interfaces. No network or SDK credentials.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require.resolve('../mobile-shell/auth.js'),'utf8');
function setup() {
  const user = {id:'sample-a',is_anonymous:false};
  const session = {user, access_token:'synthetic-a'};
  const state = {stored:session, requests:[], deleted:0, reloaded:0, cleared:0, restarted:0};
  const auth = {
    stopAutoRefresh:async()=>{},
    startAutoRefresh:async()=>{state.restarted++;},
    getSession:async()=>({data:{session:state.stored}}),
    getUser:async()=>{state.beforeReply?.();return {data:{user}};},
    signOut:async opts=>{assert.equal(opts.scope,'local');state.stored=null;return {};}
  };
  const ctx=vm.createContext({
    URL,URLSearchParams,Request,Headers,Date,setTimeout,clearTimeout,auth,user,
    location:{...Object.fromEntries(['protocol','hostname','pathname','href','origin','hash'].map(k=>[k,new URL('https://www.disco.games/')[k]])),
      reload(){state.reloaded++;}},
    document:{addEventListener(){},getElementById(){return null;},querySelector(){return null;}},
    publicRankingsPreviewHost:'disabled.invalid',history:{replaceState(){}},
    sessionStorage:{length:0,setItem(){},removeItem(){}},
    storage:{getItem:()=>JSON.stringify(state.stored),removeItem(){state.stored=null;state.cleared++;}},
    fetch:async (_,options)=>{state.requests.push(options.cache);return {};},
    window:{addEventListener(){},supabase:{createClient(url,key,opts){
      return {rpc:async (name,args)=>{
        assert.equal(name,'delete_my_account');
        assert.equal(Object.keys(args).length,0);
        assert.equal(await opts.accessToken(),session.access_token);
        state.deleted++;
        state.duringRequest?.();
        return {data:null};
      }};
    }}}
  });
  const run=script=>vm.runInContext(script,ctx);
  run(source);
  run(`authClient={auth}; Object.assign(shellAuthStorage,storage);
    Object.assign(shellAuth,{loading:false,user,profile:{username:'Sample'},privateClient:{}});
    function render(){} function updateLibraryAccount(){}`);
  return {state,run};
}
(async()=>{
  const call="deleteShellAccount('sample-a','DELETE')";
  const reads=setup();
  for(const path of ['/rest/v1/profiles','/auth/v1/user']){
    await reads.run('readOnlyShellFetch(productionAuthOrigin+'+JSON.stringify(path)+')');
  }
  await reads.run("readOnlyShellFetch(productionAuthOrigin+'/rest/v1/rpc/disco_profile_activity',{method:'POST',body:'{}'})");
  assert.deepEqual(reads.state.requests,['no-store','no-store','no-store']);
  for (const change of [{access_token:'synthetic-b'},{user:{id:'sample-b',is_anonymous:false}}]){
    const {state,run}=setup();
    state.beforeReply=()=>{state.stored={...state.stored,...change};};
    assert.equal(await run(call),false);
    assert.equal(state.deleted,0);
    assert.equal(state.restarted,1);
    assert.equal(state.cleared,0);
  }
  const ordinary=setup();
  assert.equal(await ordinary.run("deleteShellAccount('sample-a','')"),false);
  assert.equal(ordinary.state.deleted,0);
  const first=ordinary.run(call);
  assert.equal(await ordinary.run(call),false);
  assert.equal(await first,true);
  assert.equal(ordinary.state.deleted,1);
  assert.equal(ordinary.state.cleared,1);
  assert.equal(ordinary.state.reloaded,1);
  const switched=setup();
  switched.state.duringRequest=()=>{switched.state.stored={user:{id:'sample-b'}};};
  assert.equal(await switched.run(call),true);
  assert.equal(switched.state.cleared,0);
  assert.equal(switched.state.stored.user.id,'sample-b');
  const logout=setup();
  await logout.run('signOutShellAccount()');
  assert.equal(logout.run('shellAuth.user===null && shellAuth.privateClient===null && shellAuth.profile===null && !shellAuth.busy'),true);
  assert.equal(logout.state.stored,null);
  console.log('PASS: no-store, identity and session changes, confirmation, duplicate submission, account preservation, local logout');
})().catch(err=>{console.error(err.name,err.stack?.match(/check-account-privacy.cjs:\d+/)?.[0]);process.exitCode=1;});
