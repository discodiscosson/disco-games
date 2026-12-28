const profileCountries = 'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(' ');
const profileCountryNames = new Intl.DisplayNames(['en'], { type: 'region' });

function profileDate(user, month = 'short') {
  if (typeof user?.created_at !== 'string') return '';
  const date = new Date(user.created_at);
  if (!Number.isNaN(date.getTime())) {
    return new Intl.DateTimeFormat('en', { month, year: 'numeric', timeZone: 'UTC' }).format(date);
  }
  return '';
}

function profilePage(graphic) {
  const { user, loading, busy, enabled } = shellAuth;
  const registered = user && !user.is_anonymous;
  const date = profileDate(user);
  const disabled = loading || busy ? 'disabled' : '';
  const canEdit = registered && !loading && !busy && shellAuth.profile && canEditProfileName();
  const pencil = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m5 19 1-5L16 4l4 4-10 10-5 1ZM14 6l4 4"/></svg>';

  return `
    <div class="profile-redesign">
      <header class="profile-title-row">
        <h1>Profile</h1>
        <a class="profile-button profile-settings" href="#settings">
          ${graphic('gear', 'icon')} Settings
        </a>
      </header>
      <p class="profile-notice" role="status" data-account-notice hidden></p>
      <section class="profile-card" aria-label="Account overview" aria-busy="${loading || busy}">
        <div class="profile-avatar-wrap">
          <span class="profile-initials" data-profile-initials aria-hidden="true">${user ? 'DG' : graphic('disco', 'icon')}</span>
          ${canEdit ? `<button class="profile-avatar-edit" type="button" data-profile-action="edit-name" aria-controls="profile-name-editor" aria-expanded="false" aria-label="Edit display name">${pencil}</button>` : ''}
        </div>
        <div class="profile-card-name">
          <h2 data-profile-name>${registered ? 'Player' : user ? 'Guest account' : 'Welcome to Disco Games'}</h2>
          <p data-profile-meta>${loading ? 'Checking your account…' : date ? 'Member since ' + date : ''}</p>
          ${loading || !enabled || registered ? '' : user && (!sharesGameSession || previewGoogleReadOnly)
              ? '<p>Manage this guest session in the game where you play.</p>'
              : `<button class="profile-button google-button" data-profile-action="${user ? 'guest-google' : 'google'}" type="button" ${disabled}>${graphic('google','icon')} Sign in with Google</button>`}
          ${shellAuth.error ? '<button class="profile-button" data-profile-action="retry" type="button">Try again</button>' : ''}
        </div>
        <div class="profile-privacy">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="2.5"/></svg>
          <div><strong data-profile-visibility>${registered ? 'Your public display name appears on the Leaderboard.' : 'Guest scores stay off the public Leaderboard.'}</strong>
          <p>${user?.is_anonymous ? 'New Google accounts keep your guest progress. Existing accounts restore their saved progress.' : 'Your Google account details stay private.'}</p>
          ${user?.is_anonymous && guestReturnPath() ? '<a class="inline-link" href="' + guestReturnPath() + '">Keep playing as guest</a>' : ''}</div>
          ${canEdit ? '<button class="profile-inline-edit" data-profile-action="edit-name" type="button" aria-controls="profile-name-editor" aria-expanded="false">Edit</button>' : ''}
        </div>
        ${canEdit ? profileNameForm() : ''}
      </section>
      ${registered && !loading ? profileActivityMarkup() : ''}

    </div>`;
}

function profileNameForm() {
  return `<form class="profile-name-form" id="profile-name-editor" data-profile-name-form hidden>
          <label>Display name<input name="username" type="text" required maxlength="64" autocomplete="nickname" aria-describedby="profile-name-help"></label>
          <p id="profile-name-help">2–32 characters. This name is public on the Leaderboard and your player profile.</p>
          <p class="profile-name-error" role="alert" hidden></p>
          <div class="profile-name-actions">
            <button class="profile-button" type="button" data-profile-action="cancel-name">Cancel</button>
            <button class="profile-button profile-name-save" type="submit">Save name</button>
          </div>
        </form>`;
}

