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
  const disabled = loading || busy ? 'disabled' : '';
  const canDelete = !loading && !busy && canDeleteShellAccount();

  return `
    <h1>Profile</h1>
    <p class="profile-notice" role="status" data-account-notice></p>
    <section class="profile-identity" aria-label="Account overview" aria-busy="${loading || busy}">
      <span class="profile-avatar">${graphic('disco', 'sticker')}</span>
      <h2 data-profile-name>${title}</h2>
      ${registered && !loading && !busy && shellAuth.profile && canEditProfileName()
        ? `<button class="profile-button profile-edit-name" data-profile-action="edit-name" type="button" aria-expanded="false">Edit name</button>
          <form class="profile-name-form" data-profile-name-form hidden>
            <label>Display name<input name="username" type="text" required maxlength="64" autocomplete="nickname" aria-describedby="profile-name-help"></label>
            <p id="profile-name-help">2–32 characters. This name is public on leaderboards and your player profile.</p>
            <p class="profile-name-error" role="alert" hidden></p>
            <div class="profile-name-actions">
              <button class="profile-button" type="button" data-profile-action="cancel-name">Cancel</button>
              <button class="profile-button profile-name-save" type="submit">Save name</button>
            </div>
          </form>` : ''}
      <p>${loading ? 'Checking your account…' : status}</p>
      <p data-profile-country hidden></p>
      ${loading || !enabled ? '' : registered
        ? `<button class="profile-button" data-profile-action="logout" type="button" ${disabled}>Log out</button>`
        : user ? (sharesGameSession && !previewGoogleReadOnly
          ? `<button class="profile-button google-button" data-profile-action="guest-google" type="button" ${disabled}>
              ${graphic('google', 'icon')} Sign in with Google</button>
            <p class="ranking-note">New Google accounts keep your guest progress. Signing in to an existing account restores its saved progress instead.</p>
            ${guestReturnPath() ? '<a class="inline-link" href="' + guestReturnPath() + '">Keep playing as guest</a>' : ''}`
          : '<p class="ranking-note">Manage this guest session in the game where you play.</p>')
        : `<button class="profile-button google-button" data-profile-action="google" type="button" ${disabled}>
            ${graphic('google', 'icon')} Sign in with Google</button>`}
      ${busy ? '<p class="ranking-note">Connecting to the account service…</p>' : ''}
      ${shellAuth.error ? '<button class="profile-button" data-profile-action="retry" type="button">Try again</button>' : ''}
    </section>
    ${!loading && !busy && user && shellAuth.privateClient ? progressMarkup(graphic) : ''}
    <div class="profile-policy-links">
      <a class="inline-link" href="/privacy">Privacy policy</a>
      <a class="inline-link" href="/terms">Terms of service</a>
      <a class="inline-link" href="/credits">Credits &amp; Licenses</a>
      ${canDelete
        ? '<button class="inline-link profile-delete-link" type="button" data-profile-action="delete-account">Delete account</button>'
        : '<a class="inline-link" href="/privacy#account-deletion">Delete an account</a>'}
    </div>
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
            <li><a href="/privacy">Privacy policy <span aria-hidden="true">↗</span></a></li>
            <li><a href="/terms">Terms of service <span aria-hidden="true">↗</span></a></li>
            <li><a href="/credits">Credits &amp; Licenses <span aria-hidden="true">↗</span></a></li>
            ${canDelete ? '' : '<li><a href="/privacy#account-deletion">Delete an account <span aria-hidden="true">↗</span></a></li>'}
          </ul>
        </section>
        ${canDelete ? `<section class="settings-group settings-actions">
          <h3>Account</h3>
          <button class="danger" type="button" data-profile-action="delete-account">Delete account <span aria-hidden="true">›</span></button>
        </section>` : ''}
      </div>
    </dialog>
    ${canDelete ? `<dialog class="profile-confirm profile-delete-confirm" aria-labelledby="delete-account-title">
      <h2 id="delete-account-title">Delete account?</h2>
      <p>This permanently deletes your Disco Games account, saved progress, statistics and leaderboard entries across all games. This cannot be undone.</p>
      <p>Your Google account will not be deleted. See our <a href="/privacy#account-deletion">Privacy policy</a> for retained records and backups.</p>
      <p class="delete-account-identity" data-delete-account-identity></p>
      <form data-delete-account-form>
        <label>Type DELETE to confirm
          <input name="confirmation" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="6" required pattern="DELETE">
        </label>
        <div class="profile-confirm-actions">
          <button class="profile-button" type="button" data-profile-action="cancel-delete" autofocus>Cancel</button>
          <button class="profile-button profile-delete-submit" type="submit" disabled>Delete my account</button>
        </div>
      </form>
    </dialog>` : ''}`;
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
    case 'edit-name': toggleProfileNameEditor(true); break;
    case 'cancel-name': toggleProfileNameEditor(false); break;
    case 'settings': openProfileSettings(); break;
    case 'done': document.querySelector('.profile-panel').close(); break;
    case 'google': signInWithGoogle(); break;
    case 'guest-google': signInWithGoogle(guestReturnPath(), true); break;
    case 'logout': signOutShellAccount(); break;
    case 'delete-account': openAccountDeletion(); break;
    case 'cancel-delete': document.querySelector('.profile-delete-confirm')?.close(); break;
    case 'retry':
      if (authClient) loadShellAccount();
      else location.reload();
      break;
  }
});

