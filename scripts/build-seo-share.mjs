import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { generate, landingPairs, SITE } from './build-seo.mjs';
import {readMetadata} from './seo-metadata-config.mjs';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const readBytes = path => readFileSync(new URL(path, root));
const write = (path, data) => writeFileSync(new URL(path, root), data);
const W = 1200, H = 630;
const escape = text => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const palette = {
  sport: ['Sport', '#d7fa54'], geography: ['Geography', '#9ad7f3'],
  words: ['Words', '#ffb5ce'], logic: ['Logic', '#d6b6fa'],
  history: ['History', '#ffe54e'], science: ['Science', '#b7ebbd'],
  entertainment: ['Entertainment', '#f9c9a5']
};
const existing = {
  '/': 'og-image-v2.png',
  '/football-play-offs': 'share/football-play-offs-v1.png',
  '/hockey-play-offs': 'share/hockey-play-offs-v1.png',
  '/basketball-play-offs': 'share/basketball-play-offs-v1.png'
};
function attribute(tag, name) {
  const match = tag.match(new RegExp('\\s' + name + '\\s*=\\s*(?:"([^"]*)"|\\x27([^\\x27]*)\\x27|([^\\s>]+))', 'i'));
  return match && (match[1] ?? match[2] ?? match[3]);
}
export function sharePlan() {
  const source = read('mobile-shell/catalog.js');
  const games = runInNewContext(source + '\n;games;', Object.create(null), { timeout: 1000 });
  const pairs = landingPairs(source);
  const metadata = readMetadata(source);
  const { gamePaths: paths } = generate();
  const routing = JSON.parse(read('vercel.json'));
  const pages = [];
  const add = (path, primary, game, lang = 'en') => {
    const meta = metadata[primary];
    if (!meta) throw Error('Missing metadata for ' + primary);
    const rewrite = (routing.rewrites || []).find(r => r.source === path);
    const file = rewrite ? rewrite.destination.slice(1) + '.html' :
      path === '/' ? 'index.html' : path.startsWith('/play/') ? path.slice(1) + '/index.html' : path.slice(1) + '.html';
    const image = existing[primary] || 'share/' + primary.split('/').filter(Boolean).join('-') + '-v2.png';
    const name = game?.name || 'Disco Games';
    const title = meta.title, description = meta.description;
    const art = primary === '/play/mumla-eng' ? 'mumla-eng' : primary === '/play/mumla' ? 'mumla-swe' : game?.art;
    const alt = primary === '/' ? 'Disco Games — Free Games. Endless Challenges.' :
      lang === 'sv' ? name + ' – ordspel på Disco Games' : name + ' — ' + (title.split(' – ')[1]?.split(' | ')[0] || 'game') + ' on Disco Games';
    pages.push({ path, primary, file, image, name, title, description, art, category: game?.category, lang, alt });
  };
  add('/', '/', null);
  for (const game of games) {
    const pair = pairs.find(p => p.id === game.id);
    const primary = pair?.primary || game.url;
    const lang = ['mumla','va'].includes(game.id) ? 'sv' : 'en';
    add(primary, primary, game, lang);
    if (pair) add(pair.play, primary, game, lang);
    if (game.id === 'mumla') add('/play/mumla-eng', '/play/mumla-eng', game);
  }
  if (new Set(pages.map(p => p.path)).size !== pages.length) throw Error('Duplicate share page');
  const primaryPaths = pages.filter(p => p.path === p.primary).map(p => p.path).sort();
  if (JSON.stringify(primaryPaths) !== JSON.stringify(paths)) throw Error('Share plan does not match canonical sitemap');
  if (new Set(pages.filter(p => p.path === p.primary).map(p => p.image)).size !== paths.length) throw Error('Duplicate primary share image');
  return pages;
}

