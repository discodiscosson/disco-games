/* No network, no credentials. Exercise the actual candidate callback functions. */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.resolve(__dirname,'../../mobile-shell/auth.js'),'utf8');
const origin = 'https://www.disco.games';
function storage() {
  const values = new Map();
  return {getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,String(v)),
    removeItem:k=>values.delete(k),key:i=>[...values.keys()][i]??null,
    get length(){return values.size;}};
}
function fixture({attempt, guest, user, initialPath='/?code=fixture&sb_flow_id=fixture-flow'}) {
  let url = new URL(initialPath,origin);
  let current = guest ? JSON.stringify({user:guest,access_token:'fixture-guest'}) : null;
  const calls = [];
  const session = {user,access_token:'fixture-access',refresh_token:'fixture-refresh'};
  const ctx=vm.createContext({
    URL,URLSearchParams,Date,JSON,console,publicRankingsPreviewHost:'disabled.invalid',
    games:[{url:'/play/tango'}],sessionStorage:storage(),localStorage:storage(),
    window:{addEventListener(){}},
    location:{get origin(){return url.origin;},get protocol(){return url.protocol;},
      get hostname(){return url.hostname;},get pathname(){return url.pathname;},
      get search(){return url.search;},get href(){return url.href;},
      get hash(){return url.hash;},
      replace(target){calls.push(['replace',new URL(target,url).href]);url=new URL(target,url);},
      reload(){calls.push(['reload',url.href]);}},
    history:{replaceState(_state,_title,target){url=new URL(target,url);calls.push(['history',url.href]);}},
    stubStorage:{getItem:()=>current,setItem:(_key,val)=>{current=val;}},
    stubClient:{auth:{
      stopAutoRefresh:async()=>{},startAutoRefresh:async()=>{},
      exchangeCodeForSession:async(code,options)=>{
        assert.equal(code,'fixture');assert.equal(options.flowId,'fixture-flow');
        return {data:{session,user}};
      },getUser:async()=>({data:{user}}),refreshSession:async()=>({data:{session}})
    }},
    stubAttempt:{flowId:'fixture-flow',started:Date.now(),...attempt},
  });
  vm.runInContext(source+String.raw`

    Object.assign(shellAuthStorage,stubStorage);
    authClient=stubClient;
    createGuestSwitchClient=()=>stubClient;
    updateShellAuth=()=>{};
    sessionStorage.setItem(authAttemptKey,JSON.stringify(stubAttempt));
  `,ctx);
  return {ctx,calls,run:()=>vm.runInContext('completeGoogleReturn()',ctx)};
}
const guest={id:'guest-A',is_anonymous:true};
const linked={id:'guest-A',is_anonymous:false,identities:[{provider:'google'}],created_at:'2025-01-01T00:00:00Z'};
const registered={...linked,id:'registered-A'};
async function check(opts,expected) {
  const f=fixture(opts);
  assert.equal(await f.run(),true);
  assert.deepEqual(f.calls[0],['history',origin+'/#profile']);
  assert.deepEqual(f.calls.slice(1),expected);
  assert.equal(vm.runInContext('sessionStorage.getItem(authAttemptKey)',f.ctx),null);
}
(async()=>{
  await check({guest,user:linked,attempt:{linkGuestId:guest.id,returnToGame:'/#profile'}},
    [['history',origin+'/#profile'],['reload',origin+'/#profile']]);
  await check({guest,user:linked,attempt:{linkGuestId:guest.id,returnToGame:'/#rankings'}},
    [['history',origin+'/#rankings'],['reload',origin+'/#rankings']]);
  await check({guest,user:registered,attempt:{existingGuestId:guest.id,conflictAt:Date.now(),returnToGame:'/#profile'}},
    [['history',origin+'/#profile'],['reload',origin+'/#profile']]);
  await check({user:registered,attempt:{returnToHome:true}},
    [['history',origin+'/'],['reload',origin+'/']]);
  await check({guest,user:linked,attempt:{linkGuestId:guest.id,returnToGame:'/play/tango'}},
    [['replace',origin+'/play/tango']]);
  const f=fixture({user:registered,attempt:{}});
  assert.throws(()=>vm.runInContext("navigateAfterGoogleReturn('https://outside.invalid/')",f.ctx),/Unexpected Google return destination/);
  assert.equal(f.calls.length,0);
  console.log('PASS: Google callback navigation reloads same-document destinations; game return and origin guard preserved.');
})().catch(err=>{console.error(err);process.exitCode=1;});
