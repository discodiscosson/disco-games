import { playAtlas } from '../shared/atlas-game.js?v=2';
import { drawMap, loadMap, palette, partyName, swatch } from './map.js?v=1';
import { svg } from '../us-states/map.js?v=2';

const normalize = text => text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
  .replace(/[’']/g,'').replace(/[^a-z0-9]+/g,' ').trim();

function suggestions(options) {
  const index = options.map(({label,search}) => ({
    label, terms:normalize(search + (label.startsWith('1788') ? ' 1789' : '')).split(' ')
  }));
  return value => {
    const words = normalize(value).split(' ');
    return index.filter(o => words.every(w => o.terms.some(term => term.startsWith(w)))).map(o => o.label);
  };
}

function timeline(data) {
  const host = document.getElementById('timeline');
  if (data.timeline.length!==60 || data.timeline.filter(Boolean).length!==data.completed) throw Error('Invalid timeline');
  host.setAttribute('aria-label',data.completed+' of 60 elections found');
  host.replaceChildren(...data.timeline.map(found => {
    const mark = document.createElement('span');
    mark.classList.toggle('found',found);
    return mark;
  }));
}

function describe(data, card, byId) {
  const winner = data.candidates[data.winner][0];
  const house = ['1800','1824'].includes(data.answer);
  byId('location').textContent = (house ? 'Elected by the House · ' : 'Winner · ') +
    winner + ' · ' + card.states + ' voting states' + (card.doubleVote ? ' · Two votes per elector' : '');
  const total = data.candidates.reduce((sum,c) => sum+c[2],0);
  const bar = svg('svg',{viewBox:'0 0 '+total+' 1',preserveAspectRatio:'none',width:'100%',height:16});
  let x=0;
  const rows = data.candidates.map(([name,party,count],i) => {
    const color = palette(card.parties,i);
    bar.append(svg('rect',{x,width:count,height:1,fill:color}));
    x+=count;
    const row = document.createElement('div');
    const label = document.createElement('span');
    label.textContent = name + ' · ' + partyName(party);
    const votes = document.createElement('strong');
    votes.textContent = count;
    row.append(swatch(color),label,votes);
    return row;
  });
  byId('vote-bar').replaceChildren(bar);
  byId('candidates').replaceChildren(...rows);
}

playAtlas({
  title:'US Elections', size:60, noun:'Election', rpc:'ue_atlas',
  placeholder:'Election year or candidate…', suggestions, drawMap, loadMap, describe,
  selection:{initial:'Modern', parameter:'p_filter', key:'disco.elections.era.', complete:'Choose another era to keep playing.'},
  onProgress:timeline,
  clues:{
    decade:{label:'+ Decade', show:card => card.decade},
    states:{label:'+ Number of states', show:card => card.states+' voting states'}
  }
});