function openProfileSettings() {
  document.querySelector('.profile-panel').showModal();
}

function openAccountDeletion() {
  if (!canDeleteShellAccount() || shellAuth.busy || shellAuth.loading) return;
  if (storedAccountId() !== shellAuth.user.id) {
    void loadShellAccount();
    return;
  }
  const dialog = document.querySelector('.profile-delete-confirm');
  if (!dialog || dialog.open) return;
  const panel = document.querySelector('.profile-panel');
  if (panel?.open) panel.close();
  const form = dialog.querySelector('[data-delete-account-form]');
  form.reset();
  form.dataset.accountId = shellAuth.user.id;
  form.querySelector('[type="submit"]').disabled = true;
  dialog.querySelector('[data-delete-account-identity]').textContent =
    'Account: ' + (shellAuth.user.email || shellAuth.profile?.username || 'Guest account');
  dialog.showModal();
}

document.addEventListener('input', event => {
  const input = event.target;
  const form = input.closest('[data-delete-account-form]');
  if (!form || input.name !== 'confirmation') return;
  form.querySelector('[type="submit"]').disabled = input.value !== 'DELETE';
});

document.addEventListener('submit', event => {
  const form = event.target;
  if (!form.matches('[data-delete-account-form]')) return;
  event.preventDefault();
  const dialog = form.closest('.profile-delete-confirm');
  if (!dialog?.open || form.elements.confirmation.value !== 'DELETE' ||
      form.dataset.accountId !== shellAuth.user?.id) return;
  void deleteShellAccount(form.dataset.accountId, form.elements.confirmation.value);
});

function canEditProfileName() {
  return sharesGameSession && !previewGoogleReadOnly && SUPABASE_URL === productionAuthOrigin &&
    Boolean(shellAuth.user && !shellAuth.user.is_anonymous && shellAuth.privateClient);
}

function toggleProfileNameEditor(open) {
  const form = document.querySelector('[data-profile-name-form]');
  const trigger = document.querySelector('[data-profile-action="edit-name"]');
  if (!form || !trigger || !canEditProfileName() || shellAuth.busy || shellAuth.loading) return;
  form.hidden = !open;
  trigger.setAttribute('aria-expanded', String(open));
  if (open) {
    const current = shellAuth.profile?.username;
    form.elements.username.value = (current && current !== 'Guest' ? current : shellAuth.user.user_metadata?.full_name) || '';
    form.querySelector('.profile-name-error').hidden = true;
    form.elements.username.focus();
    form.elements.username.select();
  } else trigger.focus();
}

document.addEventListener('submit', async event => {
  const form = event.target;
  if (!form.matches('[data-profile-name-form]')) return;
  event.preventDefault();
  if (!canEditProfileName() || shellAuth.busy || shellAuth.loading) return;
  const name = form.elements.username.value.trim();
  const length = Array.from(name).length;
  const errorBox = form.querySelector('.profile-name-error');
  if (length < 2 || length > 32 || /[\p{Cc}\p{Cf}]/u.test(name) || name.toLowerCase() === 'guest') {
    errorBox.textContent = 'Choose a name with 2–32 characters, without control characters. Guest is reserved.';
    errorBox.hidden = false;
    return;
  }
  const userId = shellAuth.user.id;
  const client = shellAuth.privateClient;
  const revision = authRevision;
  updateShellAuth({ busy: true, notice: '', error: '' });
  try {
    const { data, error } = await client.rpc('disco_set_display_name', { p_username: name });
    if (error) throw error;
    if (typeof data !== 'string' || data !== name) throw new Error('Invalid response');
    if (revision === authRevision && shellAuth.user?.id === userId) {
      updateShellAuth({ profile: { ...shellAuth.profile, username: data }, notice: 'Display name saved.' });
    }
  } catch (error) {
    if (revision === authRevision && shellAuth.user?.id === userId) {
      const message = error?.code === '23505' ? 'That name is already in use. Choose another name.'
        : error?.code === '22023' || error?.code === '22001' || error?.code === '23514'
          ? 'That name is not allowed. Try a different name.' : 'Could not save your name. Try again.';
      updateShellAuth({ error: message });
    }
  } finally {
    updateShellAuth({ busy: false });
    if (revision !== authRevision && authClient) void loadShellAccount();
  }
});
