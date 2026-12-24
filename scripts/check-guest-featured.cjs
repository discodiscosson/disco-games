const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
function checkGuestFeatured(guest,home,shell,catalogue,css){
  const featuredSource=shell.slice(shell.indexOf('const featuredGames'),shell.indexOf('function graphic'));
  const renderSource=home.slice(home.indexOf('function homeDescription('),home.indexOf('function homeFeatured('))+home.slice(home.indexOf('function homeFeatured('),home.indexOf('\n}',home.indexOf('function homeFeatured('))+2);
  const markupSource=guest.slice(0,guest.indexOf('function guestHomeWeek('));
  const api=new Function('graphic','escapeRankingText','dailyCarouselMarkup','dailyCompletionCheck','weeklyBoxMarkup','libraryHref','homeFooter','homeWeekRoute','shellAuth',
    catalogue+'\n'+home.slice(0,home.indexOf('const queensHard'))+'\n'+featuredSource+'\n'+renderSource+'\n'+markupSource+'\nreturn {guestHomeMarkup,homeFeatured,homeFeaturedGame,featuredGames,homeViewKind};'
  )((id,cls)=>'<svg class="'+cls+'"><use href="#'+id+'"/></svg>',s=>s,(a,b,markup)=>'<div data-daily-fixture>'+markup+'</div>',()=>'',()=>'<section data-weekly-fixture></section>',id=>'#games/'+id,()=>'<footer></footer>','#rankings/overall/week',{user:null,loading:false});
  assert.equal(api.homeViewKind(),'guest');
  for(const game of api.featuredGames){
    api.homeFeaturedGame.id=game.id;
    const markup=api.guestHomeMarkup(), card=api.homeFeatured();
    assert.ok(markup.includes(card),'shared featured renderer');
    assert.equal((markup.match(/data-featured-game=/g)||[]).length,1);
    assert.ok(card.includes('href="'+game.url+'"'));
    assert.ok(card.includes('home-'+game.category));
    assert.ok(card.includes(game.name));
    assert.ok(markup.indexOf('guest-home-benefits')<markup.indexOf(card));
    assert.ok(markup.indexOf(card)<markup.indexOf('id="guest-home-mumla"'));
    assert.ok(!/Quick start|Jump right in|guest-home-quick/.test(markup));
    const hero=markup.slice(markup.indexOf('<section class="guest-home-hero"'),markup.indexOf('</section>'));
    assert.ok(hero.includes('<a class="guest-home-button" href="#games">Play a game</a>'));
    assert.equal((hero.match(/<a class="guest-home-button"/g)||[]).length,1);
    assert.ok(!/Play a random game|Today's Mumla|data-guest-random|data-guest-mumla/.test(hero));
    assert.ok(hero.indexOf('guest-home-hero-heading')<hero.indexOf('<h1'));
    assert.ok(hero.indexOf('<h1')<hero.indexOf('guest-home-hero-art'));
    assert.ok(hero.indexOf('guest-home-hero-art')<hero.indexOf('<p>'));
    assert.ok(markup.includes('data-weekly-fixture')&&markup.includes('guest-home-category')&&markup.includes('data-guest-week'));
  }
  const quiet=catalogue.includes('killer-sudoku-daily');
  assert.ok(quiet);
  api.featuredGames.unshift(new Function(catalogue+'\nreturn games.find(g=>g.id==="killer-sudoku-daily");')());
  api.homeFeaturedGame.id='killer-sudoku-daily';
  assert.ok(!api.guestHomeMarkup().includes('/play/killer-sudoku-daily'));
  assert.ok(!api.homeFeatured().includes('/play/killer-sudoku-daily'));
  api.homeFeaturedGame.id='unknown-fixture';
  assert.ok(api.guestHomeMarkup().includes(api.homeFeatured()));
  assert.ok(css.includes('--home-dark: var(--guest-ink)'));
  assert.ok(css.includes('.guest-home .home-featured h2'));
  assert.ok(css.includes('grid-template-columns: minmax(0, 1fr) auto'));
  assert.ok(/\.guest-home-button\s*\{[^}]*background: #fff;/.test(css));
  assert.ok(!css.includes('.guest-home-primary'));
  return 'Guest featured PASS: shared spotlight for every configured featured game, placement, fallback, no Quick start, compact hero and Games link, remaining sections unchanged';
}
const root=path.join(__dirname,'..');
console.log(checkGuestFeatured(...['mobile-shell/guest-home.js','mobile-shell/home.js','mobile-shell/shell.js','mobile-shell/catalog.js','mobile-shell/guest-home.css'].map(p=>fs.readFileSync(path.join(root,p),'utf8'))));
