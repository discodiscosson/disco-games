const view = document.getElementById('view');
const navLinks = document.querySelectorAll('[data-nav]');
// Add future releases to this ordered list. Cards inherit their category colour.
const featuredGames = ['cities', 'flag', 'what', 'va', 'football-stadiums', 'countries', 'football-kits', 'movie', 'elements', 'war', 'us-states', 'elections']
  .map(id => games.find(game => game.id === id)).filter(Boolean);
// Update the spotlight here when a game launches.
const homeFeaturedGame = { id: 'cities' };

function graphic(id, className) {
  return `<svg class="${className}" aria-hidden="true"><use href="/mobile-shell/stickers.svg?v=dailyflags1#${id}"></use></svg>`;
}

function gameList(items, scrollable = false) {
  return `<ul class="game-list"${scrollable ? ' tabindex="0" aria-labelledby="all-games"' : ''}>${items.map(game => `
    <li><a class="game-card ${game.category}" href="${game.url}">
      <span class="game-art">${graphic(game.art, 'sticker')}</span>
      <span class="game-copy"><strong>${game.name}</strong><span>${game.description}</span></span>
      <span class="chevron">${graphic('arrow', 'icon')}</span>
    </a></li>`).join('')}</ul>`;
}

function informationPage(route) {
  const back = `<a class="back" href="#home">${graphic('arrow', 'icon')} Home</a>`;
  if (route === 'about') return `${back}
    <h1>About Disco Games</h1>
    <div class="empty"><p>Disco Games is an independent collection of free trivia, sports and word games.
      Made for curious minds and a little friendly competition. Play right in your browser. No downloads, no ads, just games.</p>
      <p><a class="inline-link" href="/games">Browse all games</a></p></div>`;
  if (route === 'contact') return `${back}
    <h1>Contact</h1>
    <div class="empty">
      <p>Questions, feedback or found a bug? We'd love to hear from you.</p>
      <p><strong>Email:</strong> info@disco.games</p>
    </div>`;
  return `${back}<h1>Frequently asked questions</h1>
    <div class="empty">
      <details><summary>Are the games free?</summary><p>Yes. Our games are free to play in your browser.</p></details>
      <details><summary>Do I need an account?</summary><p>You can play as a guest. An existing Google account lets you see saved progress and join the leaderboards.</p></details>
      <details><summary>Which devices and browsers work?</summary><p>Use a current browser on your phone, tablet or computer. There is nothing to install.</p></details>
      <details><summary>What happens to my data?</summary><p>See our <a class="inline-link" href="/privacy">Privacy policy</a> or open <a class="inline-link" href="#profile">Profile</a> for account management.</p></details>
      <details><summary>How can I contact you?</summary><p><a class="inline-link" href="#contact">Contact Disco Games</a></p></details>
    </div>`;
}

function googleSignInPage() {
  const connecting = !shellAuth.error && !shellAuth.notice &&
    (shellAuth.loading || shellAuth.busy ||
      new URL(location.href).searchParams.get('guest-sign-in') === '1');
  return `<h1>Sign in with Google</h1>
    <section class="profile-identity" aria-busy="${connecting}">
      <p role="status">${connecting ? 'Connecting to Google…' : 'Google sign-in did not start or was interrupted.'}</p>
      ${connecting ? '' : '<a class="profile-button google-button" href="/#profile">Open Profile to try again</a>'}
      <a class="inline-link" href="${guestReturnPath() || '/'}">Back to Games</a>
    </section>`;
}

