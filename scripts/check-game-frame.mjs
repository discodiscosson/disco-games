import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const catalog = [...read('mobile-shell/catalog.js').matchAll(/id: '([^']+)'.*?url: '\/play\/([a-z0-9-]+)'/g)];
const rankings = read('mobile-shell/rankings.js');
let count = 0;
for (const [, id, dir] of catalog) {
  if (id === 'mumla') continue; // Both daily word puzzles use the Mumla layout.
  const path = /^(football|hockey|basketball)-play-offs$/.test(dir)
    ? 'play/shared/playoffs/pages/' + dir.replace('-play-offs', '') + '.html'
    : 'play/' + dir + '/index.html';
  const page = read(path);
  const header = page.match(/<(header|nav)\b[^>]*class="(?:game-header|top)"[^>]*>[\s\S]*?<\/\1>/)?.[0];
  const leaderboardLabel = id === 'va' ? 'Topplista' : 'Leaderboard';
  const linkPattern = `<a\\b[^>]*\\bgame-leaderboard\\b[^>]*>${leaderboardLabel}</a>`;
  const link = header?.match(new RegExp(linkPattern, 'g'));
  const gridPuzzle = ['sudoku','sudoku-daily','killer-sudoku','killer-sudoku-daily','queens-star-battle','tango','nonogram','zip','minesweeper','hashi','skyscrapers','akari','kakuro','discodoku','battleships','slitherlink'].includes(id);
  const quiz = !gridPuzzle && id !== 'mumla-eng' && !/play-offs$/.test(dir);
  const lastControl = new RegExp(linkPattern + (quiz
    ? String.raw`\s*<button\b[^>]*\bquiz-settings-button\b[^>]*>[\s\S]*?</button>\s*</(header|nav)>$`
    : String.raw`\s*</(header|nav)>$`));
  const kitLayout = ['football-kits','mlb-ballparks','f1','cities'].includes(id);
  const career = id === 'career';
  const airport = id === 'airport';
  const compact = airport ? page.includes('id="airport-progress"') : career ? page.includes('id="career-progress"') : kitLayout ? header?.includes('id="stadium-progress"') :
    id === 'team-colors' ? page.includes('id="team-leagues"') :
    ['football-stadiums','capitals'].includes(id) && header?.includes('id="flip"');
  const albumLayout = ['car-plates','airport','countries','us-states','elections','war','movie','artist'].includes(id) && header?.includes(airport ? 'id="airport-progress"' : 'id="plate-progress"') &&
    header.includes('id="open-settings"') && !link?.length && page.includes('href="/#rankings/'+id+'"');
  const validCompact = albumLayout || !airport && compact && header?.includes(kitLayout || career || airport || id === 'football-stadiums' ? 'id="open-filters"' : 'id="open-settings"')
    && !link?.length && !page.includes('href="/#rankings/'+id+'"') && (airport || page.includes('data-hide-answers-setting="true"')) && (!(kitLayout || career) || (!page.includes('href="/credits') && !page.includes('id="clubs"')));
  const validGridPuzzle = gridPuzzle && header && !link?.length && !page.includes('href="/#rankings/' + id + '"') &&
    page.includes('/play/shared/puzzle-frame.css?v=') && page.includes('class="puzzle-heading"') &&
    (!['queens-star-battle','tango','nonogram','zip','minesweeper','hashi','skyscrapers','akari','kakuro','discodoku','battleships','slitherlink'].includes(id) || page.includes('id="how"')) &&
    /<a\b[^>]*\bback\b[^>]*>[\s\S]*?<\/a>\s*<button\b[^>]*id="flip"[^>]*>[\s\S]*?<\/button>\s*<button\b[^>]*\bquiz-settings-button\b[^>]*id="open-settings"[^>]*>[\s\S]*?<\/button>\s*<\/(header|nav)>$/.test(header);
  if ((gridPuzzle && !validGridPuzzle) || (!gridPuzzle && !validCompact && (!header || link?.length !== 1 || !link[0].includes('href="/#rankings/' + id + '"') ||
      !lastControl.test(header)))) {
    throw Error('Unexpected game header control order: ' + path);
  }
  if (!header.includes('/#games') || !/\/play\/shared\/game-frame\.css\?v=[\w-]+"/.test(page) ||
      !page.match(/class="metrics"/)) throw Error('Missing standard game frame: ' + path);
  if (!rankings.includes(id + ': { rpc:') && !rankings.includes("'" + id + "': { rpc:")) {
    throw Error('Missing ranking source: ' + id);
  }
  for (const dialog of page.matchAll(/<dialog\b[^>]*id="filters"[^>]*>[\s\S]*?<\/dialog>/g)) {
    if (!/<button\b[^>]*id="apply-filters"[^>]*>\s*Apply\s*<\/button>/.test(dialog[0])) {
      throw Error('Filter confirmation must say Apply: ' + path);
    }
  }
  if (quiz) {
    if (!/\/play\/shared\/quiz-card\.css\?v=[\w-]+"/.test(page) ||
        !/class="[^"]*\bquiz-card\b[^"]*"/.test(page) ||
        !/class="[^"]*\bquiz-question\b[^"]*"/.test(page)) {
      throw Error('Missing shared quiz question card: ' + path);
    }
  }
  if (quiz && (!/\/play\/shared\/quiz-settings\.css\?v=[\w-]+"/.test(page) ||
      (['car-plates','airport','countries','us-states','elections','war','movie','artist'].includes(id) ? !page.includes('id="capital-result"') || !page.includes('id="capital-next"') ||
        page.includes('id="quiz-show-answers"') : !page.includes('id="quiz-show-answers"')) ||
      !page.includes(id === 'va' ? 'aria-label="Inställningar"' : 'aria-label="Settings"') || !page.includes('id="cancel-settings"'))) throw Error('Missing quiz settings: ' + path);
  count++;
}
// Both Mumla versions share layout, navigation order and a letter-only keyboard.
for (const dir of ['mumla', 'mumla-eng']) {
  const page = read('play/' + dir + '/index.html');
  const header = page.match(/<nav\b[^>]*class="game-header"[^>]*>[\s\S]*?<\/nav>/)?.[0] || '';
  const compact = /<a\b[^>]*\bback\b[^>]*href="\/#games"[^>]*><span\b[^>]*\bback-chevron\b[^>]*><\/span><\/a>\s*<button\b[^>]*id="flip"[^>]*><span>Swe<\/span><span>Eng<\/span><\/button>\s*<button\b[^>]*\bquiz-settings-button\b[^>]*id="open-settings"[^>]*>[\s\S]*?<\/button>\s*<\/nav>$/.test(header);
  const settings = page.match(/<dialog\b[^>]*id="mumla-settings"[^>]*>[\s\S]*?<\/dialog>/)?.[0] || '';
  if (!compact || /Leaderboard|mumla-language-link/.test(header) ||
      settings.includes('mumla-language-link') || !settings.includes('id="settings-dark-mode"') ||
      !page.includes('<h1>Mumla</h1>') || !page.includes('/play/mumla/mode.js?v=') ||
      !page.includes('/play/shared/puzzle-frame.css?v=') || !page.includes('class="puzzle-heading"') ||
      !page.includes('/play/mumla/game.css?v=') || page.includes('/play/shared/game-frame.css')) {
    throw Error('Mumla layout mismatch: ' + dir);
  }
  const code = read('play/' + dir + '/game.js');
  if (code.includes('1234567890') || code.includes('disco-number-row') ||
      !code.includes("['Enter', ...'ZXCVBNM', 'Backspace']") ||
      !code.includes("byId('round-description').textContent = puzzle.label")) {
    throw Error('Mumla keyboard or daily label mismatch: ' + dir);
  }
}
if (!count || count !== catalog.length - 1) throw Error('Game frame coverage mismatch');
const scripts = [
  'capitals/game.js','countries/game.js','countries/map.js','shared/atlas-game.js','us-states/map.js','elements/game.js','f1-tracks/game.js','f1-tracks/live-api.js','f1-tracks/preview.js',
  'flag-quiz/game.js','daily-flags/game.js','football-kits/game.js','football-kits/live-api.js','football-kits/preview.js','football-stadiums/game.js',
  'guess-the-airport/game.js','guess-the-airport/live-game.js','guess-the-airport/read-preview.js',
  'guess-the-artist/game.js','guess-the-career/game.js','guess-the-movie/game.js',
  'guess-the-war/game.js','mlb-ballparks/game.js','mlb-ballparks/live-api.js','mlb-ballparks/preview.js','mumla/mode.js','mumla/game.js','mumla-eng/game.js',
  'team-colors-shared/game.js','us-elections/game.js','us-elections/map.js','us-states/game.js','shared/playoffs/game.js',
  'shared/vocabulary/game.js','sudoku/game.js','killer-sudoku/cages.js','queens-star-battle/game.js','tango/game.js','nonogram/game.js','zip/game.js','minesweeper/game.js','hashi/game.js','skyscrapers/game.js','akari/game.js','kakuro/game.js','discodoku/game.js','battleships/game.js','slitherlink/game.js','car-plates/game.js','cities/game.js'
];
for (const script of scripts) {
  const result = spawnSync(process.execPath, ['--input-type=module','--check'], {input:read('play/' + script),encoding:'utf8'});
  if (result.status !== 0) throw Error('Invalid game script: ' + script + '\n' + result.stderr);
}
console.log('Verified shared game frame for ' + count + ' games and syntax for ' + scripts.length + ' scripts.');