function settingsPage() {
  const { user, loading, busy, enabled, profile } = shellAuth;
  const registered = user && !user.is_anonymous;
  const canEdit = registered && profile && !loading && !busy && canEditProfileName();
  const canDelete = !loading && !busy && canDeleteShellAccount();
  const provider = user?.app_metadata?.provider;
  const method = user?.is_anonymous ? 'Guest session' : provider === 'google' ? 'Signed in with Google' : 'Signed in';
  const date = profileDate(user, 'long');
  const theme = document.documentElement.dataset.theme === 'dark';
  const chevron = '<span class="settings-chevron" aria-hidden="true">›</span>';

  return `
    <div class="settings-page">
      <nav class="settings-nav" aria-label="Settings navigation">
        <a href="#profile"><span aria-hidden="true">‹</span> Profile</a>
        <a class="settings-done" href="#profile">Done</a>
      </nav>
      <h1>Settings</h1>
      <p class="profile-notice" role="status" data-account-notice hidden></p>
      ${user && !loading ? `<section class="settings-group">
        <h2>Account</h2>
        <div class="settings-card">
          ${registered ? `
            ${canEdit ? `<button class="settings-row" type="button" data-profile-action="edit-name" aria-controls="profile-name-editor" aria-expanded="false">
              <span class="settings-label"><strong>Display name</strong><small>Shown on your public profile and on leaderboards</small></span><span class="settings-value" data-settings-name></span>${chevron}
            </button>
            ${profileNameForm()}` : '<div class="settings-row"><span class="settings-label"><strong>Display name</strong><small>Shown on your public profile and on leaderboards</small></span><span class="settings-value" data-settings-name></span></div>'}
            ${canEdit ? `<details class="settings-avatar-editor"><summary class="settings-row"><strong>Avatar &amp; profile color</strong><span class="settings-avatar" data-settings-avatar aria-label="Initials avatar"></span>${chevron}</summary>${profileStyleForm()}</details>` : '<div class="settings-row"><strong>Avatar</strong><span class="settings-avatar" data-settings-avatar aria-label="Initials avatar"></span></div>'}
            <div class="settings-row"><strong>Country</strong><span class="settings-value" data-settings-country></span></div>
          ` : '<div class="settings-row"><strong>Guest account</strong></div>'}
        </div>
      </section>` : ''}
      <section class="settings-group">
        <h2>Appearance</h2>
        <div class="settings-card">
          <label class="settings-row" for="settings-dark-mode"><strong>Dark mode</strong>
            <input id="settings-dark-mode" class="settings-switch" type="checkbox" role="switch" ${theme ? 'checked' : ''}>
          </label>
        </div>
      </section>
      <section class="settings-group">
        <h2>Support</h2>
        <div class="settings-card">
          <a class="settings-row" href="mailto:info@disco.games?subject=Disco%20Games%20bug%20report"><strong>Report a bug</strong><span class="settings-chevron" aria-hidden="true">↗</span></a>
          <a class="settings-row" href="mailto:info@disco.games?subject=Disco%20Games%20feedback"><strong>Send feedback</strong><span class="settings-chevron" aria-hidden="true">↗</span></a>
          <a class="settings-row" href="/faq"><strong>FAQ</strong>${chevron}</a>
        </div>
      </section>
      <section class="settings-group">
        <h2>Legal</h2>
        <div class="settings-card">
          <a class="settings-row" href="/privacy"><strong>Privacy policy</strong>${chevron}</a>
          <a class="settings-row" href="/terms"><strong>Terms of service</strong>${chevron}</a>
          <a class="settings-row" href="/credits"><strong>Credits &amp; licenses</strong>${chevron}</a>
        </div>
      </section>
      ${user && !loading ? `<div class="settings-actions">
        ${registered && enabled ? `<button class="profile-button settings-logout" type="button" data-profile-action="logout" ${busy ? 'disabled' : ''}>Log out</button>` : ''}
        ${canDelete ? '<button class="settings-delete" type="button" data-profile-action="delete-account">Delete account</button>' : ''}
        <p>${method}${date ? ' · Member since ' + date : ''}</p>
      </div>` : ''}
    </div>
    ${canDelete ? accountDeletionDialog() : ''}`;
}

function accountDeletionDialog() {
  return `<dialog class="profile-confirm profile-delete-confirm" aria-labelledby="delete-account-title">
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
    </dialog>`;
}

function updateProfileIdentity() {
  const { user, profile, notice, error, loading } = shellAuth;
  const message = document.querySelector('[data-account-notice]');
  message.textContent = [notice, error].filter(Boolean).join(' ');
  message.hidden = !message.textContent;
  if (loading || !user) return;
  const name = !user.is_anonymous && typeof profile?.username === 'string' ? profile.username.trim() : '';
  const title = document.querySelector('[data-profile-name]');
  if (name && title) {
    title.textContent = name;
    setProfileStyle(document.querySelector('[data-profile-initials]'), title.closest('.profile-card'), profile?.style, profileInitials(name));
    document.querySelector('[data-profile-visibility]').textContent = 'Leaderboard shows “' + name + '”';
  }
  const code = profile?.country_code?.toUpperCase();
  const country = profileCountries.includes(code) ? profileCountryNames.of(code) : '';
  const date = profileDate(user);
  const meta = document.querySelector('[data-profile-meta]');
  if (meta) meta.textContent = [country, date && 'since ' + date].filter(Boolean).join(' · ');
  const settingsName = document.querySelector('[data-settings-name]');
  if (settingsName) {
    settingsName.textContent = name || 'Unavailable';
    setProfileStyle(document.querySelector('[data-settings-avatar]'), null, profile?.style, name ? profileInitials(name) : '—');
    document.querySelector('[data-settings-country]').textContent = country || (profile ? 'Not set' : 'Unavailable');
  }

}

