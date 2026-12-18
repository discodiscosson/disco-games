const view = document.getElementById('view');
const navLinks = document.querySelectorAll('[data-nav]');
const profileGear = document.querySelector('.profile-gear');
// Add future releases to this ordered list. Cards inherit their category colour.
const featuredGames = ['what', 'va', 'football-stadiums', 'countries', 'football-kits', 'movie', 'elements', 'war', 'us-states', 'elections']
  .map(id => games.find(game => game.id === id)).filter(Boolean);
const featureMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let featuredIndex = 0;
let stopFeatured = () => {};

function graphic(id, className) {
  return `<svg class="${className}" aria-hidden="true"><use href="/mobile-shell/stickers.svg?v=vocabulary1#${id}"></use></svg>`;
}

function categoryGrid() {
  return `<ul class="category-grid">${categories.map(category => `
    <li><a class="category-tile ${category.id}" href="#${category.id}">
      ${graphic(category.art, 'sticker')}<strong>${category.name}</strong>
    </a></li>`).join('')}</ul>`;
}

function gameList(items, scrollable = false) {
  return `<ul class="game-list"${scrollable ? ' tabindex="0" aria-labelledby="all-games"' : ''}>${items.map(game => `
    <li><a class="game-card ${game.category}" href="${game.url}">
      <span class="game-art">${graphic(game.art, 'sticker')}</span>
      <span class="game-copy"><strong>${game.name}</strong><span>${game.description}</span></span>
      <span class="chevron">${graphic('arrow', 'icon')}</span>
    </a></li>`).join('')}</ul>`;
}

function featuredMarkup() {
  if (!featuredGames.length) return '';
  return `<section class="feature-carousel" aria-label="New releases" aria-roledescription="carousel">
    <div class="feature-slides">
      ${featuredGames.map((game, index) => `<a class="featured ${game.category}${index === featuredIndex ? ' is-active' : ''}" href="${game.url}" aria-label="Play ${game.name}, new release" ${index === featuredIndex ? '' : 'inert aria-hidden="true"'}>
        <div class="feature-copy">
          <span class="badge">New Release</span>
          <h2>${game.name}</h2>
          <p>${game.description}</p>
          <span class="play">${graphic('play', 'icon')} Play now</span>
        </div>
        ${graphic(game.art, 'feature-art sticker')}
        ${graphic('spark', 'feature-spark')}
      </a>`).join('')}
    </div>
    ${featuredGames.length > 1 ? `<div class="feature-controls">
      <div class="feature-dots" role="group" aria-label="Choose a featured game">
        ${featuredGames.map((game, index) => `<button type="button" class="feature-dot" data-feature-index="${index}" aria-label="Show ${game.name}" aria-pressed="${index === featuredIndex}"><span></span></button>`).join('')}
      </div>
    </div>` : ''}
  </section>`;
}

function mountFeatured() {
  const carousel = view.querySelector('.feature-carousel');
  if (!carousel || featuredGames.length < 2) return;
  const slides = [...carousel.querySelectorAll('.featured')];
  const dots = [...carousel.querySelectorAll('.feature-dot')];
  let timer;
  let hovering = false;
  const controller = new AbortController();
  const options = { signal: controller.signal };
  function schedule() {
    clearTimeout(timer);
    if (featureMotion.matches || hovering || carousel.contains(document.activeElement) ||
        document.hidden || !carousel.isConnected) return;
    timer = setTimeout(() => {
      if (!featureMotion.matches && !hovering && !carousel.contains(document.activeElement) &&
          !document.hidden && carousel.isConnected) show(featuredIndex + 1);
    }, 6500);
  }
  function show(index) {
    featuredIndex = (index + slides.length) % slides.length;
    slides.forEach((slide, i) => {
      const current = i === featuredIndex;
      slide.classList.toggle('is-active', current);
      slide.inert = !current;
      if (current) slide.removeAttribute('aria-hidden');
      else slide.setAttribute('aria-hidden', 'true');
      dots[i].setAttribute('aria-pressed', String(current));
    });
    schedule();
  }
  dots.forEach((dot, i) => dot.addEventListener('click', () => show(i), options));
  carousel.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse') { hovering = true; schedule(); } }, options);
  carousel.addEventListener('pointerleave', () => { hovering = false; schedule(); }, options);
  carousel.addEventListener('focusin', schedule, options);
  carousel.addEventListener('focusout', event => {
    if (!carousel.contains(event.relatedTarget)) {
      clearTimeout(timer);
      if (!featureMotion.matches && !hovering && !document.hidden) timer = setTimeout(() => {
        if (!carousel.contains(document.activeElement) && carousel.isConnected && !document.hidden && !featureMotion.matches && !hovering) show(featuredIndex + 1);
      }, 6500);
    }
  }, options);
  document.addEventListener('visibilitychange', schedule, options);
  featureMotion.addEventListener('change', schedule, options);
  stopFeatured = () => { clearTimeout(timer); controller.abort(); };
  schedule();
}

function home() {
  return `<h1>Hi!</h1><p class="welcome">Your games are ready.</p>
    ${featuredMarkup()}
    <section class="section" aria-labelledby="choose"><h2 id="choose">Pick a category</h2>${categoryGrid()}</section>
    <section class="section" id="games" aria-labelledby="all-games"><h2 id="all-games">Popular Games</h2>${gameList(games, true)}</section>
    <footer class="profile-policy-links"><a class="inline-link" href="#about">About</a>
      <a class="inline-link" href="#faq">FAQ</a><a class="inline-link" href="/privacy">Privacy</a>
      <a class="inline-link" href="/terms">Terms</a>
      <a class="inline-link" href="/credits">Credits</a>
      <a class="inline-link" href="#contact">Contact</a></footer>`;
}

