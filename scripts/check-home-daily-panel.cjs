const assert = require('node:assert/strict');
const fs = require('node:fs');
const read = file=>fs.readFileSync(require('node:path').join(__dirname,'..',file),'utf8');
const home = read('mobile-shell/home.js');
const {dualDailyGames:ids,dailyDefaults:defaults,validDailySelection:valid,discoBody:body} =
  new Function('document','graphic','escapeRankingText', read('mobile-shell/catalog.js')+
    home.slice(0,home.indexOf('function home()'))+'\nreturn {dualDailyGames,dailyDefaults,validDailySelection,discoBody};')(
    {addEventListener(){}},()=>'<svg/>',String);
const registry = [...read('scripts/daily-disco/install.sql').matchAll(/^ \((\d+),'([^']+)'/gm)].map(m=>m[2]);
assert.deepEqual(ids,registry);
assert.deepEqual(defaults,['tango','zip','minesweeper','queens-star-battle','hashi','skyscrapers','akari']);
for(const bad of [null,ids.slice(0,6),ids.slice(0,8),...['mumla','daily-flags','zip',null].map(id=>[...ids.slice(0,6),id])]) assert.ok(!valid(bad));
const selection=ids.slice(2);
assert.ok(valid(selection));
const html=body('home',true,false,{minesweeper:{done:true,won:false},akari:{started:true}},
  {active:true,games:selection,normal:selection.slice(1,4),hard:selection.slice(0,3),locked:true});
assert.match(html,/3\/7 Normal/);
assert.match(html,/3\/7 Hard/);
for (const state of ['normal','hard','both','open']) assert.ok(html.includes('data-state="'+state+'"'));
assert.match(html,/Normal Not solved, Hard Solved/);
assert.match(html,/Normal In progress/);
assert.match(html,/Continue/);
assert.match(html,/killer-sudoku-daily/);
const panel=read('index.html').match(/<section class="library-daily-box home-daily-panel guest-home-daily"[\s\S]*?<\/section>/)[0];
assert.deepEqual([...panel.matchAll(/data-home-daily-game="([^"]+)"/g)].map(m=>m[1]),defaults);
assert.equal(panel.match(/home-daily-square/g).length,7);
assert.doesNotMatch(panel,/home-daily-scroll|daily-carousel/);
assert.match(panel,/href="#games\/daily"/);
console.log('Daily Disco registry, selections, modes and static guest markup PASS');
