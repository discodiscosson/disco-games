import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { sharePlan } from './build-seo-share.mjs';

const root = new URL('../', import.meta.url);
const read = p => readFileSync(new URL(p, root), 'utf8');
const start = '<!-- disco-guide:start -->';
const end = '<!-- disco-guide:end -->';
const css = '  <link rel="stylesheet" href="/seo/game-guide.css?v=1">';
const escape = s => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const established = new Set(['/airports','/careers','/flags','/capitals','/football-play-offs','/hockey-play-offs','/basketball-play-offs']);
const wrapped = new Set(['/airports','/careers','/flags']);
const categoryLabels = {
  sport:'Explore sports games', geography:'Explore geography games',
  logic:'Explore logic puzzles', words:'Explore word games',
  history:'Explore history games', science:'Explore science games',
  entertainment:'Explore entertainment games'
};

export function validateGuides(pages, config) {
  const paths = pages.map(p => p.path).sort();
  if (JSON.stringify(Object.keys(config).sort()) !== JSON.stringify(paths)) throw Error('Guide coverage mismatch');
  const descriptions = new Set(), tips = new Set();
  for (const page of pages) {
    const g = config[page.path];
    if (typeof g.about !== 'string' || g.about.length < 60 || typeof g.tip !== 'string' || g.tip.length < 45 ||
        !Array.isArray(g.steps) || g.steps.length !== 3 || g.steps.some(s => typeof s !== 'string' || s.length < 15) ||
        !Array.isArray(g.related) || g.related.length !== 2 || new Set(g.related).size !== 2 ||
        g.related.some(p => p === page.path || !paths.includes(p))) throw Error('Invalid guide: ' + page.path);
    if (descriptions.has(g.about) || tips.has(g.tip)) throw Error('Duplicate guide content: ' + page.path);
    descriptions.add(g.about); tips.add(g.tip);
  }
}
function content(page, guide, pages, mode) {
  const sv = page.lang === 'sv';
  const about = sv ? 'Om spelet' : 'About this game';
  const how = sv ? 'Så spelar du' : 'How to play';
  const tip = sv ? 'Speltips' : 'Playing tip';
  const related = sv ? 'Liknande spel' : 'Related games';
  const links = guide.related.map(path => {
    const target = pages.find(p => p.path === path);
    const name = path === '/play/mumla-eng' ? 'Mumla (English)' : path === '/play/mumla' ? 'Mumla (Svenska)' : target.name;
    return '<li><a href="' + escape(path) + '">' + escape(name) + '</a></li>';
  }).join('');
  const steps = '<h3>' + how + '</h3><ol>' + guide.steps.map(s => '<li>' + escape(s) + '</li>').join('') + '</ol>';
  const ending = '<h3>' + tip + '</h3><p>' + escape(guide.tip) + '</p><h3>' + related + '</h3><ul>' + links + '</ul>';
  const categoryLabel = sv && page.category === 'words' ? 'Utforska fler ordspel' : categoryLabels[page.category];
  if (!categoryLabel) throw Error('Missing guide category: ' + page.path);
  const browse = '<p><a href="/games/' + escape(page.category) + '">' + escape(categoryLabel) + '</a></p>';
  const description = '<p>' + escape(guide.about) + '</p>';
  // Keep the existing detailed instructions and examples. Add a useful tip
  // and navigation without duplicating long rules already on the page.
  if (mode === 'settings') return '<details class="disco-game-guide"><summary>' + about + ' · ' + how + '</summary>' + description + steps + ending + browse + '</details>';
  if (mode === 'help') return '<section class="disco-game-guide" aria-label="' + about + '"><h3>' + about + '</h3>' + description + ending + browse + '</section>';
  return '<section class="disco-game-guide" aria-label="' + about + '"><h2>' + about + '</h2>' + description + (mode === 'landing-rich' ? '' : steps) + ending + browse + '</section>';
}
export function applyGuide(html, page, guide, pages) {
  let source = html.replace(/<!-- disco-guide:start -->[\s\S]*?<!-- disco-guide:end -->\r?\n?/g, '');
  if (source.includes(start) || source.includes(end)) throw Error('Unclosed guide marker');
  if (!source.includes(css)) {
    if ((source.match(/<\/head>/gi)||[]).length !== 1) throw Error('Missing head');
    source = source.replace(/<\/head>/i, css + '\n</head>');
  }
  let mode;
  const block = mode => start + '\n' + content(page, guide, pages, mode) + '\n' + end + '\n';
  if (!page.path.startsWith('/play/')) {
    mode = established.has(page.path) ? 'landing-rich' : 'landing';
    if ((source.match(/<\/main>/gi)||[]).length !== 1) throw Error('Missing main: ' + page.path);
    if (wrapped.has(page.path)) {
      if (!/<\/div>\s*<\/main>/i.test(source)) throw Error('Missing landing container: ' + page.path);
      source = source.replace(/<\/div>(\s*<\/main>)/i, block(mode) + '</div>$1');
    } else source = source.replace(/<\/main>/i, block(mode) + '</main>');
  } else {
    const dialogs = [...source.matchAll(/<dialog\b[^>]*>[\s\S]*?<\/dialog>/gi)].map(m=>m[0]);
    const help = dialogs.find(s => /<dialog\b[^>]*\bid="help"/i.test(s));
    const settings = dialogs.find(s => /<dialog\b[^>]*\bid="(?:sudoku-settings|mumla-settings|quiz-settings|filters)"/i.test(s));
    const dialog = help || settings;
    if (!dialog || !/<\/div>\s*<footer\b/i.test(dialog)) throw Error('Missing guide dialog slot: ' + page.path);
    mode = help ? 'help' : 'settings';
    // Insert at the end of the existing scrollable dialog content, before its
    // footer. Leave the game board, header, buttons, settings and handlers alone.
    const re = /<\/div>(\s*<footer\b)/i;
    const updated = dialog.replace(re, block(mode) + '</div>$1');
    source = source.replace(dialog, () => updated);
  }
  if ((source.match(/<!-- disco-guide:start -->/g)||[]).length !== 1) throw Error('Guide insertion failed');
  return source;
}
function prepared() {
  const pages = sharePlan().filter(p => p.path === p.primary && p.path !== '/');
  const config = JSON.parse(read('seo/guides.json'));
  validateGuides(pages, config);
  return pages.map(page => {
    const original = read(page.file);
    const html = applyGuide(original, page, config[page.path], pages);
    if (page.path.startsWith('/play/')) {
      const main = s => s.match(/<main\b[^>]*>[\s\S]*?<\/main>/i)?.[0];
      if (!main(original) || main(original) !== main(html)) throw Error('Game main changed: ' + page.path);
    }
    return {page, original, html};
  });
}
export function buildGuides() {
  const entries = prepared();
  for (const {page,original,html} of entries) if (original !== html) writeFileSync(new URL(page.file,root),html,'utf8');
  console.log('Prepared ' + entries.length + ' unique game guides, preserving gameplay main and existing rules.');
}
export function checkGuides() {
  const entries = prepared();
  for (const {page,original,html} of entries) if (original !== html) throw Error('Guide missing or non-idempotent: ' + page.path);
  return entries.length;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) buildGuides();