// All typed-answer quiz keyboards have the same permanent number row.
const sharedKeyboard = read('play/shared/keyboard.js');
if (!sharedKeyboard.includes("Array.from('1234567890'") || !sharedKeyboard.includes('disco-key-row disco-number-row">') || /numberToggle|data-number-toggle|disco-number-row" hidden/.test(sharedKeyboard)) throw Error('Shared keyboard must show digits without a toggle');
const customKeys = ['elements','team-colors-shared'];
for (const dir of customKeys) {
  const code = read('play/' + dir + '/game.js');
  if (!code.includes('1234567890') || !code.includes('disco-number-row')) throw Error('Missing number row: ' + dir);
}
for (const script of scripts) {
  const source = read('play/' + script);
  const keyboardVersion = ['shared/atlas-game.js','flag-quiz/game.js','daily-flags/game.js','guess-the-airport/game.js','guess-the-airport/live-game.js','guess-the-career/game.js','football-kits/game.js','mlb-ballparks/game.js','f1-tracks/game.js','cities/game.js','car-plates/game.js'].includes(script) ? 'scrollall1' : 'alwaysdigits1';
  if (source.includes('shared/keyboard.js') && !source.includes('shared/keyboard.js?v=' + keyboardVersion)) throw Error('Stale shared keyboard import: ' + script);
}
const keyboardSyntax = spawnSync(process.execPath, ['--input-type=module','--check'], {input:sharedKeyboard,encoding:'utf8'});
if (keyboardSyntax.status !== 0) throw Error(keyboardSyntax.stderr);
console.log('Verified permanent digit row for shared and custom keyboards.');

const settingsSource = read('play/shared/quiz-settings.js');
const fakeDocument = {readyState:'complete',getElementById:()=>null};
const store = new Map();
const storage = {getItem:key=>store.get(key),setItem:(key,value)=>store.set(key,value)};
const moduleText = settingsSource.replaceAll('export function ', 'function ');
const settingsFor = pathname => new Function('location','localStorage','document', moduleText+'\nreturn {wrongAnswer};')({pathname},storage,fakeDocument);
const wrong = {status:'wrong',answer:'Example'};
if(settingsFor('/play/capitals').wrongAnswer(wrong)!=='') throw Error('Answers must be hidden by default');
store.set('disco.quiz.showAnswers.capitals','true');
if(settingsFor('/play/capitals').wrongAnswer(wrong)!=='Example' ||
   settingsFor('/play/countries').wrongAnswer(wrong)!=='' ||
   settingsFor('/play/capitals').wrongAnswer({status:'skip',answer:'Example'})!=='') throw Error('Incorrect reveal preference or skip behavior');
const stadiumPref = () => new Function('location','localStorage','document', moduleText+'\nreturn {wrongAnswer};')({pathname:'/play/football-stadiums'},storage,{...fakeDocument,querySelector:selector=>selector.includes('data-hide-answers-setting')?{}:null});
if(stadiumPref().wrongAnswer(wrong)!=='Example') throw Error('Stadiums default reveal missing');
store.set('disco.quiz.hideAnswers.football-stadiums','true');
if(stadiumPref().wrongAnswer(wrong)!=='') throw Error('Stadiums explicit opt-out ignored');
store.set('disco.quiz.hideAnswers.football-stadiums','false');
if(stadiumPref().wrongAnswer(wrong)!=='Example') throw Error('Stadiums re-enabled reveal ignored');
console.log('Verified per-game answer preference and skip protection.');

// Team Colors dropdown must live in the answer area, never inside the clue card.
for (const league of ['nba','nhl','nfl','mlb']) {
  const page=read('play/'+league+'-team-colors/index.html');
  if(!/<div id="answer-keyboard" class="answer-area disco-keyboard"><div id="suggestions"><\/div>/.test(page) ||
    /<section class="flag-card quiz-card"[^>]*>[\s\S]*?id="suggestions"[\s\S]*?<\/section>/.test(page)) {
    // The second check must only inspect the actual question section.
    const card=page.match(/<section class="flag-card quiz-card"[^>]*>[\s\S]*?<\/section>/)?.[0];
    if(!card || card.includes('id="suggestions"') || !page.includes('<div id="answer-keyboard" class="answer-area disco-keyboard"><div id="suggestions"></div>')) throw Error('Invalid Team Colors suggestion mount: '+league);
  }
}

// A wrong-answer reveal belongs in the verdict, never in the submitted-answer field.
for (const script of scripts) {
  const source = read('play/' + script);
  if (!source.includes('quiz-settings.js')) continue;
  if (/keyboard\.setAnswer\(reveal\b|value\s*=\s*reveal\b|textContent\s*=\s*['"]Correct answer['"]/.test(source)) throw Error('Wrong-answer feedback overwrites the guess: ' + script);
}
console.log('Verified split answer feedback across quiz scripts.');

// Countries keeps search results outside the map card and credits in Settings.
const countryPage = read('play/countries/index.html');
const countryCard = countryPage.match(/<section class="country-round quiz-card"[\s\S]*?<\/section>/)?.[0];
if (!countryCard || countryCard.includes('suggestion-mount') || countryCard.includes('id="selection"') ||
    !/<\/section>\s*<div class="country-answer-area">\s*<div id="suggestion-mount"><\/div>\s*<div id="keyboard"><\/div>/.test(countryPage) ||
    countryPage.slice(0, countryPage.indexOf('</main>')).includes('/credits#countries') ||
    !countryPage.includes('class="country-credits"><a href="/credits#countries">')) {
  throw Error('Countries map, suggestions or credits layout regressed');
}
if (read('play/shared/atlas-game.js').includes("byId('selection')")) throw Error('Countries references removed progress badge');
const countrySettings = countryPage.match(/<dialog id="quiz-settings"[\s\S]*?<\/dialog>/)?.[0];
if (!countrySettings || /data-filter|quiz-show-answers/.test(countrySettings) ||
    (countryPage.match(/data-filter="/g) || []).length !== 7 ||
    (countryPage.match(/href="\/#rankings\/countries"/g) || []).length !== 1 ||
    !countryPage.includes('id="comparison"') || !countryPage.includes('id="flag"')) throw Error('Countries album controls missing');
const statePage = read('play/us-states/index.html');
if (!statePage.includes('id="zoom"') || !statePage.includes('id="suggestion-mount"') ||
    statePage.includes('data-filter') || Object.keys(JSON.parse(read('play/us-states/atlas.json'))).length !== 50 ||
    !['countries','us-states'].every(dir=>read('play/'+dir+'/game.js').includes('shared/atlas-game.js?v=1'))) {
  throw Error('State atlas or shared geography controls missing');
}
const elections = read('play/us-elections/index.html');
if ((elections.match(/data-filter=/g)||[]).length!==3 || (elections.match(/data-hint=/g)||[]).length!==1 || !elections.includes('data-hint="states"') || elections.includes('data-hint="decade"') ||
    !elections.includes('id="timeline"') || !read('play/us-elections/game.js').includes('shared/atlas-game.js?v=2') ||
    !read('play/us-elections/map.js').includes('us-states/map.js?v=2')) throw Error('Election atlas controls missing');
// All filter panels start collapsed, without removing their existing controls.
for (const dir of ['football-stadiums','football-kits','guess-the-career']) {
  const page = read('play/'+(({ 'guess-the-airport': 'airports', 'flag-quiz': 'flags', 'guess-the-career': 'careers' })[dir] ?? dir)+'/index.html');
  if (!page.includes('<details class="quiz-filter-disclosure" id="quiz-filter-disclosure"><summary>Filters</summary>') ||
      !page.includes('id="reset-filters"') || !page.includes('id="apply-filters"')) {
    throw Error('Missing collapsed filter section: '+dir);
  }
  if (!read('play/'+dir+'/game.js').includes('quiz-settings.js?v='+ (dir === 'guess-the-airport' ? 'airportsurl1' : ['flag-quiz','guess-the-career'].includes(dir) ? 'shorturls1' : ['football-stadiums','football-kits'].includes(dir) ? '5' : '3'))) throw Error('Stale settings module: '+dir);
}
const flagSettings = read('play/flags/index.html').match(/<dialog\b[^>]*id="filters"[^>]*>[\s\S]*?<\/dialog>/)?.[0];
if (!flagSettings || /quiz-filter-disclosure|reset-filters|Leaderboard|filter-groups/.test(flagSettings) ||
    !flagSettings.includes('id="quiz-show-answers"') || !flagSettings.includes('id="apply-filters"') ||
    !flagSettings.includes('id="reward"') || !read('play/flag-quiz/game.js').includes('quiz-settings.js?v=shorturls1')) {
  throw Error('Flags must use album selection and simplified settings');
}
console.log('Verified collapsed filter panels and album-only Flags selection.');

// Airport settings must not duplicate progress or the standalone leaderboard.
const airportPage = read('play/airports/index.html');
const airportCard = airportPage.match(/<section class="country-round quiz-card"[^>]*>[\s\S]*?<\/section>/)?.[0];
if (!airportCard || airportCard.includes('suggestion-mount') || !airportCard.includes('id="map"') ||
    !/<\/section>\s*<div class="country-answer-area">\s*<div id="suggestion-mount"><\/div>\s*<div id="keyboard"/.test(airportPage)) {
  throw Error('Airport suggestions must be outside the runway card and above the answer');
}
if (airportPage.match(/data-filter=/g)?.length !== 8 || !airportPage.includes('data-filter="hubs"') ||
    !airportPage.includes('data-hint="letter"') || !airportPage.includes('data-hint="country"') ||
    !airportPage.includes('id="runway-list"')) throw Error('Missing airport collections, clues or result details');
const airportSettings = airportPage.match(/<dialog\b[^>]*id="quiz-settings"[^>]*>[\s\S]*?<\/dialog>/)?.[0];
if (!airportSettings || /progress-details|airport-leaderboard|airport-rank-/.test(airportSettings)) throw Error('Unexpected extra Airport settings sections');
for (const name of ['game.js','live-game.js','read-preview.js']) {
  if (/progress-details|airport-rank-|airport-leaderboard|renderLeaderboard/.test(read('play/guess-the-airport/'+name))) throw Error('Stale Airport settings handler: '+name);
}

// Exercise the shared settings transaction with fake controls and dialog events.
for (const withFilters of [false,true]) {
  const handlers = new Map();
  const control = () => ({checked:false, value:'', indeterminate:false, addEventListener(type,fn){handlers.set(this, {...handlers.get(this),[type]:fn});}});
  const emit = (target,type,event={}) => handlers.get(target)?.[type]?.(event);
  const toggle=control(), trigger=control(), apply=control(), cancel=control(), choice=control(), disclosure=control();
  const dialog=control(), doc=control(), note={textContent:'All clubs'};
  const store=new Map();
  trigger.contains=target=>target===trigger;
  dialog.querySelectorAll=()=>withFilters?[choice]:[];
  dialog.open=false; dialog.showModal=()=>{dialog.open=true;};
  dialog.close=()=>{dialog.open=false;emit(dialog,'close');};
  const ids={'quiz-show-answers':toggle,'cancel-settings':cancel,'quiz-filter-disclosure':disclosure,'filter-note':note};
  Object.assign(ids,withFilters?{filters:dialog,'open-filters':trigger,'apply-filters':apply}:{'quiz-settings':dialog,'open-settings':trigger,'close-settings':apply});
  doc.getElementById=id=>ids[id]||null;doc.readyState='complete';
  const pref=new Function('location','localStorage','document',moduleText+'\nreturn {wrongAnswer};')({pathname:'/play/test'},{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)},doc);
  function open(){dialog.showModal();emit(doc,'click',{target:trigger});}
  const event={preventDefault(){},stopImmediatePropagation(){}};
  open();toggle.checked=true;choice.checked=true;note.textContent='One club';
  if(pref.wrongAnswer(wrong)!=='' || store.size) throw Error('Settings changed before Apply');
  emit(cancel,'click');
  if(dialog.open||toggle.checked||(withFilters&&(choice.checked||note.textContent!=='All clubs'))||store.size) throw Error('Cancel did not restore settings');
  open();toggle.checked=true;emit(apply,'click',event);
  if(pref.wrongAnswer(wrong)!=='Example'||store.get('disco.quiz.showAnswers.test')!=='true') throw Error('Apply did not save settings');
  open();toggle.checked=false;emit(dialog,'cancel',event);
  if(!toggle.checked||pref.wrongAnswer(wrong)!=='Example') throw Error('Escape did not restore settings');
  if(withFilters){
    open();choice.checked=true;let stopped=false;emit(apply,'click',{stopImmediatePropagation(){stopped=true;}});
    if(stopped||!choice.checked)throw Error('Changed filters must reach original Apply handler');
    dialog.close();
  }
}
console.log('Verified transactional settings Apply, Cancel and Escape.');

// Vocabulary shortcuts: Enter follows the same null-choice path as Skip.
const vocabSource = read('play/shared/vocabulary/game.js');
const shortcutSource = vocabSource.slice(vocabSource.indexOf("document.addEventListener('keydown', event => {"), vocabSource.lastIndexOf('void run(connect);'));
let shortcut, vocabBusy=false, modalOpen=false, currentRound={};
const submitted=[];
new Function('document','submit','letters','state','with(state) { '+shortcutSource+' }')(
  {addEventListener:(_,fn)=>shortcut=fn,querySelector:()=>modalOpen?{}:null},
  i=>submitted.push(i), 'ABCDE', {get current(){return currentRound;},get busy(){return vocabBusy;}});
function vocabKey(key, extra={}) {
  let prevented=false;
  shortcut({key,preventDefault(){prevented=true;},...extra});
  return prevented;
}
if(!vocabKey('Enter')||submitted.length!==1||submitted[0]!==null) throw Error('Vocabulary Enter must skip');
if(!vocabKey('B')||submitted[1]!==1||!vocabKey('5')||submitted[2]!==4) throw Error('Vocabulary answer shortcuts changed');
vocabBusy=true; vocabKey('Enter'); vocabBusy=false; vocabKey('Enter',{repeat:true});
modalOpen=true; vocabKey('Enter'); modalOpen=false; vocabKey('Enter',{ctrlKey:true});
vocabKey('Enter',{target:{closest:()=>({})}}); currentRound=null; vocabKey('Enter');
if(submitted.length!==3) throw Error('Vocabulary shortcut bypassed input guards');
console.log('Verified vocabulary Enter skip and keyboard guards.');

const atlas = JSON.parse(read('play/guess-the-airport/airports.json')).airports;
if (new Set(atlas.map(a => a.id)).size !== 294 || atlas.length !== 294) throw Error('Unexpected airport catalog');
for (const airport of atlas) {
  const svg = read('play/guess-the-airport/atlas/' + airport.id + '.svg');
  const labels = [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map(m => m[1]);
  if (!labels.includes('N') || !labels.some(t => /^[12] km$/.test(t)) ||
      !labels.every(t => /^(N|[12] km|City centre \d+ km|\d{2}[LRC]?)$/.test(t)) ||
      !labels.some(t => /^\d{2}/.test(t)) || /<script|href=|onload=|<title|<desc/i.test(svg)) {
    throw Error('Unexpected airport map labels or content for ' + airport.id);
  }
}
// Airport URL migration: physical assets stay in the legacy directory.
const airportRoutes = JSON.parse(read('vercel.json')).redirects;
for (const source of ['/play/guess-the-airport','/play/guess-the-airport/index']) {
  if (!airportRoutes.some(r => r.source === source && r.destination === '/play/airports' && r.permanent)) throw Error('Missing airport redirect: '+source);
}
if (!read('play/guess-the-airport/game.js').includes("location.pathname === '/play/airports'") || !read('play/guess-the-airport/game.js').includes("location.origin === 'https://www.disco.games'")) throw Error('Airport route guard mismatch');

{
  const source = read('play/guess-the-airport/live-game.js');
  if (!source.includes('scrollAllSuggestions: true') || !source.includes('suggestionLimit: 3')) throw Error('Airport suggestion scrolling missing');
}
if (!read('play/guess-the-airport/game.css').includes('max-height: calc(3 * var(--frame-suggestion-row) + 2px) !important')) throw Error('Unbounded Airport suggestions');
const airportCss = read('play/guess-the-airport/game.css');
if (airportPage.includes('guess-the-career/game.css') || airportPage.includes('career-game') ||
    !airportCss.includes('minmax(110px, 1fr)') || !airportCss.includes('min-height: 110px;')) {
  throw Error('Airport runway card must retain its flexible, nonzero image area');
}


// Short game routes preserve the original game asset and preference keys.
for (const [legacy, slug, api] of [['flag-quiz','flags','api.js'],['guess-the-career','careers','read-api.js']]) {
  for (const source of ['/play/'+legacy,'/play/'+legacy+'/index','/'+legacy]) {
    const destination = source.startsWith('/play/') ? '/play/'+slug : '/'+slug;
    if (!airportRoutes.some(r => r.source === source && r.destination === destination && r.permanent)) throw Error('Missing permanent game redirect: '+source);
  }
  if (!read('play/'+legacy+'/'+api).includes("location.pathname !== '/play/"+slug+"'")) throw Error('Incorrect API route guard: '+slug);
  store.set('disco.quiz.showAnswers.'+legacy,'true');
  if (settingsFor('/play/'+slug).wrongAnswer(wrong) !== 'Example') throw Error('Lost saved reveal setting: '+slug);
}

const flagSuggestionsCode = read('play/flag-quiz/game.js');
if (!flagSuggestionsCode.includes('suggestionLimit: 3') || !flagSuggestionsCode.includes('scrollAllSuggestions: true')) throw Error('Flags must expose all matches in a three-row list');
if (!read('play/flag-quiz/game.css').includes('max-height: calc(3 * var(--frame-suggestion-row) + 2px) !important')) throw Error('Unbounded Flags suggestions');

const war = read('play/guess-the-war/index.html');
if ((war.match(/data-filter=/g)||[]).length !== 6 || (war.match(/data-hint=/g)||[]).length !== 1 ||
    !war.includes('data-hint="region"') || !war.includes('id="century"') ||
    !read('play/guess-the-war/game.js').includes('shared/atlas-game.js?v=2')) throw Error('War atlas controls missing');

const moviePage = read('play/guess-the-movie/index.html');
if ((moviePage.match(/data-filter=/g)||[]).length !== 12 || (moviePage.match(/data-hint=/g)||[]).length !== 1 ||
    !moviePage.includes('data-hint="director"') || !moviePage.includes('id="flip"') ||
    !read('play/guess-the-movie/game.js').includes('shared/atlas-game.js?v=2')) throw Error('Missing movie controls');
if (!/#map \.synopsis:not\(\[hidden\]\)\s*\{[^}]*min-height:\s*100%;[^}]*align-content:\s*center;[^}]*text-align:\s*center;/.test(read('play/guess-the-movie/game.css'))) throw Error('Movie synopsis must be centered without overriding hidden state');

const artistPage = read('play/guess-the-artist/index.html');
if ((artistPage.match(/data-filter=/g)||[]).length !== 24 || (artistPage.match(/data-hint=/g)||[]).length !== 1 ||
    !artistPage.includes('data-hint="country"') || !artistPage.includes('id="genre"') ||
    !read('play/guess-the-artist/game.js').includes('shared/atlas-game.js?v=2')) throw Error('Missing artist controls');
