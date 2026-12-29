import { readFileSync, writeFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { landingPairs } from './build-seo.mjs';

const root = new URL('../', import.meta.url);
const read = p => readFileSync(new URL(p, root), 'utf8');
const escape = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const bootMarker = '// Browser-only boot and event handlers (static homepage build stops here).';

export function createShellRenderer() {
  // Use the exact public guest-home template, not an SEO-only copy. No account,
  // network, storage or personal data is available in this build context.
  const document = Object.freeze({addEventListener() {}, getElementById() { return null; }, querySelectorAll() { return []; }});
  const window = Object.freeze({addEventListener() {}});
  const context = createContext({document, window});
  const run = (source, filename) => runInContext(source, context, {filename, timeout: 1000});
  const catalogue = read('mobile-shell/catalog.js');
  run(catalogue, 'catalog.js');
  for (const name of ['rankings','home','guest-home','games-library']) run(read('mobile-shell/' + name + '.js'), name + '.js');
  const shell = read('mobile-shell/shell.js');
  if (shell.split(bootMarker).length !== 2) throw Error('Static homepage boot boundary missing');
  run(shell.split(bootMarker)[0], 'shell.js');
  return {run, catalogue};
}

export function renderStaticHome() {
  const {run, catalogue} = createShellRenderer();
  const markup = run('guestHomeMarkup(true)', 'guest homepage');
  const games = JSON.parse(run('JSON.stringify(games)', 'catalogue'));
  const categories = JSON.parse(run('JSON.stringify(categories)', 'categories'));
  const pairs = landingPairs(catalogue);
  const links = categories.map(category => {
    const items = games.filter(g => g.category === category.id).map(g => {
      const path = pairs.find(p => p.id === g.id)?.primary || g.url;
      return '<li><a href="' + escape(path) + '">' + escape(g.name) + '</a></li>' +
        (g.id === 'mumla' ? '<li><a href="/play/mumla-eng">Mumla (English)</a></li>' : '');
    }).join('');
    return '<h3>' + escape(category.name) + '</h3><ul>' + items + '</ul>';
  }).join('\n');
  const fallback = '<h2>Explore all ' + games.length + ' games</h2><p>JavaScript is required to play. Browse the game pages below.</p>\n' + links;
  return {markup, fallback, games, categories};
}

export function applyStaticHome(html, rendered = renderStaticHome()) {
  const view = /(<main id="view" tabindex="-1">)[\s\S]*?(<\/main>)/g;
  const noscript = /(<noscript>)[\s\S]*?(<\/noscript>)/g;
  if ((html.match(view)||[]).length !== 1 || (html.match(noscript)||[]).length !== 1) throw Error('Homepage slots missing');
  return html.replace(view, (_, open, close) => open + '\n' + rendered.markup + '\n    ' + close)
    .replace(noscript, (_, open, close) => open + '\n' + rendered.fallback + '\n    ' + close)
    .replace('<a href="#home" data-nav="home">', '<a href="#home" data-nav="home" aria-current="page">');
}

export function checkStaticHome() {
  const html = read('index.html');
  const rendered = renderStaticHome();
  if (applyStaticHome(html, rendered) !== html) throw Error('Static homepage differs from guest template');
  const {markup, fallback, games, categories} = rendered;
  if (!markup.includes('data-home-kind="loading" data-static-home') || !markup.includes('<h1 id="guest-home-title">Free games. Daily puzzles.</h1>') || !markup.includes('Discover ' + games.length + ' free games on Disco Games.') ||
      !markup.includes('data-guest-home-google disabled') || !markup.includes('data-library-weekly-cards')) throw Error('Incomplete guest homepage');
  const ids = [...markup.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
  if (new Set(ids).size !== ids.length) throw Error('Duplicate homepage IDs');
  for (const category of categories) {
    if (!markup.includes('href="/games/' + category.id + '"')) throw Error('Missing category: ' + category.id);
  }
  const gameLinks = [...fallback.matchAll(/<a href="([^"]+)"/g)].map(m=>m[1]);
  if (gameLinks.length !== games.length + 1 || new Set(gameLinks).size !== gameLinks.length) throw Error('Incomplete no-JS game catalogue');
  if (/<script\b|<iframe\b|<form\b/i.test(markup+fallback)) throw Error('Unexpected executable static content');
  return {games:games.length, categories:categories.length, links:gameLinks.length, initialPlayLinks:new Set([...markup.matchAll(/href="(\/play\/[^"]+)"/g)].map(m=>m[1])).size};
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const file = 'index.html';
  const original = read(file), html = applyStaticHome(original);
  if (html !== original) writeFileSync(new URL(file, root), html, 'utf8');
  const result = checkStaticHome();
  console.log('Prerendered guest homepage: ' + result.initialPlayLinks + ' initial game links, ' + result.categories + ' categories, ' + result.links + ' no-JS catalogue links.');
}
