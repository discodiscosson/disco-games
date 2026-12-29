import assert from 'node:assert/strict';
import {readMetadata} from './seo-metadata-config.mjs';
import { readFileSync } from 'node:fs';
import { generate, gamePaths, sitemapXml, validatePage, landingPairs, validateLandingPair, SITE } from './build-seo.mjs';
import { applyMetadata, validateMetadataConfig, checkMetadata } from './build-seo-metadata.mjs';
import { applySocial, sharePlan, checkShareCards } from './build-seo-share.mjs';
import { schemaPlan, structuredData, applyStructuredData, checkStructuredData } from './build-seo-structured-data.mjs';
import { applyGuide, validateGuides, checkGuides } from './build-seo-guides.mjs';

const root = new URL('../', import.meta.url);
const read = p => readFileSync(new URL(p, root), 'utf8');
const { paths: allPaths, gamePaths: paths, structurePaths, xml } = generate();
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
assert.equal(sitemapXml(allPaths), xml);
console.log('SEO checks passed: ' + paths.length + ' URLs, automatic catalogue additions and invalid URL/metadata regression cases.');

assert.equal(checkMetadata(), paths.length);
const homepageMeta = readMetadata()['/'];
assert.equal(homepageMeta.title, "Disco Games – Free Online Games & Daily Puzzles");
assert.match(homepageMeta.description, /^Play \d+ free online games/);
assert.equal(readMetadata(source+'\ngames.push({id:"seo-count-test"});')['/'].description, homepageMeta.description.replace(/Play (\d+)/,(_,n)=>'Play '+(Number(n)+1)));
const metadata = { title: 'A & B | Disco Games', description: 'Try "A & B" today.' };
const fixture = '<head><title>Old</title><meta content="Old" name="description"><meta property="og:title" content="Old"><meta name="twitter:description" content="Old"><link rel="canonical" href="https://www.disco.games/play/test"></head><body><h1>Original game</h1></body>';
const changed = applyMetadata(fixture, metadata);
assert.ok(changed.includes('<title>A &amp; B | Disco Games</title>'));
assert.ok(changed.includes('content="Try &quot;A &amp; B&quot; today." name="description"'));
assert.ok(changed.includes('property="og:title" content="A &amp; B | Disco Games"'));
assert.ok(changed.includes('name="twitter:description" content="Try &quot;A &amp; B&quot; today."'));
assert.equal(changed.split('</head>')[1], fixture.split('</head>')[1]);
assert.equal(applyMetadata(changed, metadata), changed, 'Metadata generation must be idempotent');
assert.throws(() => applyMetadata(fixture.replace('<title>Old</title>', ''), metadata), /title/);
assert.throws(() => validateMetadataConfig(['/a', '/b'], {'/a':metadata, '/b':metadata}), /duplicate/i);
assert.throws(() => validateMetadataConfig(['/a', '/b'], {'/a':metadata}), /missing/i);
assert.throws(() => validateMetadataConfig(['/a'], {'/a':metadata, '/b':metadata}), /obsolete/i);
console.log('Unique metadata and escaping regression checks passed.');

const routing = JSON.parse(read('vercel.json'));
const pairs = landingPairs(source);
for (const pair of pairs) {
  const rewrite = (routing.rewrites || []).find(rule => rule.source === pair.play);
  const playFile = rewrite ? rewrite.destination.slice(1) + '.html' : pair.play.slice(1) + '/index.html';
  validateLandingPair(pair, read(pair.primary.slice(1) + '.html'), read(playFile), paths, routing.redirects);
}
const pair = {id:'test', primary:'/test', play:'/play/test'};
const landingFixture = '<head><title>Test</title><link rel="canonical" href="' + SITE + '/test"><meta name="description" content="Test"></head><body><a href="/play/test">Play</a></body>';
const playFixture = '<head><meta name="robots" content="noindex,follow"></head><body>Game</body>';
validateLandingPair(pair, landingFixture, playFixture, ['/test']);
assert.throws(() => validateLandingPair(pair, landingFixture, playFixture, ['/test','/play/test']), /routing policy/);
assert.throws(() => validateLandingPair(pair, landingFixture.replace('href="/play/test"', 'href="/"'), playFixture, ['/test']), /direct play link/);
assert.throws(() => validateLandingPair(pair, landingFixture, playFixture.replace('noindex,follow','index,follow'), ['/test']), /noindex/);
assert.throws(() => validateLandingPair(pair, landingFixture, playFixture.replace('</head>', '<link rel="canonical" href="' + SITE + '/play/test"></head>'), ['/test']), /canonical/);
console.log('Verified ' + pairs.length + ' information/gameplay pairs, including generated playoff pages.');

