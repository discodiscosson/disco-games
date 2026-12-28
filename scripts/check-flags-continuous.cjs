const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
function verify(source,html,album) {
  const segment=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
  const groupKey=f=>JSON.stringify([f.category,f.continent]);
  const catalog=Array.from({length:15},(_,i)=>({id:String(i),category:'countries',continent:'Europe'}));
  const nodes=new Map();
  const byId=id=>{if(!nodes.has(id))nodes.set(id,{textContent:'',hidden:false});return nodes.get(id)};
  const round={groups:[groupKey(catalog[0])],practice:false,outcomes:[]}, completed=new Set(),missed=new Set();
  const api=new Function('catalog','groupKey','round','completed','missed','byId','groupName','current','counters',
    segment('function selectionItems()','async function loadNames(')+'\nreturn {eligible,header};'
  )(catalog,groupKey,round,completed,missed,byId,f=>f.continent,catalog[0],{streak:3});
  for(let i=0;i<15;i++){
    const next=api.eligible()[0];
    assert.equal(next.id,String(i));
    if(i===2||i===7)missed.add(next.id);else completed.add(next.id);
    round.outcomes.push({id:next.id,status:missed.has(next.id)?'wrong':'correct'});
    if(i===10){api.header();assert.equal(byId('position').textContent,'9 / 15 collected');}
  }
  assert.equal(round.outcomes.length,15);
  assert.deepEqual(api.eligible().map(f=>f.id),['2','7']);
  round.outcomes.push({id:'2',status:'wrong'});
  assert.deepEqual(api.eligible().map(f=>f.id),['7']);
  completed.add('7');missed.delete('7');
  assert.deepEqual(api.eligible().map(f=>f.id),['2']);
  completed.add('2');missed.delete('2');
  assert.equal(api.eligible().length,0);
  round.practice=true;completed.delete('2');missed.add('2');
  assert.deepEqual(api.eligible().map(f=>f.id),['2']);
  api.header();assert.equal(byId('position').textContent,'1 remaining');
  assert.doesNotMatch(source,/round\.limit|Math\.min\(10,eligible\.length\)|function showFilters/);
  const old={groups:[groupKey(catalog[0])],practice:false,outcomes:round.outcomes.slice(0,9),limit:10,turn:{id:'10',token:'old'}};
  const restore=new Function('catalog','groupKey','localStorage','storageKey','live','account', 'let round;\n'+segment('function restore()','function showAlbum()')+'\nrestore();return round;')(catalog,groupKey,{getItem:()=>JSON.stringify(old)},()=>'',true,{id:'fixture'});
  assert.equal(restore.limit,undefined);assert.equal(restore.turn.token,'old');assert.equal(restore.outcomes.length,9);
  const settings=html.slice(html.indexOf('<dialog id="filters"'),html.indexOf('<dialog id="guest-check"'));
  assert.doesNotMatch(settings,/Leaderboard|filter-groups|quiz-filter-disclosure|reset-filters/);
  assert.match(settings,/Show answers/);assert.match(settings,/Use free flag/);
  assert.match(source,/byId\('apply-filters'\)\.onclick = \(\) => filterDialog\.close\(\);/);
  assert.match(album,/Play country flags/);assert.doesNotMatch(album,/Math\.min\(10/);
  return 'PASS: 15 questions, recycled misses, no duplicate immediate miss when alternatives exist, exhausted selection, legacy resume, simplified settings';
}
const root=path.join(__dirname,'..');
console.log(verify(...['play/flag-quiz/game.js','play/flags/index.html','play/flag-quiz/album.js'].map(p=>fs.readFileSync(path.join(root,p),'utf8'))));