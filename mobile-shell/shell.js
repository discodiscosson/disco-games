// Keep the build-generated title when returning to the homepage.
const shellHomeTitle = document.title;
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

function informationContent(route) {
  if (route === 'about') return {
    title: 'About Disco Games',
    intro: 'Free browser games for curious minds and a little friendly competition.',
    sections: [
      ['What is Disco Games?', '<p>Disco Games is an independent hobby project with free trivia, quizzes and logic puzzles. Play in your browser on a phone, tablet or computer. There are no downloads, ads or paid features.</p>'],
      ['Find your next challenge', '<p>Explore '+games.length+' games across '+categories.length+' categories, including daily and weekly puzzles. Test your knowledge of sports, geography, words, history, science and entertainment, or solve logic puzzles.</p><ul>'+categories.map(c=>'<li><a href="/games/'+c.id+'">'+escapeRankingText(c.name)+'</a></li>').join('')+'</ul><p><a href="/games">Browse all games</a></p>'],
      ['Play your way', '<p>Play as a guest where offered, or sign in with Google to access saved progress and compete on leaderboards. See the <a href="/faq">FAQ</a> for account and gameplay questions.</p>'],
      ['Independent and transparent', '<p>Disco Games is not officially affiliated with or endorsed by the brands or organisations featured in its games. See <a href="/credits">Credits &amp; Licenses</a> for sources and third-party material, and our <a href="/terms">Terms of Service</a> and <a href="/privacy">Privacy Policy</a> for more information.</p><p>Have an idea or spotted an error? <a href="/contact">Contact us</a>.</p>']
    ]
  };
  if (route === 'contact') return {
    title: 'Contact Disco Games',
    intro: 'Questions, feedback, game ideas or found a bug? Get in touch.',
    sections: [
      ['Email us', '<p><a href="mailto:info@disco.games">info@disco.games</a></p><p>Use this address for general questions, feedback, corrections and support.</p>'],
      ['Report a bug', '<p>Tell us the game name or page address, your device and browser, what happened and how to reproduce it. A screenshot can help; remove any personal information first.</p><p><a href="mailto:info@disco.games?subject=Disco%20Games%20bug%20report">Send a bug report</a></p>'],
      ['Suggest a game or correction', '<p>We welcome game ideas and corrections to quiz content. Include the relevant game and clue, and a reliable source if possible.</p><p><a href="mailto:info@disco.games?subject=Disco%20Games%20feedback">Send feedback</a></p>'],
      ['Accounts, privacy and licensing', '<p>For saved progress or account questions, check the <a href="/faq">FAQ</a>. For data requests, see the <a href="/privacy#data-controller">Privacy Policy</a>. For attribution or licensing questions, see <a href="/credits">Credits &amp; Licenses</a>. Never send passwords or verification codes.</p>']
    ]
  };
  if (route !== 'faq') throw Error('Unknown information page: '+route);
  return {
    title: 'Frequently asked questions',
    intro: 'Help with playing, accounts, saved progress and daily challenges.',
    sections: [
      ['Are the games free?', '<p>Yes. Disco Games is free to play in your browser, without advertising or paid features.</p>'],
      ['Do I need an account?', '<p>You can play as a guest where offered. Sign in with Google to access your account across devices. See <a href="/terms#accounts">account terms</a> for details.</p>'],
      ['What happens to my guest progress?', '<p>Clearing browser data, signing out or changing devices can make guest progress inaccessible. Linking a new Google identity to your guest account keeps progress; signing in to an existing Google account switches to that account instead. Separate accounts cannot be merged.</p>'],
      ['Which devices and browsers work?', '<p>Use a current browser on your phone, tablet or computer. There is nothing to install.</p>'],
      ['Where do I find daily and weekly games?', '<p>Open <a href="/games">Games</a> to find the Daily and Weekly sections, or filter by category and search for a game. Rules and schedules are described in the individual games.</p>'],
      ['How do I manage my account or data?', '<p>Open <a href="/#profile">Profile</a> for account management. See the <a href="/privacy">Privacy Policy</a> for data rights and account deletion.</p>'],
      ['How do I report a bug or suggest a game?', '<p>Visit <a href="/contact">Contact Disco Games</a> for email links and what to include in a report.</p>']
    ]
  };
}

function informationPage(route) {
  const page = informationContent(route);
  const back = '<a class="back" href="/">'+graphic('arrow','icon')+' Home</a>';
  return back+'<h1>'+escapeRankingText(page.title)+'</h1><div class="empty"><p>'+escapeRankingText(page.intro)+'</p>'+
    page.sections.map(([title,body])=>'<section><h2>'+escapeRankingText(title)+'</h2>'+body+'</section>').join('')+
    '</div>'+homeFooter();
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
        (filter === 'overall' || filter === 'daily-disco' || games.some(game => game.id === filter)))) {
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
    const initialGuest = view.querySelector('[data-static-home]');
    // The guest DOM is already the correct shared template. Activate it in place
    // instead of parsing the same HTML again after the account check.
    if (kind === 'guest' && initialGuest) {
      initialGuest.dataset.homeKind = 'guest';
      initialGuest.removeAttribute('data-static-home');
    } else markup = kind === 'registered' ? home() : kind === 'guest' ? guestHomeMarkup()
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
  if (!categoryPage && !indexPage) document.title = title === 'Home' ? shellHomeTitle : `Disco Games · ${title}`;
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