const share = await checkShareCards();
assert.equal(share.pages, paths.length + pairs.length);
assert.equal(share.images, paths.length);
const socialPages = sharePlan();
for (const pair of pairs) {
  const landingPage = socialPages.find(p => p.path === pair.primary);
  const playPage = socialPages.find(p => p.path === pair.play);
  assert.equal(landingPage.image, playPage.image);
  assert.equal(playPage.primary, pair.primary);
}
const social = applySocial(fixture, {...metadata, path:'/play/test', image:'share/test.png', alt:'Test', lang:'en'});
assert.ok(social.includes('property="og:url" content="' + SITE + '/play/test"'));
assert.ok(social.includes('property="og:image" content="' + SITE + '/share/test.png"'));
assert.equal(social.match(/property="og:title"/g).length, 1);
assert.equal(social.split('</head>')[1], fixture.split('</head>')[1]);
assert.equal(applySocial(social, {...metadata, path:'/play/test', image:'share/test.png', alt:'Test', lang:'en'}), social);
console.log('Verified ' + share.pages + ' social metadata sets and ' + share.images + ' unique 1200×630 PNGs.');

assert.ok(typeof routing.buildCommand === 'string' && routing.buildCommand.length <= 256, 'Vercel buildCommand exceeds 256 characters');

assert.equal(checkStructuredData(), paths.length);
const schemaPages = schemaPlan();
assert.deepEqual(schemaPages.map(p => p.path).sort(), paths);
const homeSchema = structuredData(schemaPages.find(p => p.path === '/'));
assert.deepEqual(homeSchema['@graph'].map(n => n['@type']), ['Organization','WebSite','WebPage']);
assert.equal(homeSchema['@graph'][1].name,'Disco Games');
assert.equal(homeSchema['@graph'][1].alternateName,'disco.games');
assert.equal(homeSchema['@graph'][2].name,homepageMeta.title);
assert.equal(homeSchema['@graph'][2].description,homepageMeta.description);
for (const page of schemaPages.filter(p => p.path !== '/')) {
  const data = structuredData(page);
  const game = data['@graph'].find(n => Array.isArray(n['@type']) && n['@type'].includes('VideoGame'));
  assert.ok(game['@type'].includes('WebApplication'));
  assert.equal(game.url, SITE + page.play);
  assert.equal(game.mainEntityOfPage['@id'], SITE + page.path + '#webpage');
  assert.equal(game.inLanguage, page.lang);
  assert.equal(game.isAccessibleForFree, true);
  assert.equal(game.image, SITE + '/' + page.image);
  assert.ok(!('aggregateRating' in game) && !('review' in game));
}
assert.equal(schemaPages.find(p => p.path === '/play/mumla').lang, 'sv');
assert.equal(schemaPages.find(p => p.path === '/play/mumla-eng').lang, 'en');
assert.equal(schemaPages.find(p => p.path === '/careers').play, '/play/careers');
const oldSchema = '<head><script type="application/ld+json">{"old":true}</script><script src="/theme.js"></script></head><body>Game</body>';
const replacement = {'@context':'https://schema.org',name:'A & B </script>'};
const schemaHtml = applyStructuredData(oldSchema, replacement);
assert.equal(schemaHtml.match(/type="application\/ld\+json"/g).length, 1);
assert.ok(schemaHtml.includes('\\u003c/script\\u003e'));
assert.ok(schemaHtml.includes('<script src="/theme.js"></script>'));
assert.equal(schemaHtml.split('</head>')[1], oldSchema.split('</head>')[1]);
assert.equal(applyStructuredData(schemaHtml, replacement), schemaHtml);
console.log('Verified JSON-LD coverage, game identities, language, image links, escaping and idempotence.');

