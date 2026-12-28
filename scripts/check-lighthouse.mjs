// Read-only production Lighthouse navigation. No login, answer submission or personal data.
import {spawnSync} from 'node:child_process';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const site='https://www.disco.games';
const device=process.argv[2];
if(!['mobile','desktop'].includes(device))throw Error('Use mobile or desktop');
const paths=['/','/games','/games/geography','/airports','/play/cities','/play/sudoku'];
const dir=resolve(root,'seo-test-results/lighthouse-'+device);
mkdirSync(dir,{recursive:true});
const results=[];
for(const path of paths){
  const name=path==='/'?'home':path.slice(1).replaceAll('/','-');
  const file=resolve(dir,name);
  const args=[site+path,'--quiet','--chrome-flags=--headless --no-sandbox --disable-dev-shm-usage','--output=json','--output=html','--output-path='+file,'--only-categories=performance,accessibility,best-practices,seo','--max-wait-for-load=45000','--disable-full-page-screenshot','--no-enable-error-reporting'];
  if(device==='desktop')args.push('--preset=desktop');
  const child=spawnSync(resolve(root,'scripts/seo-lighthouse/node_modules/.bin/lighthouse'),args,{cwd:root,stdio:'inherit',timeout:120000});
  try{
    if(child.status!==0)throw Error(child.error?.message||'Lighthouse exited '+child.status);
    const lhr=JSON.parse(readFileSync(file+'.report.json','utf8'));
    if(lhr.runtimeError)throw Error(lhr.runtimeError.message);
    const scores=Object.fromEntries(Object.entries(lhr.categories).map(([k,v])=>[k,v.score==null?null:Math.round(v.score*100)]));
    const metrics=Object.fromEntries(['largest-contentful-paint','cumulative-layout-shift','total-blocking-time','first-contentful-paint','speed-index'].map(k=>[k,lhr.audits[k]?.numericValue??null]));
    const issues=Object.values(lhr.audits).filter(a=>a.score!==null&&a.score<0.9&&a.scoreDisplayMode!=='informative').filter(a=>!['metrics','screenshot-thumbnails','final-screenshot'].includes(a.id)).map(a=>({id:a.id,title:a.title,score:a.score,display:a.displayValue||'',details:(a.details?.items||[]).slice(0,5).map(x=>({url:x.url,selector:x.node?.selector,wastedMs:x.wastedMs,wastedBytes:x.wastedBytes,totalBytes:x.totalBytes}))}));
    const row={device,path,version:lhr.lighthouseVersion,fetchTime:lhr.fetchTime,finalUrl:lhr.finalDisplayedUrl,scores,metrics,issues};
    results.push(row);console.log('LH RESULT '+JSON.stringify(row));
  }catch(e){const row={device,path,error:String(e.message||e)};results.push(row);console.log('LH RESULT '+JSON.stringify(row));}
}
writeFileSync(resolve(dir,'summary.json'),JSON.stringify(results,null,2)+'\n');
if(results.some(r=>r.error))process.exitCode=1;
