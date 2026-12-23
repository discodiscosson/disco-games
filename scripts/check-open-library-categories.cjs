const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
function checkOpenCategories(source, catalogue) {
  const {games, categories} = new Function(catalogue+'\nreturn {games,categories};')();
  const nodes = new Map();
  let focused = '', scrolled = '';
  const listeners = {};
  const document = {addEventListener:(type,fn)=>{listeners[type]=fn;}};
  const root = {querySelector(selector) {
    if (!nodes.has(selector)) nodes.set(selector,{hidden:false,textContent:'',querySelector:()=>null,setAttribute(){},focus(){focused=selector;},scrollIntoView(){scrolled=selector;}});
    return nodes.get(selector);
  }};
  const results = root.querySelector('[data-library-results]');
  const api = new Function('games','categories','graphic','escapeRankingText','homeDescription','homePaint','gameSearchRank','document',
    source+
    '\nlibraryGameData=(game,state)=>({tried:false,untried:false,ratio:null,status:"",score:null});'+
    '\nlibraryProgressText=()=>"";libraryDaily=()=>{};return {renderLibrary,setState:s=>libraryState=s};'
  )(games,categories,()=>'<svg></svg>',s=>s,g=>g.description,(node,html)=>{node.innerHTML=html;},()=>0,document);
  const state = {root,route:{},words:[],sort:'default',expandedCategories:new Set(),notPlayed:false,dailyOnly:false};
  const cards = markup => [...markup.matchAll(/data-library-game="([^"]+)"/g)].map(m=>m[1]);
  const expected = category => games.filter(g=>g.category===category).map(g=>g.id);
  api.setState(state);
  api.renderLibrary(state);
  assert.deepEqual([...results.innerHTML.matchAll(/id="library-heading-([^"]+)"/g)].map(m=>m[1]),['sport','geography','logic']);
  // Use real section markup and card IDs; card bodies contain no nested progress in this fixture.
  const allCards=cards(results.innerHTML);
  assert.deepEqual(allCards,[...expected('sport').slice(0,4),...expected('geography').slice(0,4),...expected('logic').slice(0,4)]);
  assert.equal(expected('logic').length,14);
  assert.equal(new Set(allCards).size,allCards.length);
  assert.deepEqual([...results.innerHTML.matchAll(/class="library-category-row home-([^"]+)"/g)].map(m=>m[1]),['words','history','entertainment','science']);
  assert.equal(root.querySelector('.library-daily-box').hidden,false);
  assert.equal(root.querySelector('.library-weekly-box').hidden,false);
  const click = id => listeners.click({target:{closest:()=>({dataset:{libraryMore:id},hasAttribute:k=>k==='data-library-more'})}});
  const open = ['sport','geography','logic'];
  const expectedVisible=()=>open.flatMap(id=>state.expandedCategories.has(id)?expected(id):expected(id).slice(0,4));
  for (const id of open) {
    assert.ok(results.innerHTML.includes('aria-expanded="false" data-library-more="'+id+'"'));
    assert.ok(results.innerHTML.includes('Show '+(expected(id).length-4)+' more '+id+' games'));
    click(id);
    assert.deepEqual(cards(results.innerHTML),expectedVisible());
    assert.equal(focused,'#library-grid-'+id+' a:nth-child(5)');
    assert.ok(results.innerHTML.includes('aria-expanded="true" data-library-more="'+id+'"'));
    click(id);
    assert.deepEqual(cards(results.innerHTML),expectedVisible());
    assert.equal(focused,'[data-library-more="'+id+'"]');
    assert.equal(scrolled,focused);
  }
  click('sport');click('logic');
  assert.deepEqual(cards(results.innerHTML),expectedVisible());
  assert.equal(state.expandedCategories.has('geography'),false);
  api.renderLibrary(state);assert.deepEqual(cards(results.innerHTML),expectedVisible());
  click('invalid');assert.deepEqual(cards(results.innerHTML),expectedVisible());
  click('sport');click('logic');assert.deepEqual(cards(results.innerHTML),allCards);
  state.route={category:categories.find(c=>c.id==='logic')};api.renderLibrary(state);
  assert.deepEqual(cards(results.innerHTML),expected('logic'));
  assert.doesNotMatch(results.innerHTML,/library-category-row/);
  assert.equal(root.querySelector('.library-daily-box').hidden,true);
  assert.equal(root.querySelector('.library-weekly-box').hidden,true);
  state.route={};state.sort='alphabetical';api.renderLibrary(state);
  assert.deepEqual(cards(results.innerHTML),[...games].sort((a,b)=>a.name.localeCompare(b.name,'en')).map(g=>g.id));
  return 'Category previews PASS: four cards each, independent expand/collapse, focus, refresh persistence, full Logic filter and alphabetical view';
}
const root=path.join(__dirname,'..');
console.log(checkOpenCategories(...['mobile-shell/games-library.js','mobile-shell/catalog.js'].map(p=>fs.readFileSync(path.join(root,p),'utf8'))));
