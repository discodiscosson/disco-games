// Demo sessions use the same anonymous/registered distinction as Supabase Auth.
const profileSessions = {
  visitor: null,
  guest: { is_anonymous: true, created_at: '2026-02-14' },
  registered: { is_anonymous: false, created_at: '2026-01-08' }
};
const profileAvatars = { disco: 'Disco ball', sport: 'Football', words: 'Letter tiles', geo: 'Globe' };
const demoProfile = { session: 'visitor', username: 'Pixel Pilot', avatar: 'disco', country: 'SE' };

const demoGameStats = {
  career: [['Players identified', '38'], ['Current streak', '4'], ['Best streak', '12']],
  mumla: [['Words solved', '24'], ['Solve rate', '80%'], ['Best streak', '7']],
  flag: [['Flags identified', '72']],
  airport: [['Airports identified', '31']]
};

const profileSettings = [
  ['Account', [
    ['account', 'Account information'],
    ['username', 'Change username'],
    ['avatar', 'Change avatar'],
    ['country', 'Country'],
    ['privacy', 'Privacy settings']
  ]],
  ['Preferences', [
    ['language', 'Language'],
    ['appearance', 'Appearance'],
    ['notifications', 'Notifications'],
    ['sound', 'Sound & vibration']
  ]],
  ['Support', [
    ['bug', 'Report a bug', 'mailto:info@disco.games?subject=Disco%20Games%20bug%20report'],
    ['feedback', 'Send feedback', 'mailto:info@disco.games?subject=Disco%20Games%20feedback'],
    ['policy', 'Privacy policy', 'https://www.disco.games/privacy.html'],
    ['terms', 'Terms of service', 'https://www.disco.games/terms.html'],
    ['about', 'About Disco Games']
  ]]
];

function profileAccountState(user) {
  if (!user) return 'visitor';
  return user.is_anonymous ? 'guest' : 'registered';
}

function profileAccountLabel(state) {
  return { visitor: 'Signed out', guest: 'Guest account', registered: 'Registered account' }[state];
}

function profileDate(user) {
  return new Intl.DateTimeFormat('en', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(user.created_at));
}

function profileDemoBadge() {
  return '<span class="badge demo-badge">Demo</span>';
}

