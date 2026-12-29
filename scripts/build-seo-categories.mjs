import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { SITE, categoryPaths, landingPairs, validatePage } from './build-seo.mjs';
import { createShellRenderer } from './build-static-home.mjs';
import { applyMetadata } from './build-seo-metadata.mjs';
import { applySocial } from './build-seo-share.mjs';
import { applyStructuredData } from './build-seo-structured-data.mjs';

const root = new URL('../', import.meta.url);
const read = p => readFileSync(new URL(p, root), 'utf8');
const escape = s => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
export function categoryPlan() {
  const source = read('mobile-shell/catalog.js');
  const catalog = JSON.parse(runInNewContext(source + '\n;JSON.stringify({categories,games});', Object.create(null), {timeout:1000}));
  const config = JSON.parse(read('seo/categories.json'));
  const pairs = landingPairs(source);
  const expected = categoryPaths(source);
  if (JSON.stringify(Object.keys(config).map(id => '/games/' + id).sort()) !== JSON.stringify(expected)) throw Error('Category metadata coverage mismatch');
  return catalog.categories.map(category => {
    const data = config[category.id];
    const path = '/games/' + category.id;
    const items = catalog.games.filter(g => g.category === category.id).map(g => ({
      ...g, primary: pairs.find(p => p.id === g.id)?.primary || g.url
    }));
    if (!items.length || !data.title?.trim() || !data.description?.trim() || !data.intro?.trim()) throw Error('Incomplete category: ' + path);
    return {...data, id:category.id, name:category.name + ' games', path, primary:path, file:path.slice(1)+'.html',
      art:category.art, category:category.id, lang:'en', image:'share/category-' + category.id + '-v1.png',
      alt:category.name + ' games on Disco Games', items};
  });
}
export function libraryPlan() {
  const items = categoryPlan().flatMap(p=>p.items);
  return {id:'',name:'All games',path:'/games',primary:'/games',file:'games.html',
    title:'Browse All Free Quiz & Puzzle Games | Disco Games',
    description:'Browse the complete Disco Games library. Search free sports, geography, word, logic, history, science, movie and music games, or filter by category.',
    intro:'',image:'og-image-v2.png',alt:'Disco Games — free quiz and puzzle games',lang:'en',items};
}
function schema(page) {
  const url = SITE + page.path;
  const site = SITE + '/#website', org = SITE + '/#organization';
  return {'@context':'https://schema.org','@graph':[
    {'@type':'Organization','@id':org,name:'Disco Games',url:SITE+'/',logo:SITE+'/mobile-shell/logo-v2.webp'},
    {'@type':'WebSite','@id':site,name:'Disco Games',alternateName:'disco.games',url:SITE+'/',publisher:{'@id':org},inLanguage:['en','sv']},
    {'@type':'CollectionPage','@id':url+'#webpage',url,name:page.title,description:page.description,inLanguage:'en',
      isPartOf:{'@id':site},primaryImageOfPage:{'@type':'ImageObject',url:SITE+'/'+page.image},mainEntity:{'@id':url+'#games'}},
    {'@type':'ItemList','@id':url+'#games',name:page.name,numberOfItems:page.items.length,
      itemListElement:page.items.map((g,i)=>({'@type':'ListItem',position:i+1,name:g.name,url:SITE+g.primary}))}
  ]};
}
function render(page, renderer) {
  const {run} = renderer;
  if (page.path === '/games') {
    // Keep the compact Games layout and offer a complete, accessible static A–Z
    // index, even when scripting is disabled. Normal cards still launch games.
    const sorted = [...page.items].sort((a,b)=>a.name.localeCompare(b.name,'en'));
    const links = sorted.map(g=>'<li><a href="'+escape(g.url)+'">'+escape(g.name)+'</a>'+
      (g.primary!==g.url?' <a class="library-index-guide" href="'+escape(g.primary)+'" aria-label="'+escape(g.name+' game guide')+'">Guide</a>':'')+
      (g.id==='mumla'?' · <a href="/play/mumla-eng">English</a>':'')+'</li>').join('');
    const index = '<details class="library-guide-links library-full-index"><summary>All '+page.items.length+' games A–Z</summary><ul>'+links+'</ul></details>';
    return run('(() => { const entries=games.map(game=>({game,data:{status:game.newRelease===true?"New":"",score:null,total:null,tried:false,untried:false,ratio:null}})); const state={expandedCategories:new Set(),user:null}; const results=libraryOpenCategories.map(id=>librarySection(categories.find(c=>c.id===id),entries.filter(e=>e.game.category===id),state,true)).join("")+libraryMoreCategories(); return libraryMarkup(null,"",results,'+JSON.stringify(index)+',true); })()',page.path);
  }
  const guideItems = page.items.filter(g => g.primary !== g.url).map(g => '<li><a href="'+escape(g.primary)+'">'+escape(g.name)+'</a></li>');
  if (page.items.some(g => g.id === 'mumla')) guideItems.push('<li><a href="/play/mumla-eng">Mumla (English)</a></li>');
  const guides = guideItems.length ? '<nav class="library-guide-links" aria-label="Game guides and languages"><h2>Game guides and languages</h2><ul>'+guideItems.join('')+'</ul></nav>' : '';
  const args = JSON.stringify({id:page.id,intro:page.intro,guides});
  return run('(() => { const p = '+args+'; const cat = categories.find(c=>c.id===p.id); const entries = games.filter(g=>g.category===p.id).map(game=>({game,data:{status:game.newRelease===true?"New":"",score:null,total:null,tried:false,untried:false,ratio:null}})); const state={expandedCategories:new Set(),user:null}; return libraryMarkup(cat,p.intro,librarySection(cat,entries,state,false),p.guides); })()', page.path);
}
function htmlFor(page, source, renderer) {
  let html = source.replace(/(<main id="view" tabindex="-1">)[\s\S]*?(<\/main>)/, (_,a,b)=>a+'\n'+render(page,renderer)+'\n    '+b)
    .replace(/<noscript>[\s\S]*?<\/noscript>/, '<noscript><p>Browse the game links above. Enable JavaScript to search, filter and track your progress.</p></noscript>')
    .replace('<body>', page.path === '/games' ? '<body data-library-index-page>' : '<body data-library-category-page="'+escape(page.id)+'">')
    .replace(/<link rel="canonical" href="[^"]+">/, '<link rel="canonical" href="'+SITE+page.path+'">')
    .replace('<a class="brand" href="#home"', '<a class="brand" href="/"')
    .replace(/<a href="(?:#(home|games|rankings|profile)|\/games)" data-nav="(home|games|rankings|profile)"(?: aria-current="page")?>/g, (_,unused,id)=>'<a href="'+(id==='home'?'/':id==='games'?'/games':'/#'+id)+'" data-nav="'+id+'"'+(id==='games'?' aria-current="page"':'')+'>');
  html = applyMetadata(html,page);
  html = applySocial(html,page);
  return applyStructuredData(html,schema(page));
}
export function buildCategories() {
  const pages = [libraryPlan(),...categoryPlan()], renderer = createShellRenderer(), source = read('index.html');
  mkdirSync(new URL('games/',root),{recursive:true});
  for (const page of pages) {
    const html = htmlFor(page,source,renderer);
    validatePage(page.path,html,JSON.parse(read('vercel.json')).redirects);
    writeFileSync(new URL(page.file,root),html,'utf8');
  }
  console.log('Generated '+pages.length+' static library and category pages.');
}
export function checkCategories() {
  const pages = categoryPlan(), renderer = createShellRenderer(), source = read('index.html');
  const allGames = new Set(), images = new Set();
  for (const page of pages) {
    const html = read(page.file);
    validatePage(page.path,html,JSON.parse(read('vercel.json')).redirects);
    if (html !== htmlFor(page,source,renderer)) throw Error('Stale category page: '+page.path);
    const main = html.match(/<main id="view" tabindex="-1">([\s\S]*?)<\/main>/)?.[1] || '';
    const cards = [...main.matchAll(/data-library-game="([^"]+)" href="([^"]+)"/g)];
    if (cards.length !== page.items.length || new Set(cards.map(m=>m[1])).size !== cards.length) throw Error('Incorrect category cards: '+page.path);
    for (const g of page.items) {
      if (allGames.has(g.id) || !cards.some(m=>m[1]===g.id && m[2]===g.url) ||
        !main.includes('href="'+g.primary+'"')) throw Error('Incorrect canonical or play link: '+g.id);
      allGames.add(g.id);
    }
    const b = readFileSync(new URL(page.image,root));
    if (b.length<33 || b.subarray(0,8).toString('hex')!=='89504e470d0a1a0a' || b.readUInt32BE(16)!==1200 || b.readUInt32BE(20)!==630 || images.has(page.image)) throw Error('Invalid category image: '+page.path);
    images.add(page.image);
    if (!main.includes('href="'+page.path+'" data-library-category="'+page.id+'" aria-current="page"') ||
      !html.includes('data-library-category-page="'+page.id+'"')) throw Error('Incorrect category route: '+page.path);
    const data = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    if (JSON.stringify(data)!==JSON.stringify(schema(page))) throw Error('Category schema mismatch');
  }
  return pages.length;
}
export function checkLibrary() {
  const page=libraryPlan(), renderer=createShellRenderer(), html=read(page.file);
  validatePage(page.path,html,JSON.parse(read('vercel.json')).redirects);
  if (html!==htmlFor(page,read('index.html'),renderer)) throw Error('Stale full library page');
  const index=html.match(/<details class="library-guide-links library-full-index">([\s\S]*?)<\/details>/)?.[1]||'';
  const hrefs=new Set([...index.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)].map(m=>m[1]));
  for (const game of page.items) {
    if (!hrefs.has(game.url)||!hrefs.has(game.primary)) throw Error('Missing complete index link: '+game.id);
  }
  if (!hrefs.has('/play/mumla-eng') || !html.includes('data-library-index-page') ||
    !html.includes('id="library-search"') || !html.includes('href="/games" data-nav="games" aria-current="page"') ||
    !html.includes('href="/games" data-library-category="" aria-current="page"')) throw Error('Incomplete library route or controls');
  // Exercise the real catalogue search, not a second search implementation.
  const tests=JSON.parse(renderer.run('JSON.stringify({count:games.length,missing:games.filter(g=>!Number.isFinite(gameSearchRank(g,gameSearchTerms(g.name)))).map(g=>g.id),queries:Object.fromEntries(["NHL","movies","svenska","sudoku","license plates","zzzzzzzz"].map(q=>[q,games.filter(g=>Number.isFinite(gameSearchRank(g,gameSearchTerms(q)))).map(g=>g.id)]))})','library search tests'));
  if (tests.count!==page.items.length||tests.missing.length||
      !tests.queries.NHL.includes('hockey-play-offs')||!tests.queries.movies.includes('movie')||
      !tests.queries.svenska.includes('mumla')||!tests.queries.svenska.includes('va')||
      !tests.queries.sudoku.includes('sudoku-daily')||!tests.queries['license plates'].includes('car-plates')||
      tests.queries.zzzzzzzz.length) throw Error('Library search regression: '+JSON.stringify(tests));
  return {games:tests.count,links:hrefs.size,queries:tests.queries};
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) buildCategories();