document.addEventListener('click', event => {
  const action = event.target.closest('[data-profile-action]')?.dataset.profileAction;
  switch (action) {
    case 'edit-name': toggleProfileNameEditor(true); break;
    case 'cancel-name': toggleProfileNameEditor(false); break;
    case 'google': {
      const sudoku = new URLSearchParams(location.search).get('sudoku-sign-in') === '1';
      const dailyFlags = new URLSearchParams(location.search).get('daily-flags-sign-in') === '1';
      const sudokuDaily = new URLSearchParams(location.search).get('sudoku-daily-sign-in') === '1';
      const killerDaily = new URLSearchParams(location.search).get('killer-sudoku-daily-sign-in') === '1';
      const killer = new URLSearchParams(location.search).get('killer-sudoku-sign-in') === '1';
      const queens = new URLSearchParams(location.search).get('queens-star-battle-sign-in') === '1';
      const tango = new URLSearchParams(location.search).get('tango-sign-in') === '1';
      const zip = new URLSearchParams(location.search).get('zip-sign-in') === '1';
      const akari = new URLSearchParams(location.search).get('akari-sign-in') === '1';
      const skyscrapers = new URLSearchParams(location.search).get('skyscrapers-sign-in') === '1';
      const hashi = new URLSearchParams(location.search).get('hashi-sign-in') === '1';
      const minesweeper = new URLSearchParams(location.search).get('minesweeper-sign-in') === '1';
      const slitherlink = new URLSearchParams(location.search).get('slitherlink-sign-in') === '1';
      const battleships = new URLSearchParams(location.search).get('battleships-sign-in') === '1';
      const discodoku = new URLSearchParams(location.search).get('discodoku-sign-in') === '1';
      const kakuro = new URLSearchParams(location.search).get('kakuro-sign-in') === '1';
      const nonogram = new URLSearchParams(location.search).get('nonogram-sign-in') === '1';
      const params = new URLSearchParams(location.search);
      const mumla = params.get('mumla-eng-sign-in') === '1' ? '/play/mumla?lang=eng' : params.get('mumla-sign-in') === '1' ? '/play/mumla' : null;
      signInWithGoogle(mumla || (dailyFlags ? '/play/daily-flags' : sudokuDaily ? '/play/sudoku-daily' : killerDaily ? '/play/killer-sudoku-daily' : slitherlink ? '/play/slitherlink' : battleships ? '/play/battleships' : discodoku ? '/play/discodoku' : kakuro ? '/play/kakuro' : akari ? '/play/akari' : skyscrapers ? '/play/skyscrapers' : hashi ? '/play/hashi' : minesweeper ? '/play/minesweeper' : zip ? '/play/zip' : nonogram ? '/play/nonogram' : tango ? '/play/tango' : queens ? '/play/queens-star-battle' : killer ? '/play/killer-sudoku' : sudoku ? '/play/sudoku' : undefined));
      break;
    }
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

function openAccountDeletion() {
  if (!canDeleteShellAccount() || shellAuth.busy || shellAuth.loading) return;
  if (storedAccountId() !== shellAuth.user.id) {
    void loadShellAccount();
    return;
  }
  const dialog = document.querySelector('.profile-delete-confirm');
  if (!dialog || dialog.open) return;
  const form = dialog.querySelector('[data-delete-account-form]');
  form.reset();
  form.dataset.accountId = shellAuth.user.id;
  form.querySelector('[type="submit"]').disabled = true;
  dialog.querySelector('[data-delete-account-identity]').textContent =
    'Account: ' + (shellAuth.user.email || shellAuth.profile?.username || 'Guest account');
  dialog.showModal();
}

document.addEventListener('change', event => {
  if (event.target.id === 'settings-dark-mode') {
    window.setDiscoTheme(event.target.checked ? 'dark' : 'light');
  }
});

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
  const triggers = [...document.querySelectorAll('[data-profile-action="edit-name"]')];
  const trigger = triggers.find(button => button === document.activeElement) ?? triggers.at(-1);
  if (!form || !trigger || !canEditProfileName() || shellAuth.busy || shellAuth.loading) return;
  form.hidden = !open;
  for (const button of triggers) button.setAttribute('aria-expanded', String(open));
  if (open) form.dataset.trigger = String(triggers.indexOf(trigger));
  if (open) {
    const current = shellAuth.profile?.username;
    form.elements.username.value = current || '';
    form.querySelector('.profile-name-error').hidden = true;
    form.elements.username.focus();
    form.elements.username.select();
  } else (triggers[Number(form.dataset.trigger)] ?? trigger).focus();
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
