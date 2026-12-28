import { readFileSync } from 'node:fs';
import { SITE, generate } from './build-seo.mjs';
import { sharePlan } from './build-seo-share.mjs';
import { categoryPlan, libraryPlan } from './build-seo-categories.mjs';
import { informationPlan } from './build-seo-information.mjs';
import { createShellRenderer } from './build-static-home.mjs';

const root = new URL('../', import.meta.url);
const read = p => readFileSync(new URL(p,root),'utf8');

export function anchorPaths(html, page = '/', options = {}) {
  // Extract ordinary HTML anchor links. Ignore comments, scripts, styles,
  // templates and noscript alternatives; optional exclusion of closed dialogs.
  let markup = html.replace(/<!--[\s\S]*?-->/g,'').replace(/<(script|style|template|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi,'');
  if (options.visibleOnly) markup = markup.replace(/<dialog\b[^>]*>[\s\S]*?<\/dialog>/gi,'').replace(/<details\b[^>]*>[\s\S]*?<\/details>/gi,'');
  const paths = [];
  for (const match of markup.matchAll(/<a\b[^>]*\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>/gi)) {
    const href = (match[1] ?? match[2] ?? match[3]).replace(/&amp;/g,'&');
    if (!href || href.startsWith('#')) continue;
    let url;
    try { url = new URL(href,SITE+page); } catch { continue; }
    if (url.origin !== SITE || url.search || url.hash) continue;
    paths.push(url.pathname);
  }
  return paths;
}
export function distances(graph, start = '/') {
  const found = new Map([[start,0]]), queue = [start];
  for (let i=0;i<queue.length;i++) {
    for (const next of graph.get(queue[i]) || []) {
      if (!found.has(next)) { found.set(next,found.get(queue[i])+1); queue.push(next); }
    }
  }
  return found;
}
export function checkInternalLinks() {
  const {paths} = generate(), canonicals = new Set(paths);
  const games = sharePlan().filter(p=>p.path===p.primary && p.path!=='/');
  const categories = categoryPlan();
  const guides = JSON.parse(read('seo/guides.json'));
  const files = new Map([['/','index.html'],[libraryPlan().path,libraryPlan().file],...games.map(p=>[p.path,p.file]),...categories.map(p=>[p.path,p.file]),...informationPlan().map(p=>[p.path,p.file])]);
  const html = new Map([...files].map(([path,file])=>[path,read(file)]));
  const graph = new Map(paths.map(path=>[path,new Set(anchorPaths(html.get(path),path,{visibleOnly:true}).filter(link=>canonicals.has(link)))]));
  const hops = distances(graph);
  for (const path of paths) {
    if (!hops.has(path) || hops.get(path)>2) throw Error('Canonical page not reachable within two HTML links: '+path);
  }
  for(const page of informationPlan()) if(!graph.get('/').has(page.path)) throw Error('Missing home information link: '+page.path);
  if (!graph.get('/').has('/games')) throw Error('Missing homepage library link');
  for (const cat of categories) {
    if (!graph.get('/games').has(cat.path)) throw Error('Missing library category link: '+cat.path);
    if (!graph.get('/').has(cat.path)) throw Error('Missing ordinary home category link: '+cat.path);
    for (const item of cat.items) if (!graph.get(cat.path).has(item.primary)) throw Error('Missing category-to-game canonical link: '+item.primary);
  }
  let related = 0, backlinks = 0;
  for (const page of games) {
    const section = html.get(page.path).match(/<!-- disco-guide:start -->([\s\S]*?)<!-- disco-guide:end -->/)?.[1];
    if (!section) throw Error('Missing guide link section: '+page.path);
    const links = anchorPaths(section,page.path);
    const expected = [...guides[page.path].related,'/games/'+page.category];
    if (links.length!==expected.length || new Set(links).size!==links.length ||
        expected.some(link=>!canonicals.has(link)||!links.includes(link))) throw Error('Invalid controlled guide links: '+page.path);
    related+=guides[page.path].related.length;
    backlinks++;
  }
  const {run} = createShellRenderer();
  const library = run('libraryMarkup() + libraryMoreCategories()', 'library navigation');
  const links = new Set(anchorPaths(library));
  for (const cat of categories) if (!links.has(cat.path)) throw Error('Library missing real category URL: '+cat.path);
  return {reachable:hops.size,maxDepth:Math.max(...hops.values()),related,backlinks};
}
