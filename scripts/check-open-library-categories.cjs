const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
function checkOpenCategories(source, catalogue) {
  const {games, categories} = new Function(catalogue+'\nreturn {games,categories};')();
  const nodes = new Map();
  const root = {querySelector(selector) {
    if (!nodes.has(selector)) nodes.set(selector,{hidden:false,textContent:'',querySelector:()=>null,setAttribute(){}});
    return nodes.get(selector);
  }};
  const results = root.querySelector('[data-library-results]');
  const api = new Function('games','categories','graphic','escapeRankingText','homeDescription','homePaint','gameSearchRank',
    source.slice(0,source.indexOf('function paintLibraryRoute('))+
    '\nlibraryGameData=(game,state)=>({tried:false,untried:false,ratio:null,status:"",score:null});'+
    '\nlibraryProgressText=()=>"";libraryDaily=()=>{};return {renderLibrary};'
  )(games,categories,()=>'<svg></svg>',s=>s,g=>g.description,(node,html)=>{node.innerHTML=html;},()=>0);
  const state = {root,route:{},words:[],sort:'default',expanded:false,notPlayed:false,dailyOnly:false};
  const cards = markup => [...markup.matchAll(/data-library-game="([^"]+)"/g)].map(m=>m[1]);
  const section = id => results.innerHTML.match(new RegExp('<div class="library-grid" id="library-grid-'+id+'">([\\s\\S]*?)</div>'))?.[1]||'';
  const expected = category => games.filter(g=>g.category===category).map(g=>g.id);
  api.renderLibrary(state);
  assert.deepEqual([...results.innerHTML.matchAll(/id="library-heading-([^"]+)"/g)].map(m=>m[1]),['sport','geography','logic']);
  // Use real section markup and card IDs; card bodies contain no nested progress in this fixture.
  const allCards=cards(results.innerHTML);
  assert.deepEqual(allCards,[...expected('sport').slice(0,6),...expected('geography'),...expected('logic')]);
  assert.equal(expected('logic').length,14);
  assert.equal(new Set(allCards).size,allCards.length);
  assert.deepEqual([...results.innerHTML.matchAll(/class="library-category-row home-([^"]+)"/g)].map(m=>m[1]),['words','history','entertainment','science']);
  assert.equal(root.querySelector('.library-daily-box').hidden,false);
  assert.equal(root.querySelector('.library-weekly-box').hidden,false);
  state.expanded=true;api.renderLibrary(state);
  assert.deepEqual(cards(results.innerHTML),[...expected('sport'),...expected('geography'),...expected('logic')]);
  state.route={category:categories.find(c=>c.id==='logic')};api.renderLibrary(state);
  assert.deepEqual(cards(results.innerHTML),expected('logic'));
  assert.doesNotMatch(results.innerHTML,/library-category-row/);
  assert.equal(root.querySelector('.library-daily-box').hidden,true);
  assert.equal(root.querySelector('.library-weekly-box').hidden,true);
  state.route={};state.sort='alphabetical';api.renderLibrary(state);
  assert.deepEqual(cards(results.innerHTML),[...games].sort((a,b)=>a.name.localeCompare(b.name,'en')).map(g=>g.id));
  return 'Open categories PASS: Sport, Geography, all 14 Logic cards, no duplicate Logic category row, sport expand, Logic filter, alphabetical view';
}
const root=path.join(__dirname,'..');
console.log(checkOpenCategories(...['mobile-shell/games-library.js','mobile-shell/catalog.js'].map(p=>fs.readFileSync(path.join(root,p),'utf8'))));