export function socialTags(page) {
  const url = SITE + page.path, image = SITE + '/' + page.image;
  const tags = [
    ['property','og:type','website'], ['property','og:site_name','Disco Games'],
    ['property','og:title',page.title], ['property','og:description',page.description],
    ['property','og:url',url], ['property','og:image',image],
    ['property','og:image:type','image/png'], ['property','og:image:width',String(W)],
    ['property','og:image:height',String(H)], ['property','og:image:alt',page.alt],
    ['property','og:locale',page.lang === 'sv' ? 'sv_SE' : 'en_US'],
    ['name','twitter:card','summary_large_image'], ['name','twitter:title',page.title],
    ['name','twitter:description',page.description], ['name','twitter:image',image],
    ['name','twitter:image:alt',page.alt]
  ];
  return tags.map(([attr,key,value]) => '  <meta ' + attr + '="' + key + '" content="' + escape(value) + '">').join('\n');
}
export function applySocial(html, page) {
  let count = 0;
  const result = html.replace(/(<head\b[^>]*>)([\s\S]*?)(<\/head>)/gi, (_, start, original, end) => {
    count++;
    // Replace the complete social-card block, including old duplicate or obsolete image metadata.
    let head = original.replace(/^[ \t]*<meta\b[^>]*>[ \t]*\r?\n|<meta\b[^>]*>/gim, tag => {
      const key = attribute(tag, 'property') || attribute(tag, 'name') || '';
      return /^(og:|twitter:)/i.test(key) ? '' : tag;
    });
    return start + head.trimEnd() + '\n' + socialTags(page) + '\n' + end;
  });
  if (count !== 1) throw Error('Missing or duplicate head: ' + page.path);
  return result;
}
function wrap(text, max) {
  const words = text.split(/\s+/), lines = [];
  let line = '';
  for (const word of words) {
    if (line && (line + ' ' + word).length > max) { lines.push(line); line = word; }
    else line += (line ? ' ' : '') + word;
  }
  if (line) lines.push(line);
  return lines;
}
export function svgFor(page, symbol) {
  const [label, color] = palette[page.category] || [];
  if (!color || !symbol) throw Error('Missing sticker/category for ' + page.path);
  const [, viewBox, art] = symbol;
  const nameLines = wrap(page.name, 16);
  const fontSize = Math.min(78, Math.floor(570 / (Math.max(...nameLines.map(s => s.length)) * 0.65)));
  const titleY = 250, gap = fontSize + 12;
  const subtitle = page.title.split(' – ')[1]?.split(' | ')[0] || page.name;
  const descLines = wrap(subtitle, 29);
  const subtitleY = titleY + (nameLines.length - 1) * gap + 70;
  const text = (value, x, y, size, weight, fill) =>
    '<text x="' + x + '" y="' + y + '" font-family="DejaVu Sans, sans-serif" font-size="' + size + '" font-weight="' + weight + '" fill="' + fill + '">' + escape(value) + '</text>';
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">' +
    '<rect width="1200" height="630" fill="#f7f6f2"/>' +
    '<rect x="705" y="104" width="435" height="435" rx="68" fill="' + color + '"/>' +
    '<svg x="745" y="144" width="355" height="355" viewBox="' + viewBox + '">' + art + '</svg>' +
    text(page.lang === 'sv' ? 'ORDSPEL' : label.toUpperCase(), 62, 165, 25, 700, '#56515f') +
    nameLines.map((s,i) => text(s,62,titleY+i*gap,fontSize,800,'#17131f')).join('') +
    descLines.map((s,i) => text(s,64,subtitleY+i*38,30,500,'#56515f')).join('') +
    '<rect x="62" y="510" width="228" height="65" rx="32" fill="#17131f"/>' +
    text(page.lang === 'sv' ? 'Spela gratis' : 'Play for free', 88, 551, 27, 700, '#fffdf5') +
    '</svg>';
  return Buffer.from(svg);
}
function checkPng(image) {
  const b = readBytes(image);
  if (b.length < 33 || b.subarray(0,8).toString('hex') !== '89504e470d0a1a0a' ||
      b.subarray(12,16).toString('ascii') !== 'IHDR' ||
      b.readUInt32BE(16) !== W || b.readUInt32BE(20) !== H) throw Error('Invalid 1200×630 share PNG: ' + image);
}

// Rendering is a deliberate asset-authoring step, not part of a Vercel build.
export async function renderShareImages() {
  const require = createRequire(new URL('./seo-renderer/package.json', import.meta.url));
  const sharp = require('sharp');
  const pages = sharePlan();
  const sprite = read('mobile-shell/stickers.svg');
  const symbols = new Map([...sprite.matchAll(/<symbol id="([^"]+)" viewBox="([^"]+)">([\s\S]*?)<\/symbol>/g)].map(m => [m[1], [m[1],m[2],m[3]]]));
  const logo = await sharp(readBytes('mobile-shell/logo-v2.webp')).resize({width:300,height:78,fit:'inside'}).png().toBuffer();
  mkdirSync(new URL('share/', root), {recursive:true});
  for (const page of pages.filter(p => p.path === p.primary)) {
    if (!existing[page.primary]) {
      const png = await sharp(svgFor(page, symbols.get(page.art))).composite([{input:logo,left:62,top:36}]).png().toBuffer();
      write(page.image, png);
    }
    checkPng(page.image);
  }
  console.log('Rendered or verified ' + new Set(pages.map(p => p.image)).size + ' share PNGs.');
}

export async function buildShareCards() {
  const pages = sharePlan();
  for (const image of new Set(pages.map(p => p.image))) checkPng(image);
  for (const page of pages) {
    const old = read(page.file), html = applySocial(old, page);
    if (old.split(/<\/head>/i)[1] !== html.split(/<\/head>/i)[1]) throw Error('Changed body: ' + page.path);
    if (old !== html) write(page.file, html);
  }
  console.log('Prepared ' + pages.length + ' social previews, ' + new Set(pages.map(p => p.image)).size + ' unique PNGs.');
}
export async function checkShareCards() {
  const pages = sharePlan();
  const checked = new Set();
  for (const page of pages) {
    const html = read(page.file);
    const head = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1] || '';
    const actual = [...head.matchAll(/<meta\b[^>]*>/gi)].map(m => m[0]).filter(tag => /^(og:|twitter:)/i.test(attribute(tag,'property') || attribute(tag,'name') || ''));
    const expected = socialTags(page).split('\n').map(tag => tag.trim());
    if (JSON.stringify(actual) !== JSON.stringify(expected)) throw Error('Incorrect social tags: ' + page.path);
    if (!checked.has(page.image)) { await checkPng(page.image); checked.add(page.image); }
  }
  return { pages: pages.length, images: checked.size };
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  if (process.argv.includes('--render-images')) await renderShareImages();
  else await buildShareCards();
}
