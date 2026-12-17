const games = {
  '/play/football-play-offs': {
    id: 'football-play-offs', title: 'Football Play-offs', rpc: 'fpo'
  },
  '/play/hockey-play-offs': {
    id: 'hockey-play-offs', title: 'Hockey Play-offs', rpc: 'hpo'
  }
};

export const sport = Object.hasOwn(games, location.pathname) ? games[location.pathname] : null;
