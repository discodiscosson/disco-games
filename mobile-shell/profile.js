function profileDate(user) {
  const date = new Date(user?.created_at);
  if (!Number.isNaN(date.getTime())) {
    return new Intl.DateTimeFormat('en', { dateStyle: 'long', timeZone: 'UTC' }).format(date);
  }
  return '';
}

function profilePage(graphic) {
  const { user, loading, busy, enabled } = shellAuth;
  const registered = user && !user.is_anonymous;
  const date = profileDate(user);
  const title = registered ? 'Account' : user ? 'Guest account' : 'Welcome to Disco Games';
  const status = user
    ? [registered ? 'Signed in with Google' : 'Guest account', date && 'Member since ' + date].filter(Boolean).join(' · ')
    : enabled ? 'Sign in to view your account.' : 'Account testing requires an isolated test configuration.';
  const disabled = loading || busy ? 'disabled' : '';

  return `
    <h1>Profile</h1>
    <p class="profile-notice" role="status" data-account-notice></p>
    <section class="profile-identity" aria-label="Account overview" aria-busy="${loading || busy}">
      <span class="profile-avatar">${graphic('disco', 'sticker')}</span>
      <h2 data-profile-name>${title}</h2>
      <p>${loading ? 'Checking your account…' : status}</p>
      <p data-profile-country hidden></p>
      ${loading || !enabled ? '' : registered
        ? `<button class="profile-button" data-profile-action="logout" type="button" ${disabled}>Log out</button>`
        : `<button class="profile-button google-button" data-profile-action="google" type="button" ${disabled}>
            ${graphic('google', 'icon')} ${user ? 'Link Google account' : 'Sign in with Google'}</button>
           ${user ? '<p class="ranking-note">Link Google to keep playing with your guest progress.</p>' : ''}`}
      ${busy ? '<p class="ranking-note">Connecting to the account service…</p>' : ''}
      ${shellAuth.error ? '<button class="profile-button" data-profile-action="retry" type="button">Try again</button>' : ''}
    </section>
    <dialog class="profile-panel" aria-labelledby="profile-panel-title">
      <header class="profile-panel-heading">
        <h2 id="profile-panel-title">Settings</h2>
        <button class="profile-button" type="button" data-profile-action="done" autofocus>Done</button>
      </header>
      <div class="profile-panel-content">
        <section class="settings-group">
          <h3>Support</h3>
          <ul>
            <li><a href="mailto:info@disco.games?subject=Disco%20Games%20bug%20report">Report a bug <span aria-hidden="true">↗</span></a></li>
            <li><a href="mailto:info@disco.games?subject=Disco%20Games%20feedback">Send feedback <span aria-hidden="true">↗</span></a></li>
            <li><a href="https://www.disco.games/privacy">Privacy policy <span aria-hidden="true">↗</span></a></li>
            <li><a href="https://www.disco.games/terms">Terms of service <span aria-hidden="true">↗</span></a></li>
          </ul>
        </section>
      </div>
    </dialog>`;
}

function updateProfileIdentity() {
  const { user, profile, notice, error, loading } = shellAuth;
  const message = document.querySelector('[data-account-notice]');
  message.textContent = [notice, error].filter(Boolean).join(' ');
  message.hidden = !message.textContent;
  if (loading || !user || user.is_anonymous) return;

  const name = profile?.username;
  document.querySelector('[data-profile-name]').textContent =
    (name && name !== 'Guest' ? name : user.user_metadata?.full_name) || user.email || 'Player';
  const country = document.querySelector('[data-profile-country]');
  if (typeof profile?.country_code === 'string' && /^[A-Z]{2}$/i.test(profile.country_code)) {
    country.textContent = 'Country: ' + profile.country_code.toUpperCase();
    country.hidden = false;
  }
}

document.addEventListener('click', event => {
  const action = event.target.closest('[data-profile-action]')?.dataset.profileAction;
  switch (action) {
    case 'settings': document.querySelector('.profile-panel').showModal(); break;
    case 'done': document.querySelector('.profile-panel').close(); break;
    case 'google': signInWithGoogle(); break;
    case 'logout': signOutShellAccount(); break;
    case 'retry':
      if (authClient) loadShellAccount();
      else location.reload();
      break;
  }
});
