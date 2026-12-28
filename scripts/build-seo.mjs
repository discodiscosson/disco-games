import { readFileSync, writeFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = new URL('../', import.meta.url);
export const SITE = 'https://www.disco.games';

// Keep established search landing pages until a deliberate SEO migration.
const landing = {
  career: '/careers', flag: '/flags', airport: '/airports',
  capitals: '/capitals', countries: '/countries',
  'football-stadiums': '/football-stadiums',
  'football-play-offs': '/football-play-offs',
  'hockey-play-offs': '/hockey-play-offs',
  'basketball-play-offs': '/basketball-play-offs',
  what: '/what', va: '/va'
};
const extraLanguages = { mumla: ['/play/mumla-eng'] };
const read = path => readFileSync(new URL(path, root), 'utf8');

export function gamePaths(source) {
  // Execute only the checked-in catalogue in an isolated context, no browser or Node globals.
  const games = runInNewContext(source + '\n;games;', Object.create(null), { timeout: 1000 });
  if (!Array.isArray(games) || !games.length) throw Error('Empty game catalogue');
  const ids = new Set(), urls = new Set(['/']);
  function add(path) {
    if (typeof path !== 'string' || !/^\/(?:[a-z0-9-]+\/)*[a-z0-9-]+$/.test(path)) {
      throw Error('Invalid public path: ' + path);
    }
    if (urls.has(path)) throw Error('Duplicate public path: ' + path);
    urls.add(path);
  }
  for (const game of games) {
    if (!game || typeof game.id !== 'string' || !game.id || ids.has(game.id)) throw Error('Invalid or duplicate catalogue game ID');
    if (typeof game.url !== 'string' || !/^\/play\/[a-z0-9-]+$/.test(game.url)) throw Error('Invalid catalogue game URL: ' + game.id);
    ids.add(game.id);
    add(Object.hasOwn(landing, game.id) ? landing[game.id] : game.url);
    for (const path of Object.hasOwn(extraLanguages, game.id) ? extraLanguages[game.id] : []) add(path);
  }
  for (const id of [...Object.keys(landing), ...Object.keys(extraLanguages)]) {
    if (!ids.has(id)) throw Error('Review obsolete SEO override: ' + id);
  }
  return [...urls].sort();
}

// Expose the same SEO routing policy to regression tests; do not duplicate the map.
export function landingPairs(source) {
  gamePaths(source);
  const games = runInNewContext(source + '\n;games;', Object.create(null), { timeout: 1000 });
  return games.filter(game => Object.hasOwn(landing, game.id))
    .map(game => ({ id: game.id, primary: landing[game.id], play: game.url }));
}

export function validateLandingPair(pair, primaryHtml, playHtml, paths, redirects = []) {
  const fail = reason => { throw Error(pair.id + ': ' + reason); };
  if (pair.primary === pair.play || !paths.includes(pair.primary) || paths.includes(pair.play)) fail('wrong sitemap routing policy');
  validatePage(pair.primary, primaryHtml, redirects);
  if (redirects.some(rule => rule.source === pair.play && !rule.has?.length && !rule.missing?.length)) fail('gameplay URL redirects');
  const body = primaryHtml.split(/<\/head>/i)[1] || '';
  const links = [...body.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<a\b[^>]*>/gi)].map(m => attrs(m[0]).href);
  if (!links.some(href => href === pair.play || href === SITE + pair.play)) fail('missing direct play link on information page');
  const head = playHtml.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1];
  if (!head) fail('missing gameplay head');
  const tags = [...head.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<(meta|link)\b[^>]*>/gi)]
    .map(m => ({ tag: m[1].toLowerCase(), ...attrs(m[0]) }));
  const robots = tags.filter(t => t.tag === 'meta' && t.name?.toLowerCase() === 'robots');
  const directives = robots[0]?.content?.toLowerCase().split(/[\s,]+/) || [];
  if (robots.length !== 1 || !directives.includes('noindex') || !directives.includes('follow') ||
      directives.some(x => ['index','nofollow','none'].includes(x))) fail('gameplay page must use noindex,follow');
  if (tags.some(t => t.tag === 'link' && t.rel?.toLowerCase() === 'canonical')) fail('noindex gameplay must not declare canonical');
  if (tags.some(t => t.tag === 'meta' && /^refresh$/i.test(t['http-equiv'] ?? ''))) fail('gameplay page uses meta refresh');
}

