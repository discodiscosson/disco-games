import { playAtlas } from '../shared/atlas-game.js?v=2';

function normalize(text) {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'')
    .replace(/&/g,' and ').replace(/[’']/g,'').replace(/[^a-z0-9]+/g,' ').trim();
}

function suggestions(options) {
  const index = options.map(({label, aliases}) => ({label, keys:[label,...aliases].map(normalize)}));
  return value => {
    const q = normalize(value);
    if (!q) return [];
    function rank(key) {
      if (key.startsWith(q)) return 0;
      if (key.includes(' '+q)) return 1;
      return key.replaceAll(' ','').includes(q.replaceAll(' ','')) ? 2 : 3;
    }
    return index.map(o => [o.label, Math.min(...o.keys.map(rank))])
      .filter(([,score]) => score<3)
      .sort(([a,x],[b,y]) => x-y || a.localeCompare(b,'en')).map(([label]) => label);
  };
}

function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}

function crate(host, card, result) {
  const albums = result?.albums ?? card.tile;
  if (!result) document.getElementById('genre').textContent = card.genres.join(' · ');
  host.setAttribute('aria-label','Studio albums by release year');
  host.replaceChildren();
  host.scrollTop = 0;
  if (!albums.length) {
    host.append(el('p','No verified studio albums. EPs are excluded.','no-records'));
    return;
  }
  const rack = el('div',null,'rack');
  host.append(rack);
  let count = result ? albums.length : Math.min(4,albums.length);
  const more = el('button','+ Another album','another');
  function paint() {
    const sleeves = albums.slice(0,count).map(({title,year}) => {
      const sleeve = el('div',null,'sleeve');
      sleeve.append(el('strong',String(year)),el('span',title));
      return sleeve;
    });
    rack.classList.toggle('long',count>5); rack.replaceChildren(...sleeves);
    if (count<albums.length) rack.append(more);
  }
  more.onclick = () => {
    count++;
    paint();
    host.scrollTop = host.scrollHeight;
  };
  paint();
}

playAtlas({
  title:'Guess the Artist', size:293, noun:'Artist', rpc:'ar_crate',
  placeholder:'Artist name…', suggestions, drawMap:crate, loadMap:() => {},
  selection:{initial:'All', parameter:'p_filter', key:'disco.artist.genre.', complete:'Choose another genre to keep playing.'},
  clues:{country:{label:'+ Country', show:card => card.country}},
  describe(data, card, byId) {
    byId('location').textContent = [card.country,...card.genres].join(' · ');
  }
});