function subcategoryNavigation(category, items, selected) {
  const playableTags = new Set(items.filter(game => game.url).flatMap(game => game.tags));
  const available = category.subcategories.filter(item => playableTags.has(item.id));
  const upcoming = category.subcategories.filter(item => !item.inMore && !playableTags.has(item.id));
  const extra = category.subcategories.filter(item => item.inMore && !playableTags.has(item.id));
  const all = { id: '', name: 'All' };
  const current = selected?.id ?? '';
  const link = item => `<a href="#${category.id}${item.id ? '/' + item.id : ''}"
    ${item.id === current ? 'aria-current="page"' : ''}>${item.name}</a>`;

  return `
    <nav class="category-tabs ${category.id}" aria-label="${category.name} subcategories">
      ${[all, ...available, ...upcoming].map(link).join('')}
      ${extra.length ? `<button class="more-filters" type="button" popovertarget="more-subcategories"
        ${extra.includes(selected) ? 'data-selected' : ''}>More ${graphic('arrow', 'icon')}</button>` : ''}
    </nav>
    ${extra.length ? `<div id="more-subcategories" class="more-dropdown ${category.id}" popover
      aria-label="More ${category.name.toLowerCase()} filters">${extra.map(link).join('')}</div>` : ''}`;
}

function categoryPage(category, filter) {
  const items = games.filter(game => game.category === category.id);
  const selected = category.subcategories.find(item => item.id === filter);
  const matches = selected ? items.filter(game => game.tags.includes(selected.id)) : items;

  return `<a class="back" href="#categories">${graphic('arrow', 'icon')} All categories</a>
    <div class="category-hero ${category.id}">
      <div><h1>${category.name}</h1><p>${category.description}</p></div>
      <span class="hero-art">${graphic(category.art, 'sticker')}</span>
    </div>
    ${subcategoryNavigation(category, items, selected)}
    ${matches.length ? gameList(matches) : `<div class="empty">
      <h2>${selected?.name ?? category.name + ' games'}</h2><p>No games in this collection.</p></div>`}`;
}

function informationPage(route) {
  const back = `<a class="back" href="#home">${graphic('arrow', 'icon')} Home</a>`;
  if (route === 'about') return `${back}
    <h1>About Disco Games</h1>
    <div class="empty"><p>Disco Games is an independent collection of free trivia, sports and word games.
      Made for curious minds and a little friendly competition. Play right in your browser. No downloads, no ads, just games.</p>
      <p><a class="inline-link" href="#categories">Browse all games</a></p></div>`;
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
  const route = location.hash.slice(1);
  const [categoryId, filter] = route.split('/');
  const category = categories.find(item => item.id === categoryId);
  let active = 'home';
  let title = 'Home';
  let markup;
  if (category) {
    active = 'categories';
    title = category.name;
    markup = categoryPage(category, filter);
  } else if (route === 'categories') {
    active = route;
    title = 'Categories';
    markup = `<h1>Categories</h1><p class="welcome">What would you like to play?</p>${categoryGrid()}`;
  } else if (route === 'rankings' || route === 'friends' ||
      (categoryId === 'rankings' && route === 'rankings/' + filter && Object.hasOwn(leaderboardSources, filter) &&
        (filter === 'overall' || games.some(game => game.id === filter)))) {
    if (categoryId === 'rankings' && filter) rankingGame = filter;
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
  } else if (route === 'profile') {
    active = route;
    title = 'Profile';
    markup = profilePage(graphic);
  } else if (route === 'about' || route === 'faq' || route === 'contact') {
    title = route === 'about' ? 'About' : route === 'contact' ? 'Contact' : 'FAQ';
    markup = informationPage(route);
  } else {
    markup = home();
  }

  const previousStrip = view.querySelector('.category-tabs');
  const previousScroll = category && previousStrip?.classList.contains(category.id)
    ? previousStrip.scrollLeft
    : null;

  stopFeatured();
  view.innerHTML = markup;
  mountFeatured();
  profileGear.hidden = active !== 'profile';
  if (!profileGear.hidden) updateProfileIdentity();
  const currentFilter = view.querySelector('.category-tabs :is([aria-current], [data-selected])');
  if (currentFilter) {
    const strip = currentFilter.parentElement;
    const rightEdge = currentFilter.offsetLeft + currentFilter.offsetWidth;
    strip.scrollLeft = previousScroll ?? Math.max(0, rightEdge - strip.clientWidth);
  }
  const dropdown = view.querySelector('.more-dropdown');
  if (dropdown) {
    const trigger = view.querySelector('.more-filters');
    function positionDropdown() {
      const bounds = trigger.getBoundingClientRect();
      dropdown.style.top = `${bounds.bottom + 4}px`;
      dropdown.style.right = `${Math.max(12, document.documentElement.clientWidth - bounds.right)}px`;
    }

    dropdown.addEventListener('beforetoggle', event => {
      if (event.newState === 'open') positionDropdown();
    });
    dropdown.addEventListener('click', event => {
      if (event.target.closest('a')) dropdown.hidePopover();
    });
    view.querySelector('.category-tabs').addEventListener('scroll', () => {
      if (dropdown.matches(':popover-open')) positionDropdown();
    });
  }
  document.title = `Disco Games · ${title}`;
  navLinks.forEach(link => {
    if (link.dataset.nav === active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  loadRankings();
  loadProfileProgress();
  loadPublicPlayer();
  if (route === 'games') document.getElementById('games')?.scrollIntoView();
}

window.addEventListener('hashchange', () => {
  if (location.hash === '#view') return;
  render();
  const target = view.querySelector('.category-tabs :is([aria-current], [data-selected])') ?? view;
  target.focus({ preventScroll: true });
  if (location.hash !== '#games') window.scrollTo(0, 0);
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
