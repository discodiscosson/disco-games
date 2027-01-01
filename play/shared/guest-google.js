// UI-only navigation: accept a fixed Home source marker, not a redirect URL.
// Keep the original Games destination for library entries and direct visits.
(() => {
  if (!location.pathname.startsWith('/play/') ||
      new URLSearchParams(location.search).get('from') !== 'home') return;
  const header = document.querySelector('.game-header, main.game > .top, .masthead');
  const back = header?.querySelector('a.back[href="/#games"]');
  if (!back) return;
  const label = document.documentElement.lang === 'sv' ? 'Hem' : 'Home';
  back.setAttribute('href', '/');
  back.setAttribute('aria-label', label);
  if (back.hasAttribute('title')) back.setAttribute('title', label);
  for (const node of back.childNodes) {
    if (node.nodeType === 3 && node.textContent.trim()) node.textContent = label;
  }
})();

// UI only: a stored guest hint controls the link's visibility, never account access.
(() => {
  if (location.origin !== 'https://www.disco.games') return;
  const header = document.querySelector('.game-header, main.game > .top, .masthead');
  if (!header) return;
  const key = 'sb-hnsldcynysirhrwahaif-auth-token';
  function isGuest() {
    try {
      let encoded = '';
      for (let i = 0; i < 10; i++) {
        const name = key + '.' + i + '=';
        const part = document.cookie.split('; ').find(item => item.startsWith(name));
        if (!part) break;
        encoded += part.slice(name.length);
      }
      const raw = encoded ? decodeURIComponent(encoded) : localStorage.getItem(key);
      const session = JSON.parse(raw);
      return Boolean(session?.user?.id && session.user.is_anonymous === true &&
        session.access_token && session.refresh_token);
    } catch { return false; }
  }

  const link = document.createElement('a');
  link.className = 'disco-guest-google';
  link.hidden = true;
  function signInHref() {
    const path = /^\/play\/[a-z0-9-]+$/.test(location.pathname) ? location.pathname
      : /^#[a-z0-9-]+(?:\/[a-z0-9-]+)?$/.test(location.hash) ? '/' + location.hash : '/';
    const destination = path === '/play/mumla-eng' || (path === '/play/mumla' && new URLSearchParams(location.search).get('lang') === 'eng')
      ? '/play/mumla?lang=eng' : path;
    return '/?guest-sign-in=1&guest-return=' + encodeURIComponent(destination) + '#google-sign-in';
  }
  const ns = 'http://www.w3.org/2000/svg';
  const icon = document.createElementNS(ns, 'svg');
  icon.setAttribute('viewBox', '0 0 48 48');
  icon.setAttribute('aria-hidden', 'true');
  for (const [fill, d] of [
    ['#4285F4', 'M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5h6.6c3.9-3.5 6.1-8.7 6.1-14.9Z'],
    ['#34A853', 'M24 44c5.5 0 10.1-1.8 13.5-4.9l-6.6-5.1c-1.8 1.2-4.1 2-6.9 2-5.3 0-9.8-3.6-11.4-8.4H5.8v5.3A20.4 20.4 0 0 0 24 44Z'],
    ['#FBBC05', 'M12.6 27.6a12 12 0 0 1 0-7.2v-5.3H5.8a20 20 0 0 0 0 17.8l6.8-5.3Z'],
    ['#EA4335', 'M24 12c3 0 5.7 1 7.8 3.1l5.8-5.8A19.3 19.3 0 0 0 24 4 20.4 20.4 0 0 0 5.8 15.1l6.8 5.3C14.2 15.6 18.7 12 24 12Z']
  ]) {
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('fill', fill);
    path.setAttribute('d', d);
    icon.append(path);
  }
  link.append(icon, document.createTextNode(header.dataset.googleLabel || 'Sign in with Google'));
  header.append(link);
  function update() {
    const show = isGuest() && !(header.classList.contains('masthead') &&
      ['#profile', '#google-sign-in'].includes(location.hash));
    link.href = signInHref();
    link.hidden = !show;
    header.classList.toggle('has-guest-google', show);
  }
  update();
  window.addEventListener('pageshow', update);
  window.addEventListener('focus', update);
  window.addEventListener('storage', update);
  window.addEventListener('hashchange', update);
  document.addEventListener('visibilitychange', update);
  // Cookies do not fire storage events. Detect guest sign-up within the same game.
  setInterval(() => { if (!document.hidden) update(); }, 750);
})();
