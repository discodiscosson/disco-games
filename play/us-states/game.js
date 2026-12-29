import { playAtlas } from '../shared/atlas-game.js?v=1';
import { drawMap, loadMap } from './map.js?v=1';

const normalize = text => text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

function suggestions(options) {
  const states = options.map(({ label, code, search }) => ({
    label, code, terms: normalize(search).split(' ')
  })).sort((a,b) => a.label.localeCompare(b.label, 'en'));
  return value => {
    const words = normalize(value).split(' ');
    return states.filter(state => words.every(word => state.terms.some(term => term.startsWith(word))))
      .map(state => state.label + ' · ' + state.code);
  };
}

playAtlas({
  title: 'US States', size: 50, noun: 'State', rpc: 'us_state_atlas',
  suggestions, drawMap, loadMap,
  answer: value => value.split(' · ')[0],
  describe(data, card, byId) {
    byId('location').textContent = 'Capital · ' + data.capital + '   ·   ' + data.region;
  }
});
