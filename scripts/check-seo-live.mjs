// Read-only production SEO audit; no credentials, no browser sessions, no POST.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {SITE,landingPairs,gamePaths,categoryPaths,informationPaths,validatePage} from './build-seo.mjs';
const root=new URL('../',import.meta.url);
const read=p=>readFileSync(new URL(p,root),'utf8');
const source=read('mobile-shell/catalog.js');
const config=JSON.parse(read('vercel.json'));
const expected=[...gamePaths(source),'/games',...categoryPaths(source),...informationPaths].sort();
const report={site:SITE,checkedAt:new Date().toISOString(),results:[]};
const redirectCodes=new Set([301,302,303,307,308]);
const permanentCodes=new Set([301,308]);
async function get(url){
  const res=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(20000),headers:{'User-Agent':'DiscoGames-SEO-Verification/1.0','Accept':'text/html,application/xml,text/plain,*/*'}});
  const body=await res.text();
  return {status:res.status,location:res.headers.get('location'),robots:res.headers.get('x-robots-tag')||'',type:res.headers.get('content-type')||'',body};
}
async function chain(url){
  const hops=[],seen=new Set();
  for(let i=0;i<8;i++){
    if(seen.has(url))throw Error('Redirect loop: '+url);
    seen.add(url);
    const response=await get(url);
    hops.push({url,status:response.status,location:response.location});
    if(!redirectCodes.has(response.status))return {...response,url,hops};
    if(!response.location)throw Error('Redirect without Location');
    url=new URL(response.location,url).href;
    if(!['www.disco.games','disco.games'].includes(new URL(url).hostname))throw Error('Unexpected redirect host: '+url);
  }
  throw Error('Too many redirects');
}
const ok=(condition,message)=>{if(!condition)throw Error(message);};
function head(html){return html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1]||'';}
function tags(html,tag){return [...head(html).matchAll(new RegExp('<'+tag+'\\b[^>]*>','gi'))].map(m=>Object.fromEntries([...m[0].matchAll(/([a-z][\w:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>]+))/gi)].map(a=>[a[1].toLowerCase(),a[2]??a[3]??a[4]])));}
function noindex(response){return /\b(noindex|none)\b/i.test(response.robots)||tags(response.body,'meta').some(t=>/^(robots|googlebot)$/i.test(t.name||'')&&/\b(noindex|none)\b/i.test(t.content||''));}
async function test(group,name,fn){
  try{const details=await fn();report.results.push({group,name,pass:true,...details});}
  catch(e){report.results.push({group,name,pass:false,error:String(e.message||e)});}
}
async function batch(items,fn,limit=5){
  for(let i=0;i<items.length;i+=limit)await Promise.all(items.slice(i,i+limit).map(fn));
}
await test('sitemap','/sitemap.xml',async()=>{
  const r=await get(SITE+'/sitemap.xml');
  ok(r.status===200,'HTTP '+r.status);
  const actual=[...r.body.matchAll(/<loc>\s*([^<]+)\s*<\/loc>/g)].map(m=>m[1].trim());
  const want=expected.map(p=>SITE+p);
  ok(actual.length===new Set(actual).size,'Duplicate sitemap URLs');
  const missing=want.filter(x=>!actual.includes(x)),extra=actual.filter(x=>!want.includes(x));
  ok(!missing.length&&!extra.length,'Missing '+JSON.stringify(missing)+'; extra '+JSON.stringify(extra));
  return {status:r.status,count:actual.length};
});
await test('robots','/robots.txt',async()=>{
  const r=await get(SITE+'/robots.txt');
  ok(r.status===200,'HTTP '+r.status);
  ok(/^Sitemap:\s*https:\/\/www\.disco\.games\/sitemap\.xml\s*$/mi.test(r.body),'Missing sitemap declaration');
  ok(!/^Disallow:\s*\/\s*$/mi.test(r.body),'Disallow entire site');
  return {status:r.status};
});
await batch(expected,path=>test('canonical',path,async()=>{
  const r=await get(SITE+path);
  ok(r.status===200,'HTTP '+r.status+' location '+r.location);
  ok(r.type.includes('text/html'),'Not HTML: '+r.type);
  ok(!noindex(r),'Noindex directive (HTML or HTTP)');
  validatePage(path,r.body);
  return {status:r.status,canonical:SITE+path};
}));
await batch(landingPairs(source),pair=>test('noindex',pair.play,async()=>{
  const r=await get(SITE+pair.play);
  ok(r.status===200,'HTTP '+r.status);
  ok(noindex(r),'Expected noindex');
  ok(!tags(r.body,'link').some(t=>t.rel==='canonical'),'Unexpected canonical on noindex page');
  return {status:r.status,noindex:true};
}));
await batch(config.redirects,rule=>test('redirect',rule.source+(rule.has?.[0]?'?'+rule.has[0].key+'='+rule.has[0].value:''),async()=>{
  const input=new URL(rule.source,SITE);
  for(const cond of rule.has||[]){ok(cond.type==='query','Unsupported redirect condition');input.searchParams.set(cond.key,cond.value);}
  const dest=new URL(rule.destination,SITE);
  const r=await chain(input.href);
  ok(r.hops.length>=2,'No redirect: '+JSON.stringify(r.hops));
  ok((rule.permanent?permanentCodes:redirectCodes).has(r.hops[0].status),'Wrong redirect status '+r.hops[0].status);
  const final=new URL(r.url);
  ok(final.origin===dest.origin&&final.pathname===dest.pathname,'Wrong destination: '+r.url);
  for(const [k,v] of dest.searchParams)ok(final.searchParams.get(k)===v,'Lost destination parameter '+k);
  ok(r.status===200,'Final HTTP '+r.status);
  return {hops:r.hops,final:r.url,status:r.status};
}));
for(const url of ['http://disco.games/','https://disco.games/','http://www.disco.games/','https://disco.games/games']){
  await test('domain',url,async()=>{
    const r=await chain(url);
    ok(r.status===200,'Final HTTP '+r.status);
    ok(r.url===SITE+new URL(url).pathname,'Wrong final URL: '+r.url);
    ok(r.hops.length>=2&&r.hops.slice(0,-1).every(h=>permanentCodes.has(h.status)),'Non-permanent redirect chain '+JSON.stringify(r.hops));
    return {hops:r.hops,final:r.url,status:r.status};
  });
}
for(const path of ['/this-page-does-not-exist-seo-check','/play/this-game-does-not-exist-seo-check']){
  await test('404',path,async()=>{
    const r=await get(SITE+path);
    ok(r.status===404,'Expected 404; HTTP '+r.status+' '+(r.location||''));
    return {status:r.status,noindex:noindex(r)};
  });
}
for(const [path,lang] of [['/play/mumla','sv'],['/play/mumla-eng','en']]){
  await test('hreflang',path,async()=>{
    const r=await get(SITE+path);
    ok(r.status===200,'HTTP '+r.status);
    ok(new RegExp('<html\\b[^>]*\\blang="'+lang+'"','i').test(r.body),'Wrong HTML language');
    const links=tags(r.body,'link').filter(t=>t.rel==='alternate'&&t.hreflang);
    for(const [code,target] of [['sv','/play/mumla'],['en','/play/mumla-eng']])ok(links.filter(l=>l.hreflang===code&&l.href===SITE+target).length===1,'Missing or duplicate '+code+' alternate');
    return {status:r.status,lang};
  });
}
report.summary=Object.fromEntries([...new Set(report.results.map(r=>r.group))].map(group=>{const rows=report.results.filter(r=>r.group===group);return [group,{passed:rows.filter(r=>r.pass).length,total:rows.length}];}));
mkdirSync(new URL('seo-test-results/',root),{recursive:true});
writeFileSync(new URL('seo-test-results/live-http.json',root),JSON.stringify(report,null,2)+'\n');
console.log('LIVE AUDIT SUMMARY '+JSON.stringify(report.summary));
for(const result of report.results)console.log('LIVE '+JSON.stringify(result));
if(report.results.some(r=>!r.pass))process.exitCode=1;
