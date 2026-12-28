import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generate, gamePaths, sitemapXml, validatePage, SITE } from './build-seo.mjs';

const root = new URL('../', import.meta.url);
const read = p => readFileSync(new URL(p, root), 'utf8');
const { paths, xml } = generate();
assert.equal(read('sitemap.xml'), xml, 'Generated sitemap does not match catalogue');
assert.equal(new Set(paths).size, paths.length);
for (const path of ['/', '/play/mumla', '/play/mumla-eng', '/careers', '/play/nonogram']) assert.ok(paths.includes(path));
for (const path of ['/play/careers', '/play/flag-quiz', '/mobile-shell', '/404']) assert.ok(!paths.includes(path));

const source = read('mobile-shell/catalog.js');
const extra = source + "\ngames.push({id:'seo-test-new-game',url:'/play/seo-test-new-game'});";
assert.equal(gamePaths(extra).length, paths.length + 1);
assert.ok(gamePaths(extra).includes('/play/seo-test-new-game'));
assert.throws(() => gamePaths(source + '\ngames.push(games[0]);'), /duplicate/i);
assert.throws(() => gamePaths(source + "\ngames.push({id:'test',url:'/play/cities'});"), /duplicate/i);
assert.throws(() => gamePaths(source + "\ngames.push({id:'test',url:'/play/test?x=1'});"), /invalid/i);

const html = '<head><title>Test</title><link href="' + SITE + '/play/test" rel="canonical"><meta content="Test description" name="description"></head>';
validatePage('/play/test', html);
assert.throws(() => validatePage('/play/test', html.replace('</head>', '<meta name="robots" content="noindex,follow"></head>')), /noindex/);
assert.throws(() => validatePage('/play/test', html.replace('</head>', '<meta name="googlebot" content="none"></head>')), /noindex/);
assert.throws(() => validatePage('/play/test', html.replace(SITE + '/play/test', SITE + '/')), /canonical/);
assert.throws(() => validatePage('/play/test', html.replace('</head>', '<link rel="canonical" href="' + SITE + '/play/test"></head>')), /canonical/);
assert.throws(() => validatePage('/play/test', html.replace('Test description', '')), /description/);
assert.throws(() => validatePage('/play/test', html.replace('</head>', '<meta http-equiv="refresh" content="0;url=/"></head>')), /refresh/);
assert.throws(() => validatePage('/play/test', html, [{source:'/play/test',destination:'/'}]), /redirect/);
validatePage('/play/test', html, [{source:'/play/test',has:[{type:'query',key:'lang',value:'eng'}],destination:'/'}]);
assert.equal(sitemapXml(paths), xml);
console.log('SEO checks passed: ' + paths.length + ' URLs, automatic catalogue additions and invalid URL/metadata regression cases.');