function render() {
  // The skip link moves focus inside the current view without changing views.
  if (location.hash === '#view') return;
  if (location.hash === '#leaderboards') history.replaceState(null, '', '#rankings');
  // Home uses the clean root URL; preserve any OAuth query parameters.
  if (location.origin === 'https://www.disco.games' && location.pathname === '/' && location.hash === '#home') {
    history.replaceState(null, '', '/' + location.search);
  }
  if (location.hash === '#rankings/mumla-eng') history.replaceState(null,'','#rankings/mumla');
  const categoryPage = document.body.dataset.libraryCategoryPage;
  const indexPage = document.body.hasAttribute('data-library-index-page');
  const rawRoute = location.hash.slice(1);
  const route = rawRoute || (categoryPage ? 'games/' + categoryPage : indexPage ? 'games' : '');
  const [categoryId, filter] = route.split('/');
  const library = libraryRoute(route);
  // A real category URL stays canonical. Hashes may narrow its subcategory;
  // other app views still belong on the root shell, including old bookmarks.
  if (categoryPage && library?.category?.id !== categoryPage) {
    location.replace('/' + location.search + location.hash);
    return;
  }
  if (indexPage && (!library || library.category)) {
    const target = library?.category
      ? categoryPageHref(library.category.id) + location.search + (library.tag ? library.hash : '')
      : '/' + location.search + location.hash;
    location.replace(target);
    return;
  }
  if (indexPage && rawRoute) history.replaceState(null, '', '/games' + location.search);
  else if (library && location.hash !== library.hash && !((categoryPage || indexPage) && !rawRoute)) history.replaceState(null, '', library.hash);
  let active = 'home';
  let title = 'Home';
  let markup;
  if (library) {
    active = 'games';
    title = 'Games';
    if (!view.querySelector('.games-library')) markup = libraryMarkup();
  } else if (route === 'rankings' || route === 'friends' || route === 'rankings/overall/week' ||
      (categoryId === 'rankings' && route === 'rankings/' + filter && Object.hasOwn(leaderboardSources, filter) &&
        (filter === 'overall' || games.some(game => game.id === filter)))) {
    rankingGame = filter || 'overall';
    active = 'rankings';
    title = 'Leaderboards';
    markup = rankingsPage(games, graphic);
  } else if (categoryId === 'player' && /^[0-9a-f]{32}$/.test(filter || '') && route === 'player/' + filter) {
    active = 'rankings';
    title = 'Player profile';
    markup = publicPlayerPage(filter);
  } else if (route === 'google-sign-in') {
    title = 'Sign in with Google';
    markup = googleSignInPage();
  } else if (route === 'settings') {
    title = 'Settings';
    markup = settingsPage();
  } else if (route === 'profile') {
    active = route;
    title = 'Profile';
    markup = profilePage(graphic);
  } else if (route === 'about' || route === 'faq' || route === 'contact') {
    title = route === 'about' ? 'About' : route === 'contact' ? 'Contact' : 'FAQ';
    markup = informationPage(route);
  } else {
    const kind = homeViewKind();
    // Keep the prerendered public homepage while authentication is resolved.
    // Other routes (including OAuth returns) keep their existing behavior.
    if (kind === 'loading' && (!route || route === 'home') && view.querySelector('[data-static-home]')) return;
    markup = kind === 'registered' ? home() : kind === 'guest' ? guestHomeMarkup()
      : '<p class="guest-home-loading" data-home-kind="loading" role="status">Loading Disco Games…</p>';
  }

  // Capture before replacing the old navigation DOM; detached elements lose their scroll offset.
  const previousPickerScroll = active === 'rankings'
    ? view.querySelector('.boards-picker:not([hidden])')?.scrollLeft ?? null : null;
  document.body.classList.toggle('view-settings', route === 'settings');
  if (markup !== undefined) view.innerHTML = markup;
  updateHome();
  mountGuestHome();
  mountLibrary(library);
  if (active === 'profile' || route === 'settings') updateProfileIdentity();
  if (!categoryPage && !indexPage) document.title = `Disco Games · ${title}`;
  navLinks.forEach(link => {
    if (link.dataset.nav === active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  loadRankings(previousPickerScroll);
  loadProfileActivity();
  loadProfileProgress();
  loadPublicPlayer();
}

// Browser-only boot and event handlers (static homepage build stops here).
window.addEventListener('hashchange', () => {
  if (location.hash === '#view') return;
  render();
  const target = view.querySelector('.library-subcategories:not([hidden]) [aria-current]')
    ?? view.querySelector('.library-categories [aria-current]') ?? view;
  target.focus({ preventScroll: true });
  window.scrollTo(0, 0);
});

document.querySelector('.skip').addEventListener('click', event => {
  event.preventDefault();
  view.focus();
});

// Old production bookmarks keep their query and route, including OAuth returns.
// Preview OAuth callbacks must remain on their original allowlisted path.
if (location.origin === 'https://www.disco.games' && /^\/mobile-shell(?:\/|\/index(?:\.html)?)?$/.test(location.pathname)) {
  location.replace('/' + location.search + location.hash);
} else {
  render();
  startShellAuth();
}
