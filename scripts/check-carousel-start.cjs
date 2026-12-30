const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
function checkStarts(home, catalogue, guest) {
  const games = new Function(catalogue+'\nreturn games;')();
  const storage=new Map(),sessionStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)};
  const document={activeElement:null,addEventListener(){}};
  const source=home.slice(home.indexOf('const dailyMotion'),home.indexOf("document.addEventListener('click', event => {",home.indexOf('function dailyPaint')));
  const api=new Function('document','sessionStorage','homePaint',source+'\nreturn {dailyRotate,dailySlide,dailyPaint,dailyRandomize,dailyInitialStart,carryPuzzleStarts};')(document,sessionStorage,(track,markup)=>{track.homeMarkup=markup;track.children=markup.split(',').filter(Boolean).map(href=>({getAttribute:()=>href}));});
  const daily=new Function(home.slice(0,home.indexOf('const queensHard'))+'return homeCarouselGames;')();
  assert.ok(!daily.includes('killer-sudoku-daily'));
  const weekly=new Function(home.match(/const libraryWeeklyGames = \[[^\]]+\];/)[0]+'return libraryWeeklyGames;')();
  const urls=ids=>ids.map(id=>games.find(g=>g.id===id).url);
  const make=(isWeekly=false)=>({children:[],scrollLeft:0,hasAttribute:k=>isWeekly&&k==='data-library-weekly-cards',getBoundingClientRect:()=>({left:0}),contains:()=>false,append(...cards){this.children=this.children.filter(c=>!cards.includes(c)).concat(cards);},get firstElementChild(){return this.children[0];}});
  const order=t=>t.children.map(c=>c.getAttribute('href'));
  function setup(t,ids){t.children=urls(ids).map(href=>({getAttribute:()=>href,getBoundingClientRect:()=>({left:order(t).indexOf(href)*100})}));}
  // Mock layout for freshly repainted cards, not just initial markup.
  for(const [ids,isWeekly] of [[daily,false],[weekly,true]]){
    const t=make(isWeekly);setup(t,ids);
    api.dailyRandomize(t,()=>.999999);
    assert.equal(order(t)[0],urls(ids).at(-1));
    assert.deepEqual([...order(t)].sort(),urls(ids).sort());
    const first=order(t)[0],next=make(isWeekly);setup(next,ids);
    api.dailyRandomize(next,()=>.999999);
    assert.notEqual(order(next)[0],first);
    const before=order(next);
    api.dailySlide(next,1);assert.deepEqual(order(next),[...before.slice(1),before[0]]);
    api.dailySlide(next,-1);assert.deepEqual(order(next),before);
    api.dailyRandomize(next,()=>0,true);assert.notEqual(order(next)[0],before[0]);
    const oldRoot={querySelectorAll:()=>[next]},newTrack=make(isWeekly),root={querySelectorAll:()=>[newTrack]};
    api.carryPuzzleStarts(root,oldRoot);setup(newTrack,ids);api.dailyInitialStart(newTrack);
    assert.equal(order(newTrack)[0],order(next)[0]);
  }
  // Exercise actual dailyPaint on initial load and subsequent data refreshes.
  const painter=new Function('document','sessionStorage','homePaint',source+'\nreturn {dailyPaint,dailySlide};')(document,sessionStorage,(track,markup)=>{
    track.homeMarkup=markup;track.children=markup.split('|')[0].split(',').map(href=>({getAttribute:()=>href,getBoundingClientRect:()=>({left:order(track).indexOf(href)*100})}));
  });
  const t=make(),markup=urls(daily).join(',');
  painter.dailyPaint(t,markup+'|loading');
  const start=order(t);
  painter.dailyPaint(t,markup+'|loaded');assert.deepEqual(order(t),start);
  painter.dailySlide(t,1);const after=order(t);
  painter.dailyPaint(t,markup+'|solved');assert.deepEqual(order(t),after);
  assert.match(home,/if \(event.persisted\) document.querySelectorAll\('\.daily-carousel-track'\)/);
  // The guest daily panel is a fixed grid. Only its weekly strip rotates.
  assert.match(guest,/homeDailyPanelMarkup\('guest'/);
  assert.match(guest,/dailyInitialStart\(weeklyTrack\)/);
  assert.match(home,/carryPuzzleStarts\(root, homeState\?\.root\)/);
  return 'Carousel start PASS: independent Daily/Weekly, different starts, full roster, both arrows, BFcache, auth repaint, loading and status refresh';
}
const root=path.join(__dirname,'..');
console.log(checkStarts(...['mobile-shell/home.js','mobile-shell/catalog.js','mobile-shell/guest-home.js'].map(p=>fs.readFileSync(path.join(root,p),'utf8'))));
