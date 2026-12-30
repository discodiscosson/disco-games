// Live requests remain restricted to the canonical production route.
if (location.origin === 'https://www.disco.games' && location.pathname === '/play/airports') {
  import('./live-game.js?v=events1');
} else {
  document.getElementById('notice').textContent = 'Play Airports on Disco Games.';
  const link = document.getElementById('profile-link');
  link.href = 'https://www.disco.games/play/airports';
  link.hidden = false;
  link.textContent = 'Open Airports';
}
