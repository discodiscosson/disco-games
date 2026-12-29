import { playAtlas } from '../shared/atlas-game.js?v=2';

function normalize(value) {
  return value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
    .replace(/[’']/g,'').replace(/[^a-z0-9]+/g,' ').trim();
}

function suggestions(options) {
  const index = options.map(({label, search}) => ({label, key:normalize(search)}));
  return value => {
    const words = normalize(value).split(' ');
    return index.filter(o => words.every(w => o.key.includes(w))).map(o => o.label);
  };
}

function element(tag, text) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  return node;
}

function participants(host, card, result) {
  if (!result) document.getElementById('century').textContent = card.century;
  const grid = element('div');
  grid.className = 'sides';
  grid.classList.toggle('compact',card.tile.some(side => side.length > 3));
  card.tile.forEach((side,i) => {
    if (i===1 && card.tile.length===2) grid.append(element('b','VS'));
    const column = element('section');
    column.append(element('h3','Side ' + String.fromCharCode(65+i)));
    for (const {name,flag} of side) {
      const row = element('div');
      const placeholder = () => element('span','–');
      if (typeof flag === 'string' && /^[a-z0-9][a-z0-9_.-]*\.(?:svg|png|gif|jpe?g|webp)$/i.test(flag)) {
        const image = element('img');
        image.alt = '';
        image.loading = 'lazy';
        image.decoding = 'async';
        image.addEventListener('error', () => image.replaceWith(placeholder()), {once:true});
        image.src = '/play/guess-the-war/flags/' + encodeURIComponent(flag);
        row.append(image);
      } else row.append(placeholder());
      row.append(document.createTextNode(name));
      column.append(row);
    }
    grid.append(column);
  });
  host.replaceChildren(grid);
  host.scrollTop = 0;
  host.setAttribute('aria-label','Participants');
}

playAtlas({
  title:'Guess the War', size:300, noun:'War', rpc:'gw_atlas',
  placeholder:'War name…', suggestions, drawMap:participants, loadMap:() => {},
  selection:{initial:'All', parameter:'p_filter', key:'disco.war.era.', complete:'Choose another era to keep playing.'},
  clues:{region:{label:'+ Region', show:card => card.region}},
  describe(data, card, byId) {
    byId('location').textContent = data.dates + ' · ' + card.region;
    byId('outcome').textContent = data.outcome;
  }
});
