import { readFileSync, writeFileSync, existsSync } from 'node:fs';
const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const icons = read('index.html').match(/<link\b[^>]*rel="(?:icon|apple-touch-icon)"[^>]*>/g);
if (!icons || !icons.some(tag => tag.includes('/favicon.svg'))) throw Error('Missing site favicon');
for (const tag of icons) {
  const path = tag.match(/href="\/([^"?]+)/)?.[1];
  if (!path || !existsSync(new URL(path, root))) throw Error('Missing favicon asset: ' + tag);
}
const catalog = [...read('mobile-shell/catalog.js').matchAll(/url: '\/play\/([a-z0-9-]+)'/g)];
for (const [, dir] of catalog) {
  const path = /^(football|hockey|basketball)-play-offs$/.test(dir)
    ? 'play/shared/playoffs/pages/' + dir.replace('-play-offs', '') + '.html'
    : 'play/' + dir + '/index.html';
  let html = read(path);
  if (!/<\/head>/i.test(html)) throw Error('Missing head: ' + path);
  html = html.replace(/<link\b[^>]*rel="(?:shortcut icon|icon|apple-touch-icon)"[^>]*>/gi, '');
  html = html.replace(/(<meta\b[^>]*http-equiv="Content-Security-Policy"[^>]*content=")([^"]+)(")/gi, (_, start, policy, end) => {
    const directives = policy.split(';').map(d => d.trim()).filter(Boolean);
    const i = directives.findIndex(d => /^img-src(?:\s|$)/i.test(d));
    if (i < 0) directives.push("img-src 'self'");
    else if (!directives[i].split(/\s+/).includes("'self'")) directives[i] = directives[i].replace(/\s+'none'/g, '') + " 'self'";
    return start + directives.join('; ') + end;
  });
  html = html.replace(/<\/head>/i, '  ' + icons.join('\n  ') + '\n</head>');
  writeFileSync(new URL(path, root), html, 'utf8');
}
if (!catalog.length) throw Error('Missing game catalogue');
console.log('Applied site favicon to ' + catalog.length + ' game pages.');
