const games = {
  '/play/football-play-offs': {
    id: 'football-play-offs', title: 'Football Play-offs', rpc: 'fpo',
    groups: [
      ['National teams', ['world-cup', 'european-championship', 'copa-america', 'africa-cup-of-nations']],
      ['Club competitions', ['champions-league', 'europa-league', 'conference-league']]
    ]
  },
  '/play/hockey-play-offs': {
    id: 'hockey-play-offs', title: 'Hockey Play-offs', rpc: 'hpo',
    groups: [['Club competitions', ['nhl', 'shl']], ['National teams', ['olympics', 'world-juniors']]]
  },
  '/play/basketball-play-offs': {
    id: 'basketball-play-offs', title: 'Basketball Play-offs', rpc: 'bpo',
    groups: [['Club competitions', ['nba']], ['National teams', ['olympics']]]
  }
};

export const sport = Object.hasOwn(games, location.pathname) ? games[location.pathname] : null;

const accents = {
  'world-cup': ['blue', 'geo'],
  'european-championship': ['purple', 'trophy'],
  'copa-america': ['peach', 'trophy'],
  'africa-cup-of-nations': ['yellow', 'trophy'],
  'champions-league': ['purple', 'trophy'],
  'europa-league': ['peach', 'trophy'],
  'conference-league': ['lime', 'trophy'],
  nhl: ['blue', 'hockey-play-offs'],
  shl: ['purple', 'hockey-play-offs'],
  olympics: ['blue', 'geo'],
  'world-juniors': ['pink', 'trophy'],
  nba: ['peach', 'basketball-play-offs']
};

export function tournamentStyle(id) {
  return Object.hasOwn(accents, id) ? accents[id] : ['purple', 'trophy'];
}
