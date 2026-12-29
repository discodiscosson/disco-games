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

function stage(host, card, result) {
  const cast = el('div',null,'credits');
  host.replaceChildren(cast);
  host.scrollTop = 0;
  if (result) {
    host.setAttribute('aria-label','Cast');
    for (const name of card.tile) {
      const row = el('span',name);
      if (result.shared.includes(name)) row.className='shared';
      cast.append(row);
    }
    if (result.shared.length) cast.append(el('small','Highlighted actors appear in both films.'));
    return;
  }
  const names = [...card.tile].reverse();
  const next = el('button','+ Next actor');
  const synopsis = el('p',card.synopsis,'synopsis');
  const flip = document.getElementById('flip');
  synopsis.hidden = true;
  host.append(synopsis);
  cast.append(el('strong','Starring'),next);
  function reveal() {
    next.before(el('span',names.shift()));
    next.hidden = !names.length;
  }
  for (let i=0;i<Math.min(4,card.tile.length);i++) reveal();
  next.onclick = () => {
    reveal();
    host.scrollTop = host.scrollHeight;
  };
  flip.textContent = '+ Show synopsis';
  flip.setAttribute('aria-pressed','false');
  flip.onclick = () => {
    cast.hidden = !cast.hidden;
    synopsis.hidden = !cast.hidden;
    flip.textContent = cast.hidden ? 'Show cast' : '+ Show synopsis';
    flip.setAttribute('aria-pressed',String(cast.hidden));
    host.scrollTop = 0;
  };
}

playAtlas({
  title:'Guess the Movie', size:249, noun:'Movie', rpc:'mv_stage',
  placeholder:'Movie title…', suggestions, drawMap:stage, loadMap:() => {},
  selection:{initial:'All', parameter:'p_filter', key:'disco.movie.decade.', complete:'Choose another decade to keep playing.'},
  clues:{director:{label:'+ Director', show:card => card.director}},
  describe(data, card, byId) {
    byId('location').textContent = data.year+' · Directed by '+card.director;
  }
});
