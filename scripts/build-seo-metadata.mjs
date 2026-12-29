import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { generate, validatePage } from './build-seo.mjs';
import {readMetadata} from './seo-metadata-config.mjs';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const pageFile = path => path === '/' ? 'index.html' : path.startsWith('/play/') ? path.slice(1) + '/index.html' : path.slice(1) + '.html';
const escapeHtml = text => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const normalize = text => text.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();

export function validateMetadataConfig(paths, config) {
  if (!config || typeof config !== 'object' || Array.isArray(config)) throw Error('Invalid SEO metadata config');
  const expected = new Set(paths);
  for (const path of Object.keys(config)) {
    if (!expected.has(path)) throw Error('Obsolete SEO metadata entry: ' + path);
  }
  for (const field of ['title', 'description']) {
    const seen = new Map();
    for (const path of paths) {
      const value = config[path]?.[field];
      if (typeof value !== 'string' || !value.trim() || /[\r\n<>]/.test(value)) throw Error(path + ': missing or invalid SEO ' + field);
      const key = normalize(value);
      if (seen.has(key)) throw Error(path + ': duplicate SEO ' + field + ' with ' + seen.get(key));
      seen.set(key, path);
    }
  }
}

function attribute(tag, name) {
  const match = tag.match(new RegExp('\\s' + name + '\\s*=\\s*(?:"([^"]*)"|\\x27([^\\x27]*)\\x27|([^\\s>]+))', 'i'));
  return match && (match[1] ?? match[2] ?? match[3]);
}

// Update only the head: do not alter game UI, script URLs, canonical or robots.
export function applyMetadata(html, metadata) {
  let heads = 0;
  const result = html.replace(/(<head\b[^>]*>)([\s\S]*?)(<\/head>)/gi, (_, open, source, close) => {
    heads++;
    let titles = 0, descriptions = 0;
    let head = source.replace(/(<title\b[^>]*>)[\s\S]*?(<\/title>)/gi, (_, start, end) => {
      titles++;
      return start + escapeHtml(metadata.title) + end;
    });
    head = head.replace(/<meta\b[^>]*>/gi, tag => {
      const name = attribute(tag, 'name')?.toLowerCase();
      const property = attribute(tag, 'property')?.toLowerCase();
      let value;
      if (name === 'description') {
        descriptions++;
        value = metadata.description;
      } else if (property === 'og:title' || name === 'twitter:title') value = metadata.title;
      else if (property === 'og:description' || name === 'twitter:description') value = metadata.description;
      else return tag;
      if (attribute(tag, 'content') === null) throw Error('Metadata tag missing content attribute: ' + tag);
      return tag.replace(/(\scontent\s*=\s*)(?:"[^"]*"|'[^']*'|[^\s>]+)/i, (_, prefix) => prefix + '"' + escapeHtml(value) + '"');
    });
    if (titles !== 1 || descriptions !== 1) throw Error('Expected exactly one title and description in source page');
    return open + head + close;
  });
  if (heads !== 1) throw Error('Expected exactly one HTML head');
  return result;
}

function preparedPages() {
  const { gamePaths: paths } = generate();
  const config = readMetadata();
  validateMetadataConfig(paths, config);
  return paths.map(path => {
    const file = pageFile(path), original = read(file);
    const html = applyMetadata(original, config[path]);
    validatePage(path, html);
    return { path, file, original, html };
  });
}
export function checkMetadata() {
  const pages = preparedPages();
  for (const { path, original, html } of pages) {
    if (original !== html) throw Error(path + ': generated metadata differs from seo/games.json');
  }
  return pages.length;
}
export function buildMetadata() {
  const pages = preparedPages();
  for (const { file, original, html } of pages) {
    if (original !== html) writeFileSync(new URL(file, root), html, 'utf8');
  }
  return pages.length;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  console.log('Applied unique SEO metadata to ' + buildMetadata() + ' canonical pages.');
}
