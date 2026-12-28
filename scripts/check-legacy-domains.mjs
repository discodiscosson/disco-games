// Read-only audit of public legacy domains, including the old Vercel alias.
import {mkdirSync,writeFileSync} from 'node:fs';
const expected={
 'guessthecareer.disco.games':'/careers',
 'flagquiz.disco.games':'/flags',
 'airports.disco.games':'/airports',
 'mumla.disco.games':'/play/mumla',
 'guess-the-career.vercel.app':'/careers',
 'flagquiz.vercel.app':'/flags',
 'airport.vercel.app':'/airports',
 'mumla.vercel.app':'/play/mumla'
};
const allowed=new Set([...Object.keys(expected),'www.disco.games','disco.games']);
async function inspect(input){
 const hops=[];let url=input;
 try{
  for(let i=0;i<8;i++){
   const r=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(15000),headers:{'User-Agent':'DiscoGames-SEO-Verification/1.0'}});
   const location=r.headers.get('location');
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
   const target='https://www.disco.games'+expected[new URL(input).hostname];
   return {input,hops,final:url,canonical,robots,noindex,target,pass:r.status===200&&url===target&&canonical===target&&!noindex&&hops.slice(0,-1).length>0&&hops.slice(0,-1).every(h=>[301,308].includes(h.status))};
  }
  throw Error('Too many redirects');
 }catch(e){return {input,hops,error:String(e.message||e),pass:false};}
}
const inputs=Object.keys(expected).flatMap(host=>['https://'+host+'/','https://'+host+'/index.html']);
const results=await Promise.all(inputs.map(inspect));
for(const row of results)console.log('LEGACY '+JSON.stringify(row));
mkdirSync('seo-test-results',{recursive:true});
writeFileSync('seo-test-results/legacy-domains.json',JSON.stringify({checkedAt:new Date().toISOString(),results},null,2));
console.log('LEGACY SUMMARY '+JSON.stringify({passed:results.filter(x=>x.pass).length,total:results.length}));
