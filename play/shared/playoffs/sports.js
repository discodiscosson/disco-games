const games = {
  '/play/football-play-offs': {
    id: 'football-play-offs', title: 'Football Play-offs', rpc: 'fpo'
  },
  '/play/hockey-play-offs': {
    id: 'hockey-play-offs', title: 'Hockey Play-offs', rpc: 'hpo'
  },
  '/play/basketball-play-offs': {
    id: 'basketball-play-offs', title: 'Basketball Play-offs', rpc: 'bpo'
  }
};

export const sport = Object.hasOwn(games, location.pathname) ? games[location.pathname] : null;
