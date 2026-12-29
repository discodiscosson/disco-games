import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {SITE,informationPaths,validatePage} from './build-seo.mjs';
import {createShellRenderer} from './build-static-home.mjs';
import {applySocial} from './build-seo-share.mjs';
import {applyStructuredData} from './build-seo-structured-data.mjs';

const root=new URL('../',import.meta.url);
const read=p=>readFileSync(new URL(p,root),'utf8');
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const metadata={
  '/about':{title:'About Disco Games – Free Browser Games',description:'Learn about Disco Games, an independent collection of free browser quizzes and logic puzzles, with daily and weekly challenges and no advertising.'},
  '/contact':{title:'Contact Disco Games – Feedback & Support',description:'Contact Disco Games for game ideas, bug reports, quiz corrections, account support and licensing questions. Find our email and reporting tips.'},
  '/faq':{title:'Disco Games FAQ – Playing & Accounts',description:'Find answers about free games, guest play, Google sign-in, saved progress, supported devices, daily puzzles and account management.'}
};
export function informationPlan(){
  if(JSON.stringify(Object.keys(metadata).sort())!==JSON.stringify([...informationPaths].sort()))throw Error('Information metadata coverage');
  return informationPaths.map(path=>({...metadata[path],path,primary:path,file:path.slice(1)+'.html',lang:'en',image:'og-image-v2.png',alt:'Disco Games — free games and endless challenges'}));
}
function graph(page){
  const url=SITE+page.path, org=SITE+'/#organization',site=SITE+'/#website';
  return {'@context':'https://schema.org','@graph':[
    {'@type':'Organization','@id':org,name:'Disco Games',url:SITE+'/',logo:{'@type':'ImageObject',url:SITE+'/mobile-shell/logo-v2.webp'},email:'info@disco.games'},
    {'@type':'WebSite','@id':site,name:'Disco Games',alternateName:'disco.games',url:SITE+'/',publisher:{'@id':org},inLanguage:['en','sv']},
    {'@type':page.path==='/about'?'AboutPage':page.path==='/contact'?'ContactPage':'WebPage','@id':url+'#webpage',url,name:page.title,description:page.description,inLanguage:'en',isPartOf:{'@id':site},about:{'@id':org}}
  ]};
}
function htmlFor(page,renderer){
  const data=JSON.parse(renderer.run('JSON.stringify(informationContent('+JSON.stringify(page.path.slice(1))+'))',page.path));
  const links=[['/','Home'],['/games','Games'],['/about','About'],['/contact','Contact'],['/faq','FAQ'],['/privacy','Privacy'],['/terms','Terms'],['/credits','Credits']];
  const body=data.sections.map(([title,content],i)=>'<section aria-labelledby="section-'+i+'"><h2 id="section-'+i+'">'+esc(title)+'</h2>'+content+'</section>').join('\n');
  const html='<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="utf-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1">\n  <meta name="robots" content="index,follow">\n  <meta name="description" content="'+esc(page.description)+'">\n  <title>'+esc(page.title)+'</title>\n  <link rel="canonical" href="'+SITE+page.path+'">\n  <meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'self\'; style-src \'self\'; img-src \'self\'; base-uri \'none\'; form-action \'none\'">\n  <script src="/theme.js?v=1"></script>\n  <link rel="stylesheet" href="/theme.css?v=1">\n  <link rel="stylesheet" href="/mobile-shell/shell.css?v=logov2">\n  <link rel="stylesheet" href="/legal.css?v=theme1">\n  <link rel="icon" href="/favicon.ico?v=disco1" sizes="16x16 32x32 48x48">\n  <link rel="icon" href="/favicon.svg?v=disco1" type="image/svg+xml" sizes="any">\n  <link rel="apple-touch-icon" href="/apple-touch-icon.png?v=disco1" sizes="180x180">\n</head>\n<body class="legal-page">\n  <a class="skip" href="#main">Skip to content</a>\n  <header class="legal-masthead"><a class="brand" href="/"><img class="brand-logo" src="/mobile-shell/logo-v2.webp" width="432" height="104" alt="Disco Games"></a></header>\n  <a class="back legal-back" href="/"><svg class="icon" aria-hidden="true"><use href="/mobile-shell/stickers.svg#arrow"></use></svg> Home</a>\n  <main class="legal-document" id="main">\n    <header class="legal-heading"><h1>'+esc(data.title)+'</h1><p>'+esc(data.intro)+'</p></header>\n'+body+'\n  </main>\n  <footer class="legal-footer"><nav aria-label="Site information">'+links.map(([href,label])=>'<a href="'+href+'"'+(href===page.path?' aria-current="page"':'')+'>'+label+'</a>').join('')+'</nav><a href="mailto:info@disco.games">info@disco.games</a></footer>\n</body>\n</html>\n';
  return applyStructuredData(applySocial(html,page),graph(page));
}
export function buildInformation(){
  const renderer=createShellRenderer();
  for(const page of informationPlan()){
    const html=htmlFor(page,renderer);
    validatePage(page.path,html,JSON.parse(read('vercel.json')).redirects);
    writeFileSync(new URL(page.file,root),html,'utf8');
  }
  console.log('Generated 3 static information pages.');
}
export function checkInformation(){
  const renderer=createShellRenderer();
  for(const page of informationPlan()){
    const html=read(page.file);
    validatePage(page.path,html,JSON.parse(read('vercel.json')).redirects);
    if(html!==htmlFor(page,renderer))throw Error('Stale information page '+page.path);
    if((html.match(/<h1>/g)||[]).length!==1||!html.includes('href="mailto:info@disco.games"')||!html.includes('href="/games"')||/supabase|<form\b/i.test(html))throw Error('Incorrect information page '+page.path);
    const data=JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    if(JSON.stringify(data)!==JSON.stringify(graph(page)))throw Error('Incorrect information schema');
  }
  return informationPlan().length;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)buildInformation();