function attrs(tag) {
  return Object.fromEntries([...tag.matchAll(/([a-z][\w:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi)]
    .map(m => [m[1].toLowerCase(), m[2] ?? m[3] ?? m[4]]));
}
export function validatePage(path, html, redirects = []) {
  const fail = reason => { throw Error(path + ': ' + reason); };
  if (redirects.some(rule => rule.source === path && !rule.has?.length && !rule.missing?.length)) fail('unconditional redirect source');
  const head = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1];
  if (!head) fail('missing head');
  const tags = [...head.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<(meta|link)\b[^>]*>/gi)]
    .map(m => ({ tag: m[1].toLowerCase(), ...attrs(m[0]) }));
  const canonicals = tags.filter(t => t.tag === 'link' && t.rel?.toLowerCase() === 'canonical');
  if (canonicals.length !== 1 || canonicals[0].href !== SITE + path) fail('expected one self-referencing canonical');
  for (const tag of tags.filter(t => t.tag === 'meta')) {
    if (/^(robots|googlebot)$/i.test(tag.name ?? '') && /\b(noindex|none)\b/i.test(tag.content ?? '')) fail('noindex directive');
    if (/^refresh$/i.test(tag['http-equiv'] ?? '')) fail('meta refresh');
  }
  const descriptions = tags.filter(t => t.tag === 'meta' && t.name?.toLowerCase() === 'description');
  if (descriptions.length !== 1 || !descriptions[0].content?.trim()) fail('missing or duplicate description');
  const titles = [...head.matchAll(/<title\b[^>]*>([\s\S]*?)<\/title>/gi)];
  if (titles.length !== 1 || !titles[0][1].trim()) fail('missing or duplicate title');
}

export function sitemapXml(paths) {
  return '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    paths.map(path => '  <url><loc>' + SITE + path + '</loc></url>\n').join('') +
    '</urlset>\n';
}

export function categoryPaths(source) {
  const categories = runInNewContext(source + '\n;categories;', Object.create(null), { timeout: 1000 });
  if (!Array.isArray(categories) || !categories.length) throw Error('Empty category catalogue');
  const ids = Array.from(categories, c => c.id);
  if (ids.some(id => typeof id !== 'string' || !/^[a-z0-9-]+$/.test(id)) ||
      new Set(ids).size !== ids.length) throw Error('Invalid or duplicate category ID');
  return ids.map(id => '/games/' + id).sort();
}
export const informationPaths = ['/about','/contact','/faq'];
export function generate() {
  const source = read('mobile-shell/catalog.js');
  const games = gamePaths(source);
  const structure = ['/games', ...categoryPaths(source), ...informationPaths].sort();
  const paths = [...games, ...structure].sort();
  if (new Set(paths).size !== paths.length) throw Error('Duplicate canonical URL');
  const config = JSON.parse(read('vercel.json'));
  for (const path of paths) {
    const file = path === '/' ? 'index.html' : path.startsWith('/play/') ? path.slice(1) + '/index.html' : path.slice(1) + '.html';
    validatePage(path, read(file), config.redirects);
  }
  return { paths, gamePaths: games, structurePaths: structure, xml: sitemapXml(paths) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { paths, xml } = generate();
  writeFileSync(new URL('sitemap.xml', root), xml, 'utf8');
  console.log('Generated sitemap with ' + paths.length + ' validated canonical URLs.');
}
