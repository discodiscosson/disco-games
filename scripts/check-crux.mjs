import {mkdirSync,writeFileSync} from 'node:fs';
const dir=new URL('../seo-test-results/',import.meta.url);
mkdirSync(dir,{recursive:true});
const rows=[];
for(const strategy of ['mobile','desktop']){
  try{
    const url=new URL('https://www.googleapis.com/pagespeedonline/v5/runPagespeed');
    url.searchParams.set('url','https://www.disco.games/');
    url.searchParams.set('strategy',strategy);
    url.searchParams.set('category','performance');
    // No API key or private credentials required for this attempt; public quota may reject it.
    const response=await fetch(url,{signal:AbortSignal.timeout(90000)});
    const data=await response.json();
    if(!response.ok)throw Error('HTTP '+response.status+': '+(data.error?.message||response.statusText));
    const fields={};
    for(const key of ['loadingExperience','originLoadingExperience']){
      const record=data[key];
      fields[key]={id:record?.id||null,category:record?.overall_category||null,metrics:record?.metrics||null};
    }
    const row={strategy,fields};rows.push(row);console.log('CRUX RESULT '+JSON.stringify(row));
  }catch(e){const row={strategy,error:String(e.message||e)};rows.push(row);console.log('CRUX RESULT '+JSON.stringify(row));}
}
writeFileSync(new URL('crux.json',dir),JSON.stringify(rows,null,2)+'\n');
