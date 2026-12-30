// Read-only audit of public legacy domains, including the old Vercel alias.
import {mkdirSync,writeFileSync} from 'node:fs';
const expected={
 'guessthecareer.disco.games':'/careers',
 'flagquiz.disco.games':'/flags',
 'airports.disco.games':'/airports',
 'mumla.disco.games':'/play/mumla',
 'guess-the-career.vercel.app':'/careers'
};
// Project-name aliases are candidates, not proof of domain ownership.
const candidates={
 'flagquiz.vercel.app':'/flags',
 'airport.vercel.app':'/airports',
 'mumla.vercel.app':'/play/mumla',
 'guess-the-career-disco8.vercel.app':'/careers',
 'flagquiz-disco8.vercel.app':'/flags',
 'airport-disco8.vercel.app':'/airports',
 'mumla-disco8.vercel.app':'/play/mumla'
};
// These two retired projects also served legal pages outside the game.
const legalTargets=new Map();
for(const host of ['guessthecareer.disco.games','guess-the-career.vercel.app','mumla.disco.games']){
 for(const path of ['/terms','/privacy'])legalTargets.set('https://'+host+path+'.html',path);
}
const allowed=new Set([...Object.keys(expected),...Object.keys(candidates),'www.disco.games','disco.games']);
async function inspect(input){
 const hops=[];let url=input;
 try{
  for(let i=0;i<8;i++){
   const r=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(15000),headers:{'User-Agent':'DiscoGames-SEO-Verification/1.0'}});
   const location=r.headers.get('location');
   const destination=location?new URL(location,url):null;
   // Deployment protection is evidence of a gated response, not an indexable game.
   // Do not follow the SSO endpoint or record its transient authentication parameters.
   if([301,302,303,307,308].includes(r.status)&&destination?.hostname==='vercel.com'&&destination.pathname==='/sso-api'){
    hops.push({url,status:r.status,location:'https://vercel.com/sso-api'});
    return {input,hops,protected:true,pass:false};
   }
   hops.push({url,status:r.status,location});
   if([301,302,303,307,308].includes(r.status)&&location){
    url=new URL(location,url).href;
    if(!allowed.has(new URL(url).hostname))throw Error('Unexpected redirect host');
    continue;
   }
   const html=await r.text();
   const canonical=html.match(/<link\b[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)["']/i)?.[1]||null;
   const robots=[...html.matchAll(/<meta\b[^>]*name=["'](?:robots|googlebot)["'][^>]*content=["']([^"']+)["']/gi)].map(m=>m[1]);
   if(r.headers.has('x-robots-tag'))robots.push(r.headers.get('x-robots-tag'));
   const noindex=robots.some(v=>/\b(noindex|none)\b/i.test(v));
   const host=new URL(input).hostname;
   const target='https://www.disco.games'+(legalTargets.get(input)||expected[host]||candidates[host]);
   const title=html.match(/<title\b[^>]*>([^<]*)<\/title>/i)?.[1]?.trim().slice(0,160)||null;
   const projectMarker=html.includes('hnsldcynysirhrwahaif');
   const discoBrand=/disco\.games|Disco Games/i.test(html);
   return {input,hops,final:url,canonical,robots,noindex,title,projectMarker,discoBrand,target,pass:(!legalTargets.has(input)||hops.length===2)&&r.status===200&&url===target&&canonical===target&&!noindex&&hops.slice(0,-1).length>0&&hops.slice(0,-1).every(h=>[301,308].includes(h.status))};
  }
  throw Error('Too many redirects');
 }catch(e){return {input,hops,error:String(e.message||e),pass:false};}
}
const inputs=Object.keys(expected).flatMap(host=>['https://'+host+'/','https://'+host+'/index.html']);
inputs.push(...legalTargets.keys());
const results=await Promise.all(inputs.map(inspect));

// Separate unreleased prototype: do not count it as a migrated game.
async function inspectPrototype(){
 const url='https://ultimateseason.disco.games/';
 try{
  const response=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(15000),headers:{'User-Agent':'DiscoGames-SEO-Verification/1.0'}});
  const html=await response.text();
  const robots=[...html.matchAll(/<meta\b[^>]*name=["'](?:robots|googlebot)["'][^>]*content=["']([^"']+)["']/gi)].map(m=>m[1]);
  const header=response.headers.get('x-robots-tag');
  const noindex=[...robots,header||''].some(v=>/\b(noindex|none)\b/i.test(v));
  return {url,status:response.status,robots,header,noindex,pass:response.status===200&&robots.some(v=>/\bnoindex\b/i.test(v))&&/\bnoindex\b/i.test(header||'')};
 }catch(e){return {url,error:String(e.message||e),pass:false};}
}
const prototype=await inspectPrototype();
console.log('PROTOTYPE '+JSON.stringify(prototype));

const candidateResults=await Promise.all(Object.keys(candidates).map(host=>inspect('https://'+host+'/')));
for(const row of candidateResults)console.log('CANDIDATE '+JSON.stringify(row));
for(const row of results)console.log('LEGACY '+JSON.stringify(row));
mkdirSync('seo-test-results',{recursive:true});
writeFileSync('seo-test-results/legacy-domains.json',JSON.stringify({checkedAt:new Date().toISOString(),results,candidateResults,prototype},null,2));
console.log('LEGACY SUMMARY '+JSON.stringify({passed:results.filter(x=>x.pass).length,total:results.length}));

// Release gate checks confirmed migrations and both prototype noindex directives.
// Unverified candidate hosts remain diagnostic only.
if(process.argv.includes('--strict')&&(results.some(row=>!row.pass)||!prototype.pass))process.exitCode=1;
