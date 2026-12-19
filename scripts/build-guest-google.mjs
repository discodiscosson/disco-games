import { readFileSync, writeFileSync } from 'node:fs';

// Apply the same guest-only control to every catalog game and the app shell.
// Run after build-playoffs-pages.mjs so all three sport pages are included.
const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const catalog = read('mobile-shell/catalog.js');
const games = [...catalog.matchAll(/url: '\/play\/([a-z0-9-]+)'/g)].map(match => match[1]);
if (!games.length || new Set(games).size !== games.length) throw new Error('Invalid game catalog');
const paths = ['index.html', 'mobile-shell/index.html', ...games.map(id =>
  /^(football|hockey|basketball)-play-offs$/.test(id)
    ? 'play/shared/playoffs/pages/' + id.replace('-play-offs', '') + '.html'
    : 'play/' + id + '/index.html')];
const stylesheet = '/play/shared/guest-google.css?v=theme1';
const tags = `<link rel="stylesheet" href="${stylesheet}">\n` +
  '<script src="/play/shared/guest-google.js?v=2" defer></script>\n';
for (const path of paths) {
  let html = read(path);
  if (!/<(?:header|nav)[^>]*class="(?:game-header|top|masthead)(?:[ "\t])/i.test(html)) {
    throw new Error('Missing guest sign-in header in ' + path);
  }
  if (html.includes('/play/shared/guest-google.js')) {
    const updated = html
      .replace(/\/play\/shared\/guest-google\.js\?v=\d+/g, '/play/shared/guest-google.js?v=2')
      .replace(/\/play\/shared\/guest-google\.css\?v=[\w-]+/g, stylesheet);
    if (updated !== html) writeFileSync(new URL(path, root), updated, 'utf8');
    continue;
  }
  if (html.split('</head>').length !== 2) throw new Error('Missing HTML head in ' + path);
  html = html.replace('</head>', tags + '</head>');
  writeFileSync(new URL(path, root), html, 'utf8');
}
console.log('Guest sign-in link installed on ' + games.length + ' games and both shell pages.');