function profileStats(games, graphic, state) {
  const played = state === 'guest' ? games.filter(game => game.id === 'career') : games.filter(game => demoGameStats[game.id]);
  return `
    <section class="section" aria-labelledby="achievements-title">
      <div class="ranking-section-title"><h2 id="achievements-title">Achievements</h2>${profileDemoBadge()}</div>
      <ul class="profile-achievements">
        <li>${graphic('trophy', 'sticker')}<strong>First Win</strong></li>
        ${state === 'registered' ? `<li>${graphic('spark', 'sticker')}<strong>Word Streak</strong></li>
          <li>${graphic('geo', 'sticker')}<strong>Explorer</strong></li>` : ''}
      </ul>
    </section>
    <section class="section" aria-labelledby="game-stats-title">
      <div class="ranking-section-title"><h2 id="game-stats-title">Game stats</h2>${profileDemoBadge()}</div>
      <ul class="profile-stats">${played.map(game => `
        <li class="profile-stat-card ${game.category}">
          <div class="profile-stat-heading">${graphic(game.art, 'sticker')}<h3>${game.name}</h3></div>
          <dl>${demoGameStats[game.id].map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>
        </li>`).join('')}</ul>
    </section>`;
}

function profilePage(games, graphic) {
  const user = profileSessions[demoProfile.session];
  const state = profileAccountState(user);
  const registered = state === 'registered';
  return `
    <h1>Profile</h1>
    <p id="profile-notice" class="profile-notice" role="status" hidden></p>
    <section class="profile-identity" aria-label="Account overview">
      <span class="profile-avatar">${graphic(registered ? demoProfile.avatar : 'disco', 'sticker')}</span>
      <div class="ranking-section-title"><h2 data-profile-name>${registered ? '' : state === 'guest' ? 'Guest Player' : 'Welcome to Disco Games'}</h2>${user ? profileDemoBadge() : ''}</div>
      <p>${user ? `${profileAccountLabel(state)} · Member since ${profileDate(user)}` : 'Sign in to view your profile and game stats.'}</p>
      ${registered ? '<button class="profile-button" data-profile-action="edit" type="button">Edit profile</button>' :
        `<button class="profile-button google-button" data-profile-action="google" type="button">${graphic('google', 'icon')} Sign in with Google</button>
        <p class="ranking-note">Google sign-in is unavailable in this preview.</p>`}
    </section>
    ${user ? profileStats(games, graphic, state) : ''}
    <div class="profile-preview">
      <label>Account state <span class="filter-tag">Demo</span>
        <select id="profile-account-mode">${Object.keys(profileSessions).map(mode => `
          <option value="${mode}" ${mode === state ? 'selected' : ''}>${profileAccountLabel(mode)}</option>`).join('')}</select>
      </label>
    </div>
    <dialog class="profile-panel" aria-labelledby="profile-panel-title">
      <header class="profile-panel-heading">
        <h2 id="profile-panel-title">Settings</h2>
        <button class="profile-button" type="button" data-profile-action="done" autofocus>Done</button>
      </header>
      <div class="profile-panel-content"></div>
    </dialog>
    <dialog class="profile-confirm" aria-labelledby="delete-title" aria-describedby="delete-description">
      <h2 id="delete-title">Delete demo account?</h2>
      <p id="delete-description">This resets the current demo profile and returns to the signed-out view. Live account deletion is unavailable here.</p>
      <div class="profile-confirm-actions">
        <button class="profile-button" type="button" data-profile-action="cancel-delete" autofocus>Cancel</button>
        <button class="profile-button danger" type="button" data-profile-action="confirm-delete">Delete demo account</button>
      </div>
    </dialog>`;
}

function profileSettingsList(state) {
  return `${profileSettings.map(([group, rows]) => `
    <section class="settings-group">
      <h3>${group}</h3>
      <ul>${rows.map(([id, title, url]) => `<li>${url ?
        `<a href="${url}">${title}<span aria-hidden="true">↗</span></a>` :
        `<button type="button" data-profile-detail="${id}">${title}<span aria-hidden="true">›</span></button>`}</li>`).join('')}</ul>
    </section>`).join('')}
    <section class="settings-group settings-actions" aria-label="Account actions">
      <button type="button" data-profile-action="logout" ${state === 'visitor' ? 'disabled' : ''}>Log out</button>
      <button class="danger" type="button" data-profile-action="delete" ${state === 'visitor' ? 'disabled' : ''}>Delete account</button>
      <p class="ranking-note">${state === 'visitor' ? 'Sign in to manage your account.' : 'Account actions affect the demo profile only.'}</p>
    </section>`;
}

function profileSettingsDetail(detail, state) {
  const title = profileSettings.flatMap(([, rows]) => rows).find(([id]) => id === detail)?.[1];
  const user = profileSessions[demoProfile.session];
  const available = state === 'registered';
  const fields = {
    username: '<label>Username <input name="username" maxlength="24" required autocomplete="off"></label>',
    avatar: `<label>Avatar <select name="avatar">${Object.entries(profileAvatars).map(([id, name]) => `<option value="${id}">${name}</option>`).join('')}</select></label>`,
    country: `<label>Country <select name="country"><option value="">No country</option>
      ${Object.entries(rankingCountries).map(([code, name]) => `<option value="${code}">${name}</option>`).join('')}</select></label>`
  };
  const info = {
    account: `<p>${profileAccountLabel(state)}${user ? ` · Member since ${profileDate(user)}` : ''}</p>`,
    privacy: '<p>Account privacy controls are unavailable in this preview. <a href="https://www.disco.games/privacy.html">Read the privacy policy</a>.</p>',
    language: '<p>English is the interface language in this preview.</p>',
    appearance: '<p>This preview uses the Disco Games light theme.</p>',
    notifications: '<p>Notification preferences are unavailable in this preview.</p>',
    sound: '<p>Sound and vibration controls are unavailable in this preview.</p>',
    about: '<p>Disco Games brings together browser games for sports, words and geography.</p>'
  };
  return `<button type="button" class="profile-button settings-back" data-profile-action="settings">‹ All settings</button>
    <h3>${title}${user && (detail === 'account' || fields[detail]) ? ' ' + profileDemoBadge() : ''}</h3>
    ${fields[detail] ? available ?
      `<form data-profile-form="${detail}">${fields[detail]}<button class="profile-button" type="submit">Save demo change</button>
        <p role="status"></p></form>` : '<p>Use the registered account demo to preview this setting.</p>' : info[detail]}`;
}

function updateProfileIdentity() {
  if (demoProfile.session !== 'registered') return;
  document.querySelector('[data-profile-name]').textContent = demoProfile.username;
  document.querySelector('.profile-avatar use').setAttribute('href', 'stickers.svg#' + demoProfile.avatar);
}

function refreshProfile(message) {
  render();
  if (!message) {
    document.getElementById('profile-account-mode').focus();
    return;
  }
  const notice = document.getElementById('profile-notice');
  notice.hidden = false;
  notice.textContent = message;
  document.querySelector('.profile-gear').focus();
}

function openProfileSettings(detail) {
  const panel = document.querySelector('.profile-panel');
  const content = panel.querySelector('.profile-panel-content');
  const state = profileAccountState(profileSessions[demoProfile.session]);
  content.innerHTML = detail ? profileSettingsDetail(detail, state) : profileSettingsList(state);
  const input = content.querySelector('input, select');
  if (input) input.value = demoProfile[input.name];
  if (!panel.open) panel.showModal();
  if (detail) content.querySelector('.settings-back').focus();
  else panel.querySelector('[data-profile-action="done"]').focus();
  panel.scrollTop = 0;
}

document.addEventListener('change', event => {
  if (event.target.id !== 'profile-account-mode') return;
  demoProfile.session = event.target.value;
  refreshProfile();
});

document.addEventListener('submit', event => {
  const field = event.target.dataset.profileForm;
  if (!field) return;
  event.preventDefault();
  const status = event.target.querySelector('[role="status"]');
  const value = new FormData(event.target).get(field).trim();
  if (field === 'username' && !/^[\p{L}\p{N} _.-]{2,24}$/u.test(value)) {
    status.textContent = 'Use 2–24 letters, numbers, spaces, dots, hyphens or underscores for this demo.';
    return;
  }
  demoProfile[field] = value;
  updateProfileIdentity();
  status.textContent = 'Demo change saved.';
});

document.addEventListener('click', event => {
  const detail = event.target.closest('[data-profile-detail]')?.dataset.profileDetail;
  if (detail) openProfileSettings(detail);
  const action = event.target.closest('[data-profile-action]')?.dataset.profileAction;
  switch (action) {
    case 'settings': openProfileSettings(); break;
    case 'edit': openProfileSettings('username'); break;
    case 'done': document.querySelector('.profile-panel').close(); break;
    case 'google': {
      const notice = document.getElementById('profile-notice');
      notice.hidden = false;
      notice.textContent = 'Google sign-in is unavailable in this preview. Use Account state to explore the signed-in views.';
      break;
    }
    case 'logout':
      demoProfile.session = 'visitor';
      refreshProfile('Signed out of the demo.');
      break;
    case 'delete': document.querySelector('.profile-confirm').showModal(); break;
    case 'cancel-delete': document.querySelector('.profile-confirm').close(); break;
    case 'confirm-delete':
      Object.assign(demoProfile, { session: 'visitor', username: 'Pixel Pilot', avatar: 'disco', country: 'SE' });
      refreshProfile('Demo account reset.');
      break;
  }
});
