// Exercise production-origin analytics in a fully intercepted, synthetic browser.
// No traffic goes to Vercel, Supabase or another external service.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium,webkit} from 'playwright';
const origin='https://www.disco.games';
const key='disco-analytics-choice-v1';
const engine=process.argv[2]||'chromium';
const browser=await ({chromium,webkit}[engine]).launch({headless:true});
const load=p=>readFile(new URL('../../'+p,import.meta.url),'utf8');
const assets=Object.fromEntries(await Promise.all(['analytics.js','analytics-paths.js','analytics.css'].map(async name=>['/play/shared/'+name,await load('play/shared/'+name)])));
const mockSdk='window.mockAnalyticsEvents=[];window.mockBeforeSend=null;const queued=window.vaq||[];window.va=function(type,data){if(type==="beforeSend")window.mockBeforeSend=data;if(type==="pageview"){const result=window.mockBeforeSend?.({type:"pageview",url:new URL(data.path,location.origin).href});if(result)window.mockAnalyticsEvents.push(result);}};for(const entry of queued)window.va(...entry);';
const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\';script-src \'self\';style-src \'self\';connect-src \'self\'"><link rel="stylesheet" href="/play/shared/analytics.css"><script defer src="/play/shared/analytics-paths.js"></script><script defer src="/play/shared/analytics.js"></script></head><body><main><h1>Test fixture</h1><div data-analytics-controls hidden><p data-analytics-status></p><button data-analytics-preferences>Change preference</button><button data-analytics-reject>Turn off</button></div></main></body></html>';
const report={engine,checks:[]};
async function setup({gpc=false}={}){
 const context=await browser.newContext({viewport:{width:390,height:844}});
 if(gpc)await context.addInitScript(()=>Object.defineProperty(navigator,'globalPrivacyControl',{value:true,configurable:true}));
 let loads=0;const errors=[];
 await context.route('**/*',async route=>{
  const u=new URL(route.request().url());
  if(u.origin!==origin)return route.abort();
  if(Object.hasOwn(assets,u.pathname))return route.fulfill({status:200,contentType:u.pathname.endsWith('.css')?'text/css':'application/javascript',body:assets[u.pathname]});
  if(u.pathname==='/_vercel/insights/script.js'){loads++;return route.fulfill({status:200,contentType:'application/javascript',body:mockSdk});}
  if(route.request().resourceType()==='document')return route.fulfill({status:200,contentType:'text/html',body:html});
  return route.abort();
 });
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 return {context,page,errors,loads:()=>loads};
}
const go=(page,path)=>page.goto(origin+path,{waitUntil:'load'});
const count=page=>page.evaluate(()=>window.mockAnalyticsEvents?.length||0);
try{
 const a=await setup();
 await go(a.page,'/');
 await a.page.locator('.disco-analytics-choice').waitFor();
 assert.equal(a.loads(),0);
 await a.page.locator('[data-analytics-choice="no"]').click();
 await go(a.page,'/play/cities');
 assert.equal(a.loads(),0);assert.equal(await a.page.locator('.disco-analytics-choice').count(),0);
 report.checks.push('No collection before consent; rejection persists across pages');
 await go(a.page,'/privacy#analytics');
 await a.page.locator('[data-analytics-preferences]').click();
 await a.page.locator('[data-analytics-choice="yes"]').click();
 await a.page.waitForFunction(()=>window.mockAnalyticsEvents?.length===1);
 assert.equal(a.loads(),1);
 assert.equal(await a.page.evaluate(()=>window.mockAnalyticsEvents[0].url),origin+'/privacy');
 await go(a.page,'/play/cities');
 await a.page.waitForFunction(()=>window.mockAnalyticsEvents?.length===1);
 assert.equal(await a.page.evaluate(()=>window.mockAnalyticsEvents[0].url),origin+'/play/cities');
 assert.equal(await a.page.locator('.disco-analytics-choice').count(),0);
 report.checks.push('Consent persists and one clean page view is recorded per public document');
 // Simulate an SDK event carrying a query or a personal hash.
 assert.equal(await a.page.evaluate(()=>window.mockBeforeSend({type:'pageview',url:location.origin+'/play/cities?token=synthetic-secret'})),null);
 assert.equal(await a.page.evaluate(()=>window.mockBeforeSend({type:'event',url:location.href})),null);
 await go(a.page,'/?code=synthetic-oauth');
 assert.equal(await count(a.page),0);
 await go(a.page,'/#profile');
 assert.equal(await count(a.page),0);
 await go(a.page,'/');
 await a.page.waitForFunction(()=>window.mockAnalyticsEvents?.length===1);
 await a.page.evaluate(()=>{location.hash='player/0123456789abcdef0123456789abcdef';});
 await a.page.waitForURL('**/#player/**');
 assert.equal(await a.page.evaluate(()=>window.mockBeforeSend({type:'pageview',url:location.origin+'/'})),null);
 assert.equal(await count(a.page),1);
 report.checks.push('Query strings, OAuth, account routes, player IDs and custom events excluded');
 await go(a.page,'/privacy#analytics');
 await a.page.waitForFunction(()=>window.mockAnalyticsEvents?.length===1);
 await a.page.locator('[data-analytics-reject]').click();
 assert.equal(await a.page.evaluate(()=>window.mockBeforeSend({type:'pageview',url:location.origin+'/privacy'})),null);
 await go(a.page,'/play/cities');
 assert.equal(await count(a.page),0);
 assert.deepEqual(a.errors,[]);
 report.checks.push('Consent withdrawal stops events and persists');
 await a.context.close();
 const b=await setup({gpc:true});
 await b.context.addInitScript(k=>localStorage.setItem(k,JSON.stringify({value:'yes',expires:Date.now()+86400000})),key);
 await go(b.page,'/');assert.equal(b.loads(),0);assert.equal(await b.page.locator('.disco-analytics-choice').count(),0);
 assert.deepEqual(b.errors,[]);await b.context.close();
 report.checks.push('Global Privacy Control overrides saved consent');
 console.log('ANALYTICS TEST '+JSON.stringify(report));
}finally{await browser.close();}