assert.equal(checkGuides(), paths.length - 1);
const guidePages = sharePlan().filter(p => p.path === p.primary && p.path !== '/');
const guideConfig = JSON.parse(read('seo/guides.json'));
validateGuides(guidePages, guideConfig);
const guidePage = guidePages.find(p=>p.path==='/play/sudoku');
const guideFixture = '<head><title>Test</title></head><body><main>Original game</main><dialog id="sudoku-settings"><div class="quiz-settings-content"><label>Existing settings</label></div><footer>Close</footer></dialog></body>';
const guideHtml = applyGuide(guideFixture, guidePage, guideConfig[guidePage.path], guidePages);
assert.ok(guideHtml.includes('<main>Original game</main>'));
assert.ok(guideHtml.includes('<label>Existing settings</label>'));
assert.ok(guideHtml.includes('<details class="disco-game-guide">'));
assert.equal(applyGuide(guideHtml, guidePage, guideConfig[guidePage.path], guidePages), guideHtml);
assert.throws(() => applyGuide(guideFixture.replace('id="sudoku-settings"','id="other"'), guidePage, guideConfig[guidePage.path], guidePages), /slot/);
console.log('Verified unique game descriptions, instructions, tips and related canonical links.');

const { checkStaticHome } = await import("./build-static-home.mjs");
const staticHome = checkStaticHome();
assert.ok(staticHome.initialPlayLinks > 0);
assert.equal(staticHome.links, paths.length - 1);
console.log("Verified prerendered guest homepage and complete no-JS catalogue.");

const {checkCategories, categoryPlan, libraryPlan, checkLibrary} = await import('./build-seo-categories.mjs');
const categoryPages = categoryPlan();
const {informationPlan,checkInformation} = await import('./build-seo-information.mjs');
assert.equal(checkInformation(), informationPlan().length);
const categoryOnlyPaths = structurePaths.filter(p=>p.startsWith('/games/'));
assert.equal(checkCategories(), categoryOnlyPaths.length);
assert.deepEqual(categoryPages.map(p => p.path).sort(), categoryOnlyPaths);
assert.deepEqual([...new Set(categoryPages.flatMap(p => p.items.map(g => g.primary)))].sort(), paths.filter(p => p !== '/' && p !== '/play/mumla-eng'));
const combinedMetadata = {...readMetadata(), ...Object.fromEntries([libraryPlan(),...categoryPages,...informationPlan()].map(p => [p.path, {title:p.title,description:p.description}]))};
validateMetadataConfig(allPaths, combinedMetadata);
console.log('Verified all ' + allPaths.length + ' canonical sitemap URLs including ' + categoryOnlyPaths.length + ' category pages, complete library and information pages.');

const {checkInternalLinks, anchorPaths, distances} = await import('./check-internal-links.mjs');
const links = checkInternalLinks();
assert.equal(links.reachable, allPaths.length);
assert.equal(links.backlinks, paths.length-1);
assert.equal(links.related, (paths.length-1)*2);
assert.ok(links.maxDepth<=2);
assert.deepEqual(anchorPaths('<a href="/careers">Career</a><a href="/#games">Hash</a><a href="https://other.example/">External</a><noscript><a href="/hidden">Fallback</a></noscript><dialog><a href="/flags">Flag</a></dialog>','/',{visibleOnly:true}), ['/careers']);
assert.equal(distances(new Map([['/',new Set(['/games/sport'])],['/games/sport',new Set(['/careers'])]])).get('/careers'),2);
console.log('Verified internal links: '+links.reachable+' canonical URLs within '+links.maxDepth+' clicks, '+links.backlinks+' category backlinks and '+links.related+' related game links.');

const libraryCheck = checkLibrary();
assert.equal(libraryCheck.games, staticHome.games);
console.log('Verified complete searchable library: '+libraryCheck.games+' games, '+libraryCheck.links+' unique game and guide links; real search queries passed.');

assert.ok(/^Sitemap:\s*https:\/\/www\.disco\.games\/sitemap\.xml\s*$/mi.test(read('robots.txt')), 'Missing canonical sitemap declaration');
assert.ok(!/^Disallow:\s*\/\s*$/mi.test(read('robots.txt')), 'robots.txt blocks entire site');
for (const [path,lang] of [['/play/mumla','sv'],['/play/mumla-eng','en']]) {
  const page = read(path.slice(1)+'/index.html');
  assert.ok(page.includes('lang="'+lang+'"'),path);
  for (const [code,target] of [['sv','/play/mumla'],['en','/play/mumla-eng']]) {
    assert.ok(page.includes('hreflang="'+code+'" href="'+SITE+target+'"'),path+' hreflang '+code);
  }
}
assert.match(read('404.html'), /<meta name="robots" content="noindex">/);
console.log('Verified robots sitemap declaration, reciprocal Mumla hreflang, and 404 noindex.');
