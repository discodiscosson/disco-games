import { playAtlas } from '../shared/atlas-game.js?v=1';
import { countrySuggestions } from './answers.js?v=1';
import { drawMap, loadMap } from './map.js?v=atlas1';

playAtlas({
  title: 'Countries', size: 197, noun: 'Country', rpc: 'countries_atlas',
  suggestions: countrySuggestions, drawMap, loadMap,
  describe(data, card, byId) {
    const counts = data.filters[card.continent];
    byId('location').textContent = 'Capital · ' + data.capital + '   ·   ' +
      card.continent + ' ' + counts.completed + '/' + counts.total;
    byId('flag').src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(data.flag);
  }
});
