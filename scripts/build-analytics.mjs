// Append analytics only to released public documents after SEO generation/checks.
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {generate, SITE} from './build-seo.mjs';
import {sharePlan} from './build-seo-share.mjs';
const root=new URL('../',import.meta.url);
const read=p=>readFileSync(new URL(p,root),'utf8');
const write=(p,s)=>writeFileSync(new URL(p,root),s,'utf8');
const paths=sharePlan().map(({path,file})=>({path,file}));
for(const path of generate().structurePaths)paths.push({path,file:path.slice(1)+'.html'});
for(const path of ['/privacy','/terms','/credits','/car-plates-credits','/play/elements/credits','/play/f1-tracks/credits','/play/mlb-ballparks/credits','/play/us-elections/credits','/play/us-states/credits']){
 const file=path.slice(1)+'.html';
 if(existsSync(new URL(file,root)))paths.push({path,file});
}
if(new Set(paths.map(p=>p.path)).size!==paths.length)throw Error('Duplicate analytics path');
const publicPaths=paths.map(p=>p.path).sort();
write('play/shared/analytics-paths.js','// Generated public URL allowlist. No account or user-specific paths.\nwindow.discoAnalyticsPaths = '+JSON.stringify(publicPaths)+';\n');
const css='  <link rel="stylesheet" href="/play/shared/analytics.css?v=1" data-disco-analytics>\n';
const scripts='  <script src="/play/shared/analytics-paths.js?v=1" defer data-disco-analytics></script>\n  <script src="/play/shared/analytics.js?v=1" defer data-disco-analytics></script>\n';
function apply(html,file){
 let count=0;
 const result=html.replace(/(<head\b[^>]*>)([\s\S]*?)(<\/head>)/gi,(_,start,original,end)=>{
  count++;
  // Rebuild idempotently; keep CSP narrow and same-origin only.
  let head=original.replace(/^[ \t]*<link\b[^>]*data-disco-analytics[^>]*>[ \t]*\r?\n?/gim,'').replace(/^[ \t]*<script\b[^>]*data-disco-analytics[^>]*><\/script>[ \t]*\r?\n?/gim,'');
  head=head.replace(/<meta\b[^>]*http-equiv="Content-Security-Policy"[^>]*>/gi,tag=>tag.replace(/content="([^"]*)"/i,(_,policy)=>{
    const parts=policy.split(';').map(s=>s.trim()).filter(Boolean);
    const i=parts.findIndex(p=>/^connect-src(?:\s|$)/i.test(p));
    if(i<0){
     const fallback=parts.find(p=>/^default-src(?:\s|$)/i.test(p))?.split(/\s+/).slice(1)||[];
     if(fallback.length)parts.push("connect-src 'self' "+fallback.filter(s=>s!=="'none'"&&s!=="'self'").join(' '));
    }else if(!parts[i].split(/\s+/).includes("'self'")){
     parts[i]=parts[i].replace(/\s+'none'(?=\s|$)/g,'')+" 'self'";
    }
    return 'content="'+parts.map(p=>p.trim()).join('; ')+'"';
  }));
  return start+head.trimEnd()+'\n'+css+scripts+end;
 });
 if(count!==1)throw Error('Missing HTML head: '+file);
 return result;
}
for(const {path,file} of paths){
 const original=read(file), html=apply(original,file);
 if(apply(html,file)!==html)throw Error('Non-idempotent analytics injection: '+file);
 if((html.match(/data-disco-analytics/g)||[]).length!==3)throw Error('Duplicate or missing analytics assets: '+file);
 if(html!==original)write(file,html);
}
console.log('Analytics assets added to '+paths.length+' public documents, including '+generate().paths.length+' canonical SEO URLs.');
