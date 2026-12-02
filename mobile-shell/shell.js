const view = document.getElementById('view');
const navLinks = document.querySelectorAll('[data-nav]');
const profileGear = document.querySelector('.profile-gear');
const featured = games.find(game => game.id === 'mumla');

function graphic(id, className) {
  return `<svg class="${className}" aria-hidden="true"><use href="/mobile-shell/stickers.svg#${id}"></use></svg>`;
}

function categoryGrid() {
  return `<ul class="category-grid">${categories.map(category => `
    <li><a class="category-tile ${category.id}" href="#${category.id}">
      ${graphic(category.art, 'sticker')}<strong>${category.name}</strong>
    </a></li>`).join('')}</ul>`;
}

function gameList(items) {
  return `<ul class="game-list">${items.map(game => `
    <li><a class="game-card ${game.category}" href="${game.url ?? '#games/' + game.id}">
      <span class="game-art">${graphic(game.art, 'sticker')}</span>
      <span class="game-copy"><strong>${game.name}</strong><span>${game.description}</span></span>
      <span class="chevron">${graphic('arrow', 'icon')}</span>
    </a></li>`).join('')}</ul>`;
}

function home() {
  return `<h1>Hi!</h1><p class="welcome">Your games are ready.</p>
    <a class="featured" href="${featured.url}" aria-label="Play Mumla, today’s featured game">
      <div class="feature-copy">
        <span class="badge">Game of the Day</span>
        <h2>Mumla</h2>
        <p>${featured.description}</p>
        <span class="play">${graphic('play', 'icon')} Play now</span>
      </div>
      ${graphic('words', 'feature-art sticker')}
      ${graphic('spark', 'feature-spark')}
    </a>
    <section class="section" aria-labelledby="choose"><h2 id="choose">Pick a category</h2>${categoryGrid()}</section>
    <section class="section" aria-labelledby="all-games"><h2 id="all-games">All games</h2>${gameList(games)}</section>`;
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

function render() {
  // The skip link moves focus inside the current view without changing views.
  if (location.hash === '#view') return;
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
  } else if (route === 'rankings' || route === 'friends') {
    active = 'rankings';
    title = 'Leaderboards';
    markup = rankingsPage(games, graphic);
  } else if (route === 'profile') {
    active = route;
    title = 'Profile';
    markup = profilePage(graphic);
  } else if (route === 'games/ultimate-season') {
    active = 'categories';
    title = 'Ultimate Season';
    markup = `<a class="back" href="#sport">${graphic('arrow', 'icon')} Sport</a>
      <div class="category-hero sport"><h1>Ultimate Season</h1><span class="hero-art">${graphic('trophy', 'sticker')}</span></div>
      <div class="empty"><h2>Game link unavailable</h2><p>Ultimate Season is listed in the project brief. Its play link is pending verification.</p></div>`;
  } else {
    markup = home();
  }

  const previousStrip = view.querySelector('.category-tabs');
  const previousScroll = category && previousStrip?.classList.contains(category.id)
    ? previousStrip.scrollLeft
    : null;

  view.innerHTML = markup;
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
}

window.addEventListener('hashchange', () => {
  if (location.hash === '#view') return;
  render();
  const target = view.querySelector('.category-tabs :is([aria-current], [data-selected])') ?? view;
  target.focus({ preventScroll: true });
  window.scrollTo(0, 0);
});

document.querySelector('.skip').addEventListener('click', event => {
  event.preventDefault();
  view.focus();
});

render();
startShellAuth();
