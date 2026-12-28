const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
function checkCards(home,guest,css){
 const games=['queens-star-battle','tango','mumla','zip','minesweeper','hashi','skyscrapers','akari','daily-flags','killer-sudoku-daily','sudoku-daily','sudoku','killer-sudoku','nonogram','kakuro','discodoku','battleships','slitherlink'].map(id=>({id,name:id==='minesweeper'?'Minesweeper':id,url:'/play/'+id,art:id}));
 let weeklyMarkup='';
 const api=new Function('games','graphic','sessionStorage','document','progressCount','capturePaint',home.slice(0,home.indexOf('function home()'))+'\ndailyPaint=capturePaint;return {dailyBoxCards,paintWeeklyBox,dailyCompletionCheck,dailyStatusContent,dailyCard,dailyGameStatus};')(games,()=>'<svg class="sticker"></svg>',{getItem:()=>null},{addEventListener(){}},x=>x,(_,markup)=>{weeklyMarkup=markup;});
 const solved={available:true,done:true,won:true,started:true,attempts:3},lost={...solved,won:false},fresh={...solved,done:false,won:false,started:false,attempts:0};
 const daily={'queens-star-battle':solved,'queens-star-battle-hard':solved,tango:fresh,'tango-hard':fresh,mumla:solved,'mumla-eng':lost,zip:solved,'zip-hard':solved,minesweeper:lost,'minesweeper-hard':solved};
 const cards=api.dailyBoxCards({...daily,skyscrapers:solved,'skyscrapers-hard':solved,akari:solved,'akari-hard':solved,'killer-sudoku-daily':solved,'killer-sudoku-daily-hard':solved},false);
 const card=(id,markup=cards)=>markup.match(new RegExp('<a [^>]*href="/play/'+id+'"[^>]*>[\\s\\S]*?</a>'))?.[0]||'';
 for(const id of ['queens-star-battle','zip','skyscrapers','akari']){assert.match(card(id),/daily-completion-check/);assert.doesNotMatch(card(id),/<small/);assert.match(card(id),/aria-label="[^"]+, Solved"/);}
 for(const id of ['mumla','minesweeper']){assert.doesNotMatch(card(id),/daily-completion-check|<small/);assert.match(card(id),/aria-label="[^"]+, Not solved today"/);}
 assert.doesNotMatch(card('akari',api.dailyBoxCards({...daily,akari:solved,'akari-hard':fresh},false)),/daily-completion-check/);
 assert.equal(card('killer-sudoku-daily'),'');
 assert.equal(card('killer-sudoku-daily',api.dailyBoxCards({...daily,'killer-sudoku-daily':solved,'killer-sudoku-daily-hard':fresh},false)),'');
 assert.equal(api.dailyGameStatus({'killer-sudoku-daily':solved,'killer-sudoku-daily-hard':solved},false,'killer-sudoku-daily').complete,true);
 assert.equal(card('sudoku-daily',api.dailyBoxCards({...daily,'sudoku-daily':solved,'sudoku-daily-hard':solved},false)),'');
 assert.equal(api.dailyGameStatus({'sudoku-daily':solved,'sudoku-daily-hard':solved},false,'sudoku-daily').complete,true);
 assert.match(guest,/homeCarouselGames\.map\(id => guestDailyLink/);
 assert.match(card('daily-flags',api.dailyBoxCards({...daily,'daily-flags':{...solved,attempts:10}},false)),/daily-completion-check/);
 assert.match(card('daily-flags',api.dailyBoxCards({...daily,'daily-flags':{...lost,attempts:10}},false)),/Not solved today/);
 assert.match(card('daily-flags',api.dailyBoxCards({...daily,'daily-flags':{...fresh,started:true,attempts:8}},false)),/Continue/);
 assert.match(card('tango'),/<small>Play<\/small>/);
 assert.doesNotMatch(api.dailyBoxCards({},true),/daily-completion-check/);
 assert.match(card('minesweeper',api.dailyBoxCards({...daily,minesweeper:solved},false)),/daily-completion-check/);
 api.paintWeeklyBox({root:{querySelector:()=>({})},weekly:{sudoku:{status:'solved'},'sudoku-hard':{status:'solved'},nonogram:{status:'continue'},kakuro:{status:'solved'},'kakuro-hard':{status:'solved'},discodoku:{status:'solved'},'discodoku-hard':{status:'solved'},battleships:{status:'solved'},'battleships-hard':{status:'solved'},slitherlink:{status:'solved'},'slitherlink-hard':{status:'solved'}}});
 assert.match(card('sudoku',weeklyMarkup),/daily-completion-check/);assert.doesNotMatch(card('sudoku',weeklyMarkup),/<small/);assert.match(card('nonogram',weeklyMarkup),/<small>Continue<\/small>/);
 assert.match(card('kakuro',weeklyMarkup),/daily-completion-check/);assert.doesNotMatch(card('kakuro',weeklyMarkup),/<small/);
 const weeklyMarkupForBoth=weeklyMarkup;
 api.paintWeeklyBox({root:{querySelector:()=>({})},weekly:{kakuro:{status:'solved'},'kakuro-hard':{status:'continue'}}});
 assert.doesNotMatch(card('kakuro',weeklyMarkup),/daily-completion-check/);assert.match(card('kakuro',weeklyMarkup),/<small>Continue<\/small>/);
 assert.match(card('discodoku',weeklyMarkupForBoth),/daily-completion-check/);assert.doesNotMatch(card('discodoku',weeklyMarkupForBoth),/<small/);
 api.paintWeeklyBox({root:{querySelector:()=>({})},weekly:{discodoku:{status:'solved'},'discodoku-hard':{status:'continue'}}});
 assert.doesNotMatch(card('discodoku',weeklyMarkup),/daily-completion-check/);assert.match(card('discodoku',weeklyMarkup),/<small>Continue<\/small>/);
 assert.match(card('battleships',weeklyMarkupForBoth),/daily-completion-check/);assert.doesNotMatch(card('battleships',weeklyMarkupForBoth),/<small/);
 api.paintWeeklyBox({root:{querySelector:()=>({})},weekly:{battleships:{status:'solved'},'battleships-hard':{status:'continue'}}});
 assert.doesNotMatch(card('battleships',weeklyMarkup),/daily-completion-check/);assert.match(card('battleships',weeklyMarkup),/<small>Continue<\/small>/);
 assert.match(card('slitherlink',weeklyMarkupForBoth),/daily-completion-check/);assert.doesNotMatch(card('slitherlink',weeklyMarkupForBoth),/<small/);
 api.paintWeeklyBox({root:{querySelector:()=>({})},weekly:{slitherlink:{status:'solved'},'slitherlink-hard':{status:'continue'}}});
 assert.doesNotMatch(card('slitherlink',weeklyMarkup),/daily-completion-check/);assert.match(card('slitherlink',weeklyMarkup),/<small>Continue<\/small>/);
 assert.match(guest,/dailyCompletionCheck\(true\)/);assert.match(guest,/toggleAttribute\('hidden',status !== 'Solved'\)/);assert.match(guest,/label.textContent = terminal \? '' : status/);
 assert.match(css,/@media \(max-width: 480px\)\s*\{\s*\.daily-carousel-track > a \{ flex-basis: 100%; \}/);
 assert.match(css,/\.daily-completion-check\[hidden\] \{ display: none; \}/);
 assert.doesNotMatch(css,/\.daily-carousel-track > a span \{[^}]*overflow-wrap: anywhere/);
 return 'Daily/Weekly checkmarks PASS: solved, lost, partial, loading, weekly, guest markup and mobile rules';
}
const root=path.join(__dirname,'..');
console.log(checkCards(...['mobile-shell/home.js','mobile-shell/guest-home.js','mobile-shell/games-library.css'].map(p=>fs.readFileSync(path.join(root,p),'utf8'))));
