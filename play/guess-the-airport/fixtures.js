export const continents = new Map([
  ['EU', 'Europe'], ['NA', 'North America'], ['SA', 'South America'],
  ['AS', 'Asia'], ['AF', 'Africa'], ['OC', 'Oceania']
]);

const entries = [
  ['Bluehaven International', 'Bluehaven', 'BHV', 'ZBHV', 'EU'],
  ['Bayfield Airport', 'Bayfield', 'BYF', 'ZBYF', 'NA'],
  ['Bahía Azul Airport', 'Bahía Azul', 'BAZ', 'ZBAZ', 'SA'],
  ['Birchwater Airport', 'Birchwater', 'BTW', 'ZBTW', 'AS'],
  ['Baobab Coast Airport', 'Baobab Coast', 'BBC', 'ZBBC', 'AF'],
  ['Banksia Bay Airport', 'Banksia Bay', 'BBY', 'ZBBY', 'OC'],
  ['Brookmere Airport', 'Brookmere', 'BKM', 'ZBKM', 'EU'],
  ['Bramble Point Airport', 'Bramble Point', 'BPT', 'ZBPT', 'NA'],
  ['Brisa del Mar Airport', 'Brisa del Mar', 'BDM', 'ZBDM', 'SA'],
  ['Bellflower Airport', 'Bellflower', 'BFL', 'ZBFL', 'AS'],
  ['Bright Dunes Airport', 'Bright Dunes', 'BDN', 'ZBDN', 'AF'],
  ['Beacon Reach Airport', 'Beacon Reach', 'BCR', 'ZBCR', 'OC']
];

const layouts = [
  [560, 260, [[.5,.36,.78,-8],[.49,.62,.68,-8],[.45,.49,.42,47]]],
  [310, 460, [[.45,.5,.75,72],[.58,.51,.73,72],[.51,.49,.58,-15]]],
  [400, 400, [[.49,.52,.8,-28],[.51,.48,.76,42]]],
  [620, 220, [[.47,.38,.82,1],[.55,.66,.72,1]]],
  [240, 460, [[.5,.5,.86,86],[.53,.39,.45,35]]]
];

export const airports = entries.map(([name, city, iata, icao, continent], index) => ({
  id: index, name, continent, aliases: [name, city, iata, icao], layout: layouts[index % layouts.length]
}));
