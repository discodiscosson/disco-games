const profileCountries = 'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(' ');
const profileCountryNames = new Intl.DisplayNames(['en'], { type: 'region' });

function profileDate(user) {
  if (typeof user?.created_at !== 'string') return '';
  const date = new Date(user.created_at);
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
  const editable = (typeof previewGoogleReadOnly === 'undefined' || !previewGoogleReadOnly) && registered && !loading && !busy && shellAuth.profile && shellAuth.privateClient;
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
    ${!loading && !busy && user && shellAuth.privateClient ? progressMarkup(graphic) : ''}
    <div class="profile-policy-links">
      <a class="inline-link" href="https://www.disco.games/privacy">Privacy policy</a>
      <a class="inline-link" href="https://www.disco.games/terms">Terms of service</a>
    </div>
    <dialog class="profile-panel" aria-labelledby="profile-panel-title">
      <header class="profile-panel-heading">
        <h2 id="profile-panel-title">Settings</h2>
        <button class="profile-button" type="button" data-profile-action="done" autofocus>Done</button>
      </header>
      <div class="profile-panel-content">
        ${editable ? `<section class="settings-group">
          <h3>Account</h3>
          <form id="profile-settings-form">
            <label>Username <input name="username" maxlength="40" autocomplete="nickname" required></label>
            <label><span id="profile-country-label">Country</span>
              <select name="country" autocomplete="country" aria-labelledby="profile-country-label"></select></label>
            <button type="submit" class="profile-button">Save changes</button>
            <p role="status"></p>
          </form>
        </section>` : ''}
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
  const code = profile?.country_code?.toUpperCase();
  country.hidden = !profileCountries.includes(code);
  if (!country.hidden) country.textContent = 'Country: ' + profileCountryNames.of(code);
}

document.addEventListener('click', event => {
  const action = event.target.closest('[data-profile-action]')?.dataset.profileAction;
  switch (action) {
    case 'settings': openProfileSettings(); break;
    case 'done': document.querySelector('.profile-panel').close(); break;
    case 'google': signInWithGoogle(); break;
    case 'logout': signOutShellAccount(); break;
    case 'retry':
      if (authClient) loadShellAccount();
      else location.reload();
      break;
  }
});

function openProfileSettings() {
  const panel = document.querySelector('.profile-panel');
  const form = panel.querySelector('#profile-settings-form');
  if (form) {
    const { profile } = shellAuth;
    form.elements.username.value = profile.username ?? '';
    const options = profileCountries.map(code => new Option(profileCountryNames.of(code), code))
      .sort((a, b) => a.text.localeCompare(b.text));
    form.elements.country.replaceChildren(new Option('No country', ''), ...options);
    form.elements.country.value = profile.country_code?.toUpperCase() ?? '';
    if (form.elements.country.selectedIndex < 0) form.elements.country.selectedIndex = 0;
  }
  panel.showModal();
}

document.addEventListener('submit', async event => {
  const form = event.target;
  if (form.id !== 'profile-settings-form') return;
  event.preventDefault();
  const { user, profile, privateClient, loading, busy } = shellAuth;
  const save = form.querySelector('button[type="submit"]');
  if ((typeof previewGoogleReadOnly !== 'undefined' && previewGoogleReadOnly) || save.disabled || loading || busy || !user || user.is_anonymous || !profile || !privateClient) return;
  const status = form.querySelector('[role="status"]');
  const username = form.elements.username.value.trim();
  const country = form.elements.country.value;
  if (!username || username.length > 40 || (country && !profileCountries.includes(country))) {
    status.textContent = 'Enter a name of up to 40 characters and choose a country from the list.';
    return;
  }
  const changes = {};
  if (username !== profile.username) changes.username = username;
  if (country !== (profile.country_code?.toUpperCase() ?? '')) changes.country_code = country || null;
  if (!Object.keys(changes).length) {
    status.textContent = 'No changes to save.';
    return;
  }
  save.disabled = true;
  status.textContent = 'Saving…';
  try {
    const { data, error } = await privateClient.from('profiles').update(changes)
      .eq('user_id', user.id).select('username, country_code').maybeSingle();
    if (!form.isConnected || shellAuth.privateClient !== privateClient) return;
    if (error || !data) throw new Error('Profile update unavailable');
    shellAuth.profile = data;
    form.elements.username.value = data.username ?? '';
    form.elements.country.value = data.country_code?.toUpperCase() ?? '';
    updateProfileIdentity();
    status.textContent = 'Changes saved.';
  } catch {
    if (form.isConnected) status.textContent = 'Could not save your profile. Check your connection or permissions and try again.';
  } finally {
    if (form.isConnected) save.disabled = false;
  }
});
