import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { SITE } from './build-seo.mjs';
import { sharePlan } from './build-seo-share.mjs';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const org = SITE + '/#organization';
const website = SITE + '/#website';
const ref = id => ({'@id': id});
const genres = {
  sport: ['Sports', 'Quiz'],
  geography: ['Geography', 'Quiz'],
  words: ['Word game'],
  logic: ['Logic', 'Puzzle'],
  history: ['History', 'Quiz'],
  science: ['Science', 'Quiz'],
  entertainment: ['Entertainment', 'Quiz']
};
// Preserve the breadcrumb data only on the pages with existing visible breadcrumbs.
const breadcrumbs = new Set(['/airports', '/careers', '/flags']);

export function schemaPlan() {
  const pages = sharePlan();
  return pages.filter(p => p.path === p.primary).map(page => ({
    ...page,
    play: pages.find(p => p.primary === page.primary && p.path !== p.primary)?.path || page.path
  }));
}

export function structuredData(page) {
  const url = SITE + page.path;
  const pageId = url + '#webpage';
  const image = SITE + '/' + page.image;
  const graph = [
    {
      '@type': 'Organization', '@id': org,
      name: 'Disco Games', url: SITE + '/',
      logo: {
        '@type': 'ImageObject', '@id': SITE + '/#logo',
        url: SITE + '/mobile-shell/logo-v2.webp'
      }
    },
    {
      '@type': 'WebSite', '@id': website, url: SITE + '/',
      name: 'Disco Games', alternateName: 'disco.games', inLanguage: ['en', 'sv'], publisher: ref(org)
    },
    {
      '@type': 'WebPage', '@id': pageId, url,
      name: page.title, description: page.description, inLanguage: page.lang,
      isPartOf: ref(website), primaryImageOfPage: {'@type': 'ImageObject', url: image}
    }
  ];
  if (page.path !== '/') {
    const gameId = url + '#game';
    const genre = genres[page.category];
    if (!genre) throw Error('Unknown game category: ' + page.path);
    graph[2].mainEntity = ref(gameId);
    graph.push({
      '@type': ['VideoGame', 'WebApplication'],
      '@id': gameId,
      name: page.name,
      url: SITE + page.play,
      mainEntityOfPage: ref(pageId),
      description: page.description,
      image, inLanguage: page.lang,
      genre, gamePlatform: 'Web browser',
      applicationCategory: 'GameApplication',
      isAccessibleForFree: true,
      publisher: ref(org)
    });
  }
  if (breadcrumbs.has(page.path)) {
    const id = url + '#breadcrumb';
    graph[2].breadcrumb = ref(id);
    graph.push({
      '@type': 'BreadcrumbList', '@id': id,
      itemListElement: [
        {'@type': 'ListItem', position: 1, name: 'Disco Games', item: SITE + '/'},
        {'@type': 'ListItem', position: 2, name: page.name, item: url}
      ]
    });
  }
  return {'@context': 'https://schema.org', '@graph': graph};
}

// JSON-LD is inert data, not executable JS. Escape HTML-sensitive characters
// before serializing into a script element; keep the existing CSP untouched.
export function applyStructuredData(html, data) {
  let heads = 0;
  const json = JSON.stringify(data, null, 2)
    .replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
  const result = html.replace(/(<head\b[^>]*>)([\s\S]*?)(<\/head>)/gi, (_, start, original, end) => {
    heads++;
    const head = original.replace(/^[ \t]*<script\b(?=[^>]*\btype\s*=\s*["']application\/ld\+json["'])[^>]*>[\s\S]*?<\/script>[ \t]*\r?\n|<script\b(?=[^>]*\btype\s*=\s*["']application\/ld\+json["'])[^>]*>[\s\S]*?<\/script>/gim, '');
    return start + head.trimEnd() + '\n  <script type="application/ld+json">\n' + json + '\n  </script>\n' + end;
  });
  if (heads !== 1) throw Error('Expected exactly one HTML head');
  return result;
}

export function validateStructuredData(page, html) {
  const head = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1];
  if (!head) throw Error('Missing head: ' + page.path);
  const blocks = [...head.matchAll(/<script\b(?=[^>]*\btype\s*=\s*["']application\/ld\+json["'])[^>]*>([\s\S]*?)<\/script>/gi)];
  if (blocks.length !== 1) throw Error('Expected one JSON-LD block: ' + page.path);
  const data = JSON.parse(blocks[0][1]);
  if (JSON.stringify(data) !== JSON.stringify(structuredData(page))) throw Error('Unexpected JSON-LD graph: ' + page.path);
  const ids = data['@graph'].map(node => node['@id']);
  if (ids.length !== new Set(ids).size) throw Error('Duplicate JSON-LD IDs: ' + page.path);
  if (!existsSync(new URL(page.image, root)) || !existsSync(new URL('mobile-shell/logo-v2.webp', root))) throw Error('Missing schema image: ' + page.path);
  // Do not weaken the existing robots or canonical policy.
  const language = html.match(/<html\b[^>]*\blang=["']([^"']+)["']/i)?.[1];
  if (language !== page.lang) throw Error('JSON-LD language differs from HTML: ' + page.path);
}

export function buildStructuredData() {
  const pages = schemaPlan();
  const updates = pages.map(page => {
    const old = read(page.file);
    const html = applyStructuredData(old, structuredData(page));
    if (old.split(/<\/head>/i)[1] !== html.split(/<\/head>/i)[1]) throw Error('Changed body: ' + page.path);
    validateStructuredData(page, html);
    return { page, old, html };
  });
  for (const { page, old, html } of updates) {
    if (old !== html) writeFileSync(new URL(page.file, root), html, 'utf8');
  }
  console.log('Generated JSON-LD on ' + pages.length + ' canonical pages (' + (pages.length - 1) + ' game language pages).');
}

export function checkStructuredData() {
  const pages = schemaPlan();
  for (const page of pages) {
    const html = read(page.file);
    validateStructuredData(page, html);
    if (applyStructuredData(html, structuredData(page)) !== html) throw Error('Non-idempotent JSON-LD: ' + page.path);
  }
  return pages.length;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) buildStructuredData();
