const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
function checkDiscovery(home, catalogue) {
  const games = new Function(catalogue + '\nreturn games;')();
  const storage = new Map();
  const localStorage = {getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)};
  const extract = (start,end) => home.slice(home.indexOf(start),home.indexOf(end,home.indexOf(start)));
  const make = () => new Function('localStorage',
    extract('const homeDiscoverStorage', 'function homeDailyStatus') +
    extract('function pickHomeDiscovery(', 'function homePaint(') +
    extract('function chooseHomeDiscovery(', 'function renderHomeSummary(') +
    '\nreturn {pickHomeDiscovery,readHomeDiscoverRotation,chooseHomeDiscovery};'
  )(localStorage);
  const api = make(), ids = games.map(g=>g.id);
  assert.equal(new Set(ids).size,ids.length);
  const deprioritized = new Set(['cities','flag','football-play-offs']);
  const untried = new Set(['artist','airport','war','elements']);
  for (const rng of [()=>0,()=>.999999,Math.random]) {
    let rotation={}, sequence=[], last=[];
    for (let i=0;i<Math.ceil(ids.length*3/4);i++) {
      const result = api.pickHomeDiscovery(games,deprioritized,untried,rotation,rng);
      const picks = result.picks.map(g=>g.id);
      assert.equal(picks.length,4);
      assert.equal(new Set(picks).size,4);
      assert.ok(picks.every(id=>!last.includes(id)), 'no consecutive repeats in the current catalogue');
      sequence.push(...picks);last=picks;rotation=result.rotation;
    }
    for (let i=0;i<3;i++) assert.deepEqual(sequence.slice(i*ids.length,(i+1)*ids.length).sort(),[...ids].sort());
  }
  const state = {user:{id:'test-a'},discoveryPool:{pool:games,deprioritized,untried}};
  let visited=[];
  for(let i=0;i<Math.ceil(ids.length/4);i++) {
    make().chooseHomeDiscovery(state);
    visited.push(...state.discovery.picks.map(g=>g.id));
  }
  assert.deepEqual(visited.slice(0,ids.length).sort(),[...ids].sort());
  assert.deepEqual(make().readHomeDiscoverRotation({id:'test-b'}),{});
  const expanded = api.pickHomeDiscovery([...games,{id:'new-game',category:'logic'}],new Set(),new Set(),{seen:ids,last:ids.slice(-4)},()=>0);
  assert.equal(expanded.picks[0].id,'new-game');
  const removed = api.pickHomeDiscovery(games.slice(1),new Set(),new Set(),{seen:ids,last:ids.slice(-4)},()=>0);
  assert.equal(removed.picks.length,4);
  assert.match(home,/const pool = games;/);
  assert.match(home,/const choices = games.filter\(game => !homeDailyGames.includes\(game.id\) && !libraryWeeklyGames.includes\(game.id\)\);/);
  const copy = new Function(extract('const homeDiscoveryCopy =','function homeDiscoveryCard')+'\nreturn homeDiscoveryCopy;')();
  const missing = games.filter(g=>typeof copy[g.id]!=='string'||copy[g.id].split(/\s+/).length>8);
  assert.ok(!missing.length,'Invalid copy: '+missing.map(g=>g.id).join(', '));
  return 'Discover rotation PASS: '+ids.length+' games, three complete cycles, reload persistence, account isolation, catalogue changes, no adjacent repeats';
}
console.log(checkDiscovery(fs.readFileSync(path.join(__dirname,'../mobile-shell/home.js'),'utf8'),fs.readFileSync(path.join(__dirname,'../mobile-shell/catalog.js'),'utf8')));
