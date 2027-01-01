// Public browser configuration from the existing disco.games site.
const SUPABASE_URL = 'https://hnsldcynysirhrwahaif.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imhuc2xkY3lueXNpcmhyd2FoYWlmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODkyMTk0MjAsImV4cCI6MjEwNDc5NTQyMH0.SZcaNDF9th-CX9R7M6QNF8OOSAQ36yLiHZNAkv6marI';

const previewGoogleReadOnly = location.protocol === 'https:'
  && (location.hostname === publicRankingsPreviewHost
    || location.hostname === 'disco-games-git-guess-the-war-disco8.vercel.app')
  && ['/', '/mobile-shell'].includes(location.pathname);
const previewOAuthRedirect = previewGoogleReadOnly ? location.origin + '/mobile-shell' : null;
const authStorageKey = previewGoogleReadOnly ? 'disco-preview-google-auth-v1'
  : 'sb-' + new URL(SUPABASE_URL).hostname.split('.')[0] + '-auth-token';
const authAttemptKey = 'disco-google-attempt';
const guestSwitchStorageKey = 'disco-guest-google-switch-v1';
const authCookieLimit = 10;
const authCookieSize = 3000;
const authCookieMaxAge = 60 * 60 * 24 * 400;
const productionAuthOrigin = 'https://hnsldcynysirhrwahaif.supabase.co';
const sharesGameSession = location.protocol === 'https:' && location.hostname === 'www.disco.games';
const authEnabled = sharesGameSession
  ? SUPABASE_URL === productionAuthOrigin
  : previewGoogleReadOnly || SUPABASE_URL !== productionAuthOrigin;
const shellAuth = { enabled: authEnabled, loading: true, rechecking: false, busy: false, user: null, profile: null, privateClient: null, error: '', notice: '' };
let authClient;
let authRevision = 0;
let verifiedHomeToken = null;
let accountLoadRevision = null;
let accountLoadTimer = null;
let hadSession = false;
let accountDeletionInFlight = false;
const deletionNoticeKey = 'disco-account-deleted-v1';

function readGameCookie(key) {
  return document.cookie.split('; ').find(part => part.startsWith(key + '='))?.slice(key.length + 1);
}

function writeGameCookie(key, value, maxAge) {
  document.cookie = `${key}=${value}; Path=/; Max-Age=${maxAge}; SameSite=Lax; Secure; Domain=.disco.games`;
}

const shellAuthStorage = {
  getItem(key) {
    // The SDK's PKCE verifier and any auxiliary records stay in this tab.
    if (key !== authStorageKey) return sessionStorage.getItem(key);
    if (sharesGameSession) {
      let encoded = '';
      for (let index = 0; index < authCookieLimit; index++) {
        const part = readGameCookie(`${key}.${index}`);
        if (!part) break;
        encoded += part;
      }
      if (encoded) {
        try { return decodeURIComponent(encoded); } catch { return null; }
      }
    }
    return previewGoogleReadOnly ? sessionStorage.getItem(key) : localStorage.getItem(key);
  },
  setItem(key, value) {
    if (key !== authStorageKey) return sessionStorage.setItem(key, value);
    const session = JSON.parse(value);
    // Games need the Supabase session, not credentials for the Google API.
    delete session.provider_token;
    delete session.provider_refresh_token;
    const stored = JSON.stringify(session);
    if (previewGoogleReadOnly) {
      if (!session.user || session.user.is_anonymous) throw new Error('Registered account required');
      return sessionStorage.setItem(key, stored);
    }
    if (!sharesGameSession) return localStorage.setItem(key, stored);

    const encoded = encodeURIComponent(stored);
    const count = Math.ceil(encoded.length / authCookieSize);
    if (count > authCookieLimit) throw new Error('Shared session is too large');

    for (let index = 0; index < authCookieLimit; index++) {
      const start = index * authCookieSize;
      const part = encoded.slice(start, start + authCookieSize);
      if (part || readGameCookie(`${key}.${index}`)) {
        writeGameCookie(`${key}.${index}`, part, part ? authCookieMaxAge : 0);
      }
    }
    localStorage.removeItem(key);
    if (this.getItem(key) !== stored) throw new Error('Could not store shared session');
  },
  removeItem(key) {
    if (key !== authStorageKey || previewGoogleReadOnly) return sessionStorage.removeItem(key);
    if (sharesGameSession) {
      for (let index = 0; index < authCookieLimit; index++) {
        if (readGameCookie(`${key}.${index}`)) writeGameCookie(`${key}.${index}`, '', 0);
      }
    }
    localStorage.removeItem(key);
    if (this.getItem(key)) throw new Error('Could not remove session');
  }
};

async function readOnlyShellFetch(input, init = {}) {
  const request = new Request(input, init);
  const url = new URL(request.url);
  if (url.origin !== productionAuthOrigin) throw new Error('Unexpected Disco Games API origin');

  if (['/rest/v1/rpc/disco_leaderboard_page', '/rest/v1/rpc/disco_home_snapshot', '/rest/v1/rpc/disco_mumla_board', '/rest/v1/rpc/disco_mumla_snapshot'].includes(url.pathname) && request.method === 'GET') {
    return fetch(request, { credentials: 'omit', redirect: 'error', cache: 'no-store' });
  }
  if (url.pathname === '/rest/v1/rpc/disco_profile_day_games' && request.method === 'GET') {
    return fetch(request, { credentials: 'omit', redirect: 'error', cache: 'no-store' });
  }
  if (url.pathname === '/rest/v1/rpc/disco_profile_styles' && request.method === 'GET') {
    return fetch(request, { credentials: 'omit', redirect: 'error', cache: 'no-store' });
  }
  if (sharesGameSession && !previewGoogleReadOnly && SUPABASE_URL === productionAuthOrigin &&
      url.pathname === '/rest/v1/rpc/disco_daily_customize' && !url.search && request.method === 'POST' &&
      request.headers.get('authorization')?.startsWith('Bearer ')) {
    const body = await request.clone().json();
    if (!body || Object.keys(body).length !== 1 || !validDailySelection(body.p_games)) throw new Error('Invalid Daily Disco selection');
    return fetch(request, { credentials: 'omit', redirect: 'error', cache: 'no-store' });
  }
  if (sharesGameSession && !previewGoogleReadOnly && SUPABASE_URL === productionAuthOrigin &&
      url.pathname === '/rest/v1/rpc/disco_set_profile_style' && !url.search && request.method === 'POST' &&
      request.headers.get('authorization')?.startsWith('Bearer ')) {
    const params = await request.clone().json();
    if (!params || Array.isArray(params) || Object.keys(params).length !== 2 ||
        !Object.hasOwn(params, 'p_initials') || !Object.hasOwn(params, 'p_color') ||
        (params.p_initials !== null && !validProfileInitials(params.p_initials)) ||
        (params.p_color !== null && !discoProfileColors.has(params.p_color))) throw new Error('Invalid appearance request');
    return fetch(request, { credentials: 'omit', redirect: 'error', cache: 'no-store' });
  }
  const readTable = ['/rest/v1/profiles', '/rest/v1/completed_players', '/rest/v1/flag_completed']
    .includes(url.pathname);
  const readRPC = [
    '/rest/v1/rpc/disco_profile_activity', '/rest/v1/rpc/disco_killer_stats', '/rest/v1/rpc/disco_killer_hard_stats', '/rest/v1/rpc/disco_killer_daily_stats', '/rest/v1/rpc/disco_killer_daily_hard_stats', '/rest/v1/rpc/disco_sudoku_daily_stats', '/rest/v1/rpc/disco_sudoku_daily_hard_stats', '/rest/v1/rpc/disco_daily_flags_stats',
    '/rest/v1/rpc/disco_nonogram_stats', '/rest/v1/rpc/disco_nonogram_hard_stats', '/rest/v1/rpc/disco_kakuro_stats', '/rest/v1/rpc/disco_kakuro_hard_stats', '/rest/v1/rpc/disco_discodoku_stats', '/rest/v1/rpc/disco_discodoku_hard_stats', '/rest/v1/rpc/disco_battleships_stats', '/rest/v1/rpc/disco_battleships_hard_stats', '/rest/v1/rpc/disco_slitherlink_stats', '/rest/v1/rpc/disco_slitherlink_hard_stats', '/rest/v1/rpc/disco_sudoku_stats', '/rest/v1/rpc/disco_sudoku_hard_stats',
    '/rest/v1/rpc/disco_queens_stats', '/rest/v1/rpc/disco_queens_hard_stats', '/rest/v1/rpc/disco_hashi_stats', '/rest/v1/rpc/disco_hashi_hard_stats', '/rest/v1/rpc/disco_skyscrapers_stats', '/rest/v1/rpc/disco_skyscrapers_hard_stats', '/rest/v1/rpc/disco_akari_stats', '/rest/v1/rpc/disco_akari_hard_stats', '/rest/v1/rpc/disco_minesweeper_stats', '/rest/v1/rpc/disco_minesweeper_hard_stats', '/rest/v1/rpc/disco_zip_stats', '/rest/v1/rpc/disco_zip_hard_stats', '/rest/v1/rpc/disco_tango_stats', '/rest/v1/rpc/disco_tango_hard_stats',
    '/rest/v1/rpc/disco_public_player_card', '/rest/v1/rpc/disco_mumla_player_card',
    '/rest/v1/rpc/vocab_get_leaderboard',
    '/rest/v1/rpc/bpo_my_progress', '/rest/v1/rpc/bpo_get_leaderboard',
    '/rest/v1/rpc/hpo_my_progress', '/rest/v1/rpc/hpo_get_leaderboard',
    '/rest/v1/rpc/fpo_my_progress', '/rest/v1/rpc/fpo_get_leaderboard',
    '/rest/v1/rpc/stadiums_my_progress', '/rest/v1/rpc/stadiums_get_leaderboard',
    '/rest/v1/rpc/countries_my_progress', '/rest/v1/rpc/countries_get_leaderboard',
    '/rest/v1/rpc/capitals_my_progress', '/rest/v1/rpc/capitals_get_leaderboard',
    '/rest/v1/rpc/get_leaderboard', '/rest/v1/rpc/get_flag_leaderboard',
    '/rest/v1/rpc/ap_get_leaderboard', '/rest/v1/rpc/get_my_flag_rewards',
    '/rest/v1/rpc/ap_my_progress', '/rest/v1/rpc/gw_get_leaderboard', '/rest/v1/rpc/gw_my_progress',
    '/rest/v1/rpc/mumla_my_stats', '/rest/v1/rpc/mumla_get_leaderboard', '/rest/v1/rpc/mumla_eng_my_stats', '/rest/v1/rpc/mumla_eng_get_leaderboard', '/rest/v1/rpc/ue_my_progress', '/rest/v1/rpc/ue_get_leaderboard', '/rest/v1/rpc/f1_my_progress', '/rest/v1/rpc/f1_get_leaderboard', '/rest/v1/rpc/us_state_my_progress', '/rest/v1/rpc/us_state_get_leaderboard', '/rest/v1/rpc/tc_my_progress', '/rest/v1/rpc/tc_get_leaderboard', '/rest/v1/rpc/el_my_progress', '/rest/v1/rpc/el_get_leaderboard', '/rest/v1/rpc/bp_my_progress', '/rest/v1/rpc/bp_get_leaderboard', '/rest/v1/rpc/mv_my_progress', '/rest/v1/rpc/mv_get_leaderboard', '/rest/v1/rpc/ar_my_progress', '/rest/v1/rpc/ar_get_leaderboard', '/rest/v1/rpc/fk_my_progress', '/rest/v1/rpc/fk_get_leaderboard', '/rest/v1/rpc/disco_overall_leaderboard'
  ].includes(url.pathname);
  const authRead = url.pathname === '/auth/v1/user' && request.method === 'GET';
  const grant = url.searchParams.get('grant_type');
  const authSession = request.method === 'POST' && (
    (url.pathname === '/auth/v1/token' && ['pkce', 'refresh_token'].includes(grant))
    || (url.pathname === '/auth/v1/logout' && url.searchParams.get('scope') === 'local')
  );
  // Allow only the specific account writes below, on the real production site.
  // The server determines the target user from the verified JWT.
  if (sharesGameSession && !previewGoogleReadOnly && SUPABASE_URL === productionAuthOrigin
      && url.pathname === '/rest/v1/rpc/disco_set_display_name'
      && !url.search && request.method === 'POST') {
    const params = await request.clone().json();
    if (!params || Object.keys(params).length !== 1 || typeof params.p_username !== 'string') {
      throw new Error('Invalid display name request');
    }
    return fetch(request, { credentials: 'omit', redirect: 'error', cache: 'no-store' });
  }
  // The audited no-argument RPC derives its target exclusively from auth.uid().
  if (accountDeletionInFlight && sharesGameSession && !previewGoogleReadOnly &&
      SUPABASE_URL === productionAuthOrigin && url.pathname === '/rest/v1/rpc/delete_my_account' &&
      !url.search && request.method === 'POST' && request.headers.get('authorization')?.startsWith('Bearer ')) {
    const params = await request.clone().json();
    if (!params || Array.isArray(params) || typeof params !== 'object' || Object.keys(params).length !== 0) {
      throw new Error('Invalid account deletion request');
    }
    return fetch(request, { credentials: 'omit', redirect: 'error', cache: 'no-store' });
  }
  // Only authenticated Google identity linking on the production origin.
  const linkGoogle = sharesGameSession && !previewGoogleReadOnly &&
    url.pathname === '/auth/v1/user/identities/authorize' && request.method === 'GET' &&
    url.searchParams.get('provider') === 'google' &&
    url.searchParams.get('redirect_to') === location.origin &&
    url.searchParams.get('code_challenge_method') === 's256' &&
    /^[A-Za-z0-9_-]{43,128}$/.test(url.searchParams.get('code_challenge') || '') &&
    request.headers.get('authorization')?.startsWith('Bearer ');
  if (linkGoogle) return fetch(request, { credentials: 'omit', redirect: 'error', cache: 'no-store' });
  if (authRead || authSession || ((readTable || readRPC) && request.method === 'GET')) {
    return fetch(request, { credentials: 'omit', redirect: 'error', cache: 'no-store' });
  }
  if (readRPC && request.method === 'POST') {
    const params = await request.json();
    for (const [name, value] of Object.entries(params)) {
      if (value !== null) url.searchParams.set(name, String(value));
    }
    const headers = new Headers(request.headers);
    headers.delete('content-type');
    return fetch(url, {
      method: 'GET', headers, signal: request.signal, credentials: 'omit', redirect: 'error', cache: 'no-store'
    });
  }
  throw new Error('This API operation is disabled in Disco Games');
}

function updateShellAuth(fields) {
  const wasLoading = shellAuth.loading;
  const wasRechecking = shellAuth.rechecking;
  const previousUser = shellAuth.user;
  const previousAccount = previousUser?.id;
  const previousClient = shellAuth.privateClient;
  Object.assign(shellAuth, fields);
  if (!shellAuth.user) {
    verifiedHomeToken = null;
    shellAuth.rechecking = false;
  }
  if (['#profile', '#settings', '#google-sign-in'].includes(location.hash)) render();
  const homeKind = document.querySelector('[data-home-kind]')?.dataset.homeKind
    ?? (document.querySelector('.home-returning') ? 'registered' : null);
  const identityChanged = previousAccount !== shellAuth.user?.id ||
    previousUser?.is_anonymous !== shellAuth.user?.is_anonymous;
  if (wasLoading !== shellAuth.loading || identityChanged) updateLibraryAccount();
  if (homeKind && (homeKind !== homeViewKind() || (homeKind === 'guest' && identityChanged))) render();
  else if (homeKind === 'guest') updateGuestHomeControls();
  else if (homeKind === 'registered') {
    if (wasLoading !== shellAuth.loading || identityChanged) updateHome();
    else if (typeof homeState !== 'undefined' && homeState?.root.isConnected) {
      // Profile/style completion only changes the header; it must not cancel
      // an already-running snapshot or reset the personalized Home.
      if (Object.hasOwn(fields, 'profile')) renderHomeSummary(homeState);
      if (previousClient !== shellAuth.privateClient || (wasRechecking && !shellAuth.rechecking)) refreshHome(homeState);
    }
  }
  if ((wasLoading !== shellAuth.loading || previousAccount !== shellAuth.user?.id || Object.hasOwn(fields, 'profile')) &&
      document.getElementById('ranking-results')) loadRankings();
  if ((wasLoading !== shellAuth.loading || previousAccount !== shellAuth.user?.id) &&
      document.getElementById('public-player')) loadPublicPlayer();
}

// The hint is never used to authenticate. Only preserve an already verified
// registered Home in this document when the exact, still-valid token matches.
// No tokens, profiles or progress are added to persistent browser storage.
function storedSessionMatches(session) {
  try {
    const stored = JSON.parse(shellAuthStorage.getItem(authStorageKey));
    return Boolean(session?.access_token && stored?.access_token === session.access_token &&
      stored.user?.id === session.user?.id &&
      stored.user?.is_anonymous === session.user?.is_anonymous);
  } catch { return false; }
}

function matchingVerifiedHomeSession(session) {
  if (!session?.access_token || session.access_token !== verifiedHomeToken ||
      session.user?.id !== shellAuth.user?.id || session.user?.is_anonymous !== false ||
      !Number.isFinite(session.expires_at) || session.expires_at <= Date.now()/1000 + 5) return false;
  return storedSessionMatches(session);
}

function scheduleShellAccountLoad() {
  if (accountDeletionInFlight) return;
  clearTimeout(accountLoadTimer);
  accountLoadTimer = setTimeout(() => {
    accountLoadTimer = null;
    if (accountLoadRevision !== authRevision && !accountDeletionInFlight) void loadShellAccount();
  }, 0);
}

async function loadShellAccount() {
  if (accountDeletionInFlight) return;
  const revision = ++authRevision;
  accountLoadRevision = revision;
  let preserve = false;
  if (!shellAuth.loading && !shellAuth.busy && shellAuth.user?.is_anonymous === false &&
      shellAuth.privateClient && document.querySelector('.home-returning')) {
    try { preserve = matchingVerifiedHomeSession(JSON.parse(shellAuthStorage.getItem(authStorageKey))); }
    catch { /* Treat an unreadable session as an identity transition. */ }
  }
  if (preserve) updateShellAuth({ rechecking: true, error: '' });
  else updateShellAuth({ loading: true, rechecking: false, user: null, profile: null, privateClient: null, error: '' });
  let verified = false;
  try {
    const { data: { session }, error } = await authClient.auth.getSession();
    if (error) throw error;
    if (revision !== authRevision) return;
    if (!session) {
      const ended = hadSession && !shellAuth.busy && !shellAuth.notice;
      hadSession = false;
      updateShellAuth({
        user: null, profile: null, privateClient: null, rechecking: false,
        notice: ended
          ? 'Your session ended. Sign in again to continue.' : shellAuth.notice
      });
      return;
    }
    hadSession = true;
    if (preserve && !matchingVerifiedHomeSession(session)) {
      preserve = false;
      updateShellAuth({ loading: true, rechecking: false, user: null, profile: null, privateClient: null });
    }
    // A cookie is not proof of identity. Validate the session before showing account details.
    const { data: { user }, error: userError } = await authClient.auth.getUser(session.access_token);
    if (userError) throw userError;
    if (!user || user.id !== session.user?.id || (previewGoogleReadOnly && user.is_anonymous)) throw new Error('Session user mismatch');
    if (revision !== authRevision) return;
    if (!storedSessionMatches(session) || (preserve && user.is_anonymous !== false)) {
      // Another tab changed storage during the network check. Do not display
      // or fetch any more data for the old account.
      updateShellAuth({ loading: true, rechecking: false, user: null, profile: null, privateClient: null });
      throw new Error('Stored session changed during verification');
    }
    verified = true;
    verifiedHomeToken = session.access_token;
    // Acquire a client bound to this verified token. A pending private request
    // must not pick up a different identity from mutable session storage.
    const privateClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      accessToken: async () => session.access_token,
      ...((previewGoogleReadOnly || sharesGameSession) && { global: { fetch: readOnlyShellFetch } })
    });
    // Verified identity unlocks Home now, not after two optional profile reads.
    const onHome = Boolean(document.querySelector('[data-home-kind], .home-returning')) &&
      !['mumla-sign-in','mumla-eng-sign-in','guest-sign-in'].some(key => new URL(location.href).searchParams.has(key));
    updateShellAuth({ user, privateClient, rechecking: false, ...(onHome ? { loading: false } : {}) });
    if (user.is_anonymous) return;

    const profileAtStart = shellAuth.profile;
    const profileRequest = privateClient.from('profiles')
      .select('username, country_code').eq('user_id', user.id).maybeSingle();
    const styleRequest = Promise.resolve().then(() =>
      privateClient.rpc('disco_profile_styles', {}, { get: true })).catch(() => null);
    const [{ data: profile, error: profileError }, styleResult] =
      await Promise.all([profileRequest, styleRequest]);
    if (profileError) throw profileError;
    if (profile && !styleResult?.error && styleResult?.data &&
        typeof styleResult.data === 'object' && !Array.isArray(styleResult.data)) {
      profile.style = normalizeProfileStyle(styleResult.data);
    }
    if (revision === authRevision && shellAuth.profile === profileAtStart) updateShellAuth({ profile });
  } catch (error) {
    if (revision !== authRevision) return;
    if (!verified) updateShellAuth({ user: null, profile: null, privateClient: null, rechecking: false, loading: true });
    if (!verified && (error.status === 401 || ['session_not_found', 'refresh_token_not_found', 'refresh_token_already_used', 'bad_jwt', 'user_not_found'].includes(error.code))) {
      try {
        const { error: clearError } = await authClient.auth.signOut({ scope: 'local' });
        if (clearError) throw clearError;
        if (revision === authRevision) updateShellAuth({ user: null, profile: null, notice: 'Your session ended. Sign in again to continue.' });
      } catch {
        if (revision === authRevision) updateShellAuth({ user: null, profile: null, error: 'Could not clear the expired session. Try again.' });
      }
    } else {
      updateShellAuth({
        user: verified ? shellAuth.user : null, profile: verified ? shellAuth.profile : null,
        error: 'Could not load your account. Check your connection and try again.'
      });
    }
  } finally {
    if (accountLoadRevision === revision) accountLoadRevision = null;
    if (revision === authRevision) {
      updateShellAuth({ loading: false, rechecking: false });
      const url = new URL(location.href);
      if (startRequestedGuestSignIn(url, verified)) return;
      if (url.searchParams.get('mumla-eng-sign-in') === '1') {
        url.searchParams.delete('mumla-eng-sign-in');
        history.replaceState(null, '', url);
        if (verified) location.replace('/play/mumla?lang=eng');
        else if (!shellAuth.error) void signInWithGoogle('/play/mumla?lang=eng');
      } else if (url.searchParams.get('mumla-sign-in') === '1') {
        url.searchParams.delete('mumla-sign-in');
        history.replaceState(null, '', url);
        if (verified) location.replace('/play/mumla');
        else if (!shellAuth.error) void signInWithGoogle('/play/mumla');
      }
    }
  }
}

// Keep guest OAuth credentials separate until a registered account is verified.
function clearGuestSwitchStorage() {
  for (let i = sessionStorage.length - 1; i >= 0; i--) {
    const key = sessionStorage.key(i);
    if (key === guestSwitchStorageKey || key?.startsWith(guestSwitchStorageKey + '-')) sessionStorage.removeItem(key);
  }
}

function createGuestSwitchClient() {
  if (!sharesGameSession || previewGoogleReadOnly) throw new Error('Guest switching is production only');
  return window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { fetch: readOnlyShellFetch },
    auth: {
      storage: {
        getItem: key => sessionStorage.getItem(key),
        setItem: (key, value) => sessionStorage.setItem(key, value),
        removeItem: key => sessionStorage.removeItem(key)
      },
      storageKey: guestSwitchStorageKey, persistSession: true,
      autoRefreshToken: false, detectSessionInUrl: false, flowType: 'pkce'
    }
  });
}

function allowedGuestReturn(path) {
  if (typeof path !== 'string') return null;
  if (path === '/play/mumla-eng' || path === '/play/mumla?lang=eng') return '/play/mumla?lang=eng';
  if (path === '/play/flag-quiz') path = '/play/flags';
  if (path === '/play/guess-the-career') path = '/play/careers';
  if (path === '/play/guess-the-airport') path = '/play/airports';
  if (games.some(game => game.url === path)) return path;
  // Shell destinations are same-origin, hash-only routes. Never accept arbitrary URLs.
  if (path === '/' || /^\/#(?:[a-z0-9-]+)(?:\/[a-z0-9-]+)?$/.test(path) &&
      !['/#google-sign-in', '/#view'].includes(path)) return path;
  return null;
}

function guestReturnPath() {
  return allowedGuestReturn(new URL(location.href).searchParams.get('guest-return'));
}

// The header link carries a one-shot intent, not an authentication credential.
// Start the same existing guest-link flow only after the account has been verified.
function startRequestedGuestSignIn(url, verified) {
  if (!sharesGameSession || previewGoogleReadOnly || url.pathname !== '/' ||
      url.hash !== '#google-sign-in' || url.searchParams.get('guest-sign-in') !== '1') return false;
  const returnPath = allowedGuestReturn(url.searchParams.get('guest-return'));
  url.searchParams.delete('guest-sign-in');
  history.replaceState(null, '', url);
  if (verified && shellAuth.user?.is_anonymous === true && !shellAuth.error) {
    void signInWithGoogle(returnPath, true);
  } else if (verified && shellAuth.user && shellAuth.user.is_anonymous === false) {
    location.replace(returnPath || '/#profile');
  } else {
    updateShellAuth({ notice: 'Google sign-in could not start. Open Profile to try again, or return to your game.' });
  }
  return true;
}

function storedAccountId() {
  try { return JSON.parse(shellAuthStorage.getItem(authStorageKey))?.user?.id || null; }
  catch { return null; }
}

function isLinkedGoogleUser(user, id) {
  return user?.id === id && user.is_anonymous === false &&
    Array.isArray(user.identities) && user.identities.some(identity => identity.provider === 'google');
}

// A hash-only OAuth return may stay in the current document. startShellAuth
// stops initialization after a successful redirect, so boot a fresh shell
// even when the cleaned callback URL already equals the requested destination.
function navigateAfterGoogleReturn(path) {
  const target = new URL(path, location.origin);
  if (target.origin !== location.origin) throw new Error('Unexpected Google return destination');
  if (target.pathname === location.pathname && target.search === location.search) {
    history.replaceState(null, '', target.href);
    location.reload();
  } else {
    location.replace(target.href);
  }
}

async function finishGuestLink(code, attempt) {
  if (!sharesGameSession || previewGoogleReadOnly || !authClient ||
      storedAccountId() !== attempt.linkGuestId) throw new Error('Guest account changed');
  await authClient.auth.stopAutoRefresh();
  try {
    // Drop the temporary copy of the guest session, not its PKCE verifier.
    // The returned token must be verified before touching shared cookies.
    sessionStorage.removeItem(guestSwitchStorageKey);
    const client = createGuestSwitchClient();
    const { data, error } = await client.auth.exchangeCodeForSession(code, { flowId: attempt.flowId });
    if (error || !data?.session || data.session.user?.id !== attempt.linkGuestId ||
        data.user?.id !== attempt.linkGuestId) throw new Error('Google returned a different account');

    let session = data.session;
    let verified = await client.auth.getUser(session.access_token);
    if (verified.error || !isLinkedGoogleUser(verified.data?.user, attempt.linkGuestId)) {
      throw new Error('Google identity not verified');
    }
    // Linking can leave the anonymous claim in an older access token.
    const refreshed = await client.auth.refreshSession();
    if (refreshed.error || !refreshed.data?.session ||
        refreshed.data.session.user?.id !== attempt.linkGuestId ||
        refreshed.data.session.user.is_anonymous !== false) throw new Error('Linked session unavailable');
    session = refreshed.data.session;
    verified = await client.auth.getUser(session.access_token);
    if (verified.error || !isLinkedGoogleUser(verified.data?.user, attempt.linkGuestId)) {
      throw new Error('Linked account not verified');
    }
    const previous = shellAuthStorage.getItem(authStorageKey);
    if (storedAccountId() !== attempt.linkGuestId) throw new Error('Guest account changed');
    try {
      shellAuthStorage.setItem(authStorageKey, JSON.stringify({ ...session, user: verified.data.user }));
    } catch (error) {
      shellAuthStorage.setItem(authStorageKey, previous);
      throw error;
    }
    clearGuestSwitchStorage();
    navigateAfterGoogleReturn(allowedGuestReturn(attempt.returnToGame) || '/#profile');
    return true;
  } catch (error) {
    await authClient.auth.startAutoRefresh();
    throw error;
  }
}

// A confirmed identity conflict means the user chose an existing Google account.
// Start a separate OAuth sign-in, keeping the live guest session until success.
async function startExistingGoogleSignIn(attempt) {
  if (!sharesGameSession || previewGoogleReadOnly || !authClient ||
      storedAccountId() !== attempt.linkGuestId) throw new Error('Guest account changed');
  const current = await authClient.auth.getSession();
  const guest = current.data?.session;
  if (current.error || guest?.user?.id !== attempt.linkGuestId || guest.user.is_anonymous !== true) {
    throw new Error('Guest session changed');
  }
  const verified = await authClient.auth.getUser(guest.access_token);
  if (verified.error || verified.data?.user?.id !== attempt.linkGuestId ||
      verified.data.user.is_anonymous !== true || storedAccountId() !== attempt.linkGuestId) {
    throw new Error('Guest account not verified');
  }
  clearGuestSwitchStorage();
  const client = createGuestSwitchClient();
  const result = await client.auth.signInWithOAuth({
    provider: 'google', options: { redirectTo: location.origin, skipBrowserRedirect: true }
  });
  if (result.error || !result.data?.url || !result.data.flowId) throw new Error('Google redirect unavailable');
  const destination = new URL(result.data.url);
  if (destination.origin !== SUPABASE_URL && destination.origin !== 'https://accounts.google.com') {
    throw new Error('Unexpected Google redirect');
  }
  if (storedAccountId() !== attempt.linkGuestId) throw new Error('Guest account changed');
  sessionStorage.setItem(authAttemptKey, JSON.stringify({
    flowId: result.data.flowId, started: Date.now(), existingGuestId: attempt.linkGuestId,
    conflictAt: Date.now(), returnToGame: allowedGuestReturn(attempt.returnToGame)
  }));
  location.assign(destination);
  return true;
}

async function finishExistingGoogleSignIn(code, attempt) {
  if (!sharesGameSession || previewGoogleReadOnly || !authClient ||
      storedAccountId() !== attempt.existingGuestId) throw new Error('Guest account changed');
  await authClient.auth.stopAutoRefresh();
  try {
    const current = JSON.parse(shellAuthStorage.getItem(authStorageKey));
    if (current?.user?.id !== attempt.existingGuestId || current.user.is_anonymous !== true) {
      throw new Error('Guest session changed');
    }
    const client = createGuestSwitchClient();
    const { data, error } = await client.auth.exchangeCodeForSession(code, { flowId: attempt.flowId });
    if (error || !data?.session || !data.user?.id || data.session.user?.id !== data.user.id ||
        data.user.is_anonymous !== false) throw new Error('Google session unavailable');
    const verified = await client.auth.getUser(data.session.access_token);
    if (verified.error || !isLinkedGoogleUser(verified.data?.user, data.user.id)) {
      throw new Error('Google account not verified');
    }
    // If a different Google identity was chosen in the second OAuth step and
    // created a new account, do not discard guest progress into that account.
    // The creation date comes from the authenticated server user, not OAuth input.
    const created = Date.parse(verified.data.user.created_at);
    if (!Number.isFinite(created) || !Number.isFinite(attempt.conflictAt) ||
        created >= attempt.conflictAt) throw new Error('Choose an existing Google account');
    const previous = shellAuthStorage.getItem(authStorageKey);
    const latest = JSON.parse(previous);
    if (latest?.user?.id !== attempt.existingGuestId || latest.user.is_anonymous !== true) {
      throw new Error('Guest account changed');
    }
    try {
      shellAuthStorage.setItem(authStorageKey, JSON.stringify({ ...data.session, user: verified.data.user }));
    } catch (error) {
      shellAuthStorage.setItem(authStorageKey, previous);
      throw error;
    }
    clearGuestSwitchStorage();
    navigateAfterGoogleReturn(allowedGuestReturn(attempt.returnToGame) || '/#profile');
    return true;
  } catch (error) {
    await authClient.auth.startAutoRefresh();
    throw error;
  }
}

async function completeGoogleReturn() {
  const url = new URL(location.href);
  const fragment = new URLSearchParams(url.hash.slice(1));
  const oauthFields = ['code', 'error', 'error_code', 'error_description', 'sb_flow_id', 'access_token',
    'refresh_token', 'provider_token', 'provider_refresh_token', 'expires_at', 'expires_in', 'token_type'];
  if (!oauthFields.some(key => url.searchParams.has(key) || fragment.has(key))) return;

  const code = url.searchParams.get('code');
  const hasError = ['error', 'error_code', 'error_description'].some(key => url.searchParams.has(key) || fragment.has(key));
  const flowId = url.searchParams.get('sb_flow_id');
  const errorCode = url.searchParams.get('error_code') || fragment.get('error_code');
  for (const key of oauthFields) url.searchParams.delete(key);
  if (oauthFields.some(key => fragment.has(key))) url.hash = '';
  url.hash ||= '#profile';
  history.replaceState(null, '', url);

  try {
    const attempt = JSON.parse(sessionStorage.getItem(authAttemptKey));
    sessionStorage.removeItem(authAttemptKey);
    if (!attempt?.flowId || (flowId && flowId !== attempt.flowId) ||
        Date.now() - attempt.started > 15 * 60 * 1000) {
      throw new Error('Google sign-in did not complete');
    }
    if (attempt.linkGuestId && hasError && errorCode === 'identity_already_exists' && !code) {
      return await startExistingGoogleSignIn(attempt);
    }
    if (hasError || !code) throw new Error('Google sign-in did not complete');
    // Reject callbacks initiated by obsolete account-switching code.
    if (attempt.guestId || attempt.switchGuestId) throw new Error('Restart Google sign-in');
    if (attempt.linkGuestId) return await finishGuestLink(code, attempt);
    if (attempt.existingGuestId) return await finishExistingGoogleSignIn(code, attempt);
    if (storedAccountId()) throw new Error('An existing account must not be replaced');
    const { data, error } = await authClient.auth.exchangeCodeForSession(code, { flowId: attempt.flowId });
    if (error || !data.session || data.user?.is_anonymous) {
      throw new Error('Google session could not be established');
    }
    if (attempt.returnToDailyFlags === true || attempt.returnToSudokuDaily === true || attempt.returnToKillerDaily === true || attempt.returnToSlitherlink === true || attempt.returnToBattleships === true || attempt.returnToDiscodoku === true || attempt.returnToKakuro === true || attempt.returnToAkari === true || attempt.returnToSkyscrapers === true || attempt.returnToHashi === true || attempt.returnToMinesweeper === true || attempt.returnToZip === true || attempt.returnToNonogram === true || attempt.returnToTango === true || attempt.returnToQueens === true || attempt.returnToSudoku === true || attempt.returnToKiller === true) {
      const puzzle = attempt.returnToDailyFlags === true ? 'daily-flags' : attempt.returnToSudokuDaily === true ? 'sudoku-daily' : attempt.returnToKillerDaily === true ? 'killer-sudoku-daily' : attempt.returnToSlitherlink === true ? 'slitherlink' : attempt.returnToBattleships === true ? 'battleships' : attempt.returnToDiscodoku === true ? 'discodoku' : attempt.returnToKakuro === true ? 'kakuro' : attempt.returnToAkari === true ? 'akari' : attempt.returnToSkyscrapers === true ? 'skyscrapers' : attempt.returnToHashi === true ? 'hashi' : attempt.returnToMinesweeper === true ? 'minesweeper' : attempt.returnToZip === true ? 'zip' : attempt.returnToNonogram === true ? 'nonogram' : attempt.returnToTango === true ? 'tango' : attempt.returnToQueens === true ? 'queens-star-battle' : attempt.returnToKiller === true ? 'killer-sudoku' : 'sudoku';
      try { sessionStorage.setItem('disco-' + puzzle + '-google-return', String(Date.now())); } catch { /* Continue without draft transfer. */ }
      location.replace('/play/' + puzzle);
      return true;
    }
    if (attempt.returnToMumlaEng === true) location.replace('/play/mumla?lang=eng');
    else if (attempt.returnToMumla === true) location.replace('/play/mumla');
    else if (attempt.returnToHome === true) {
      navigateAfterGoogleReturn(previewOAuthRedirect || location.origin + '/');
      return true;
    } else updateShellAuth({ notice: 'Signed in with Google.' });
  } catch {
    try {
      sessionStorage.removeItem(authAttemptKey);
      clearGuestSwitchStorage();
    } catch {}
    updateShellAuth({ notice: 'Google sign-in did not finish. Try again or keep playing with your current account.' });
  }
  return false;
}

async function startShellAuth() {
  if (!authEnabled) {
    await completeGoogleReturn();
    updateShellAuth({ loading: false, notice: 'Google sign-in is disabled in this preview.' });
    return;
  }
  try {
    const sdk = window.supabase;
    if (!sdk) throw new Error('Account library unavailable');
    hadSession = Boolean(shellAuthStorage.getItem(authStorageKey));
    if (sharesGameSession) {
      try {
        if (sessionStorage.getItem(deletionNoticeKey) === '1') {
          sessionStorage.removeItem(deletionNoticeKey);
          updateShellAuth({ notice: 'Your Disco Games account has been deleted.' });
        }
      } catch { /* A missing notice must not prevent account loading. */ }
    }
    authClient = sdk.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      ...((previewGoogleReadOnly || sharesGameSession) && { global: { fetch: readOnlyShellFetch } }),
      auth: {
        storage: shellAuthStorage, storageKey: authStorageKey, persistSession: true,
        autoRefreshToken: true, detectSessionInUrl: false, flowType: 'pkce'
      }
    });
    if (await completeGoogleReturn()) return;
    authClient.auth.onAuthStateChange((event, session) => {
      if (accountDeletionInFlight) return;
      // Clear private state before rendering an identity transition. Defer SDK
      // calls until its auth callback has returned.
      if (event === 'SIGNED_OUT' || session?.user?.id !== shellAuth.user?.id ||
          (session?.user && session.user.is_anonymous !== shellAuth.user?.is_anonymous) ||
          (shellAuth.user && verifiedHomeToken && session?.access_token !== verifiedHomeToken)) {
        ++authRevision;
        updateShellAuth({ loading: true, rechecking: false, user: null, profile: null, privateClient: null });
      }
      scheduleShellAccountLoad();
    });
  } catch {
    // Even when the SDK fails to load, strip OAuth material from the address.
    await completeGoogleReturn();
    updateShellAuth({ loading: false, error: 'Account service is unavailable. Reload the page to try again.' });
  }
}

async function signInWithGoogle(returnPath, switchGuest = false) {
  if (!authClient || shellAuth.busy || shellAuth.loading) return;
  if (switchGuest && (!sharesGameSession || previewGoogleReadOnly || !shellAuth.user?.is_anonymous)) return;
  updateShellAuth({ busy: true, error: '', notice: '' });
  try {
    // Re-read storage in case a sibling game created or changed the session.
    const { data: { session }, error } = await authClient.auth.getSession();
    if (error) throw error;
    let client = authClient;
    if (switchGuest) {
      if (!session?.user?.is_anonymous || session.user.id !== shellAuth.user?.id) throw new Error('Guest session changed');
      const verified = await authClient.auth.getUser(session.access_token);
      if (verified.error || verified.data?.user?.id !== session.user.id ||
          verified.data.user.is_anonymous !== true || storedAccountId() !== session.user.id) {
        throw new Error('Guest account not verified');
      }
      clearGuestSwitchStorage();
      // A separate SDK storage key isolates the callback from the live game session.
      const copy = { ...session };
      delete copy.provider_token;
      delete copy.provider_refresh_token;
      sessionStorage.setItem(guestSwitchStorageKey, JSON.stringify(copy));
      client = createGuestSwitchClient();
    } else if (session) throw new Error('An existing session must be managed before signing in');
    // Match the exact root origin on the production redirect allowlist.
    const redirectTo = previewOAuthRedirect || (sharesGameSession ? location.origin : location.origin + location.pathname);
    const options = { provider: 'google', options: { redirectTo, skipBrowserRedirect: true } };
    const result = switchGuest ? await client.auth.linkIdentity(options)
      : await client.auth.signInWithOAuth(options);
    if (result.error || !result.data?.url || !result.data.flowId) throw new Error('Google redirect unavailable');
    const destination = new URL(result.data.url);
    if (destination.origin !== SUPABASE_URL && destination.origin !== 'https://accounts.google.com') {
      throw new Error('Unexpected Google redirect');
    }
    sessionStorage.setItem(authAttemptKey, JSON.stringify({
      flowId: result.data.flowId, started: Date.now(),
      ...(switchGuest ? { linkGuestId: session.user.id, returnToGame: allowedGuestReturn(returnPath) }
        : { returnToDailyFlags: returnPath === '/play/daily-flags', returnToSudokuDaily: returnPath === '/play/sudoku-daily', returnToKillerDaily: returnPath === '/play/killer-sudoku-daily', returnToSlitherlink: returnPath === '/play/slitherlink', returnToBattleships: returnPath === '/play/battleships', returnToDiscodoku: returnPath === '/play/discodoku', returnToKakuro: returnPath === '/play/kakuro', returnToAkari: returnPath === '/play/akari', returnToSkyscrapers: returnPath === '/play/skyscrapers', returnToHashi: returnPath === '/play/hashi', returnToMinesweeper: returnPath === '/play/minesweeper', returnToZip: returnPath === '/play/zip', returnToNonogram: returnPath === '/play/nonogram', returnToTango: returnPath === '/play/tango', returnToQueens: returnPath === '/play/queens-star-battle', returnToKiller: returnPath === '/play/killer-sudoku', returnToSudoku: returnPath === '/play/sudoku', returnToMumla: returnPath === '/play/mumla', returnToMumlaEng: returnPath === '/play/mumla-eng' || returnPath === '/play/mumla?lang=eng', returnToHome: returnPath === '/' })
    }));
    if (switchGuest) sessionStorage.removeItem(guestSwitchStorageKey);
    location.assign(destination);
  } catch {
    try {
      sessionStorage.removeItem(authAttemptKey);
      if (switchGuest) clearGuestSwitchStorage();
    } catch { /* Storage may be disabled. */ }
    updateShellAuth({ busy: false, error: 'Could not start Google sign-in. Try again. Your current account has not been replaced.' });
  }
}

function canDeleteShellAccount() {
  return sharesGameSession && !previewGoogleReadOnly && SUPABASE_URL === productionAuthOrigin &&
    Boolean(authClient && shellAuth.user?.id && shellAuth.privateClient);
}

async function deleteShellAccount(confirmedId, confirmation) {
  if (confirmation !== 'DELETE' || !canDeleteShellAccount() || shellAuth.busy ||
      shellAuth.loading || accountDeletionInFlight || shellAuth.user.id !== confirmedId ||
      storedAccountId() !== confirmedId) return false;

  accountDeletionInFlight = true;
  ++authRevision;
  updateShellAuth({ busy: true, notice: '', error: '' });
  let attempted = false;
  try {
    await authClient.auth.stopAutoRefresh();
    const { data: { session }, error } = await authClient.auth.getSession();
    if (error || session?.user?.id !== confirmedId || !session.access_token) {
      throw new Error('Account changed');
    }
    const verified = await authClient.auth.getUser(session.access_token);
    if (verified.error || verified.data?.user?.id !== confirmedId ||
        !storedSessionMatches(session) || shellAuth.user?.id !== confirmedId) {
      throw new Error('Account changed');
    }
    // Bind this destructive request to the exact verified JWT, not mutable auth storage.
    const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      accessToken: async () => session.access_token,
      global: { fetch: readOnlyShellFetch }
    });
    attempted = true;
    const result = await client.rpc('delete_my_account', {});
    if (result.error || result.data !== null) throw new Error('Deletion not confirmed');
  } catch {
    accountDeletionInFlight = false;
    updateShellAuth({ busy: false, error: attempted
      ? 'Account deletion could not be confirmed. Reload Profile before trying again, or contact info@disco.games.'
      : 'Your account could not be verified. Reload Profile before trying again.' });
    try { await authClient.auth.startAutoRefresh(); } catch {}
    return false;
  }

  // The database has confirmed deletion. Never clear a different account that
  // may have signed in on another tab while the request was in flight.
  try {
    if (storedAccountId() === confirmedId) {
      shellAuthStorage.removeItem(authStorageKey);
      sessionStorage.removeItem(authAttemptKey);
      sessionStorage.removeItem(authStorageKey + '-code-verifier');
      clearGuestSwitchStorage();
    }
  } catch { /* The deleted session is no longer valid on the server. */ }
  try { sessionStorage.setItem(deletionNoticeKey, '1'); } catch {}
  updateShellAuth({ user: null, profile: null, privateClient: null,
    notice: 'Your Disco Games account has been deleted.' });
  // Reinitialize the auth SDK rather than reusing its deleted in-memory session.
  history.replaceState(null, '', '/#profile');
  location.reload();
  return true;
}

async function signOutShellAccount() {
  if (!authClient || shellAuth.busy || shellAuth.loading) return;
  ++authRevision;
  updateShellAuth({ busy: true, user: null, profile: null, privateClient: null, error: '', notice: '' });
  try {
    const { error } = await authClient.auth.signOut({ scope: 'local' });
    if (error) throw error;
    hadSession = false;
    updateShellAuth({ user: null, profile: null, notice: 'Signed out on this browser.' });
    location.hash = '#home';
  } catch {
    updateShellAuth({ notice: 'Sign-out could not be confirmed by the account service.' });
  } finally {
    updateShellAuth({ busy: false });
    await loadShellAccount();
  }
}

// Coalesce pageshow, focus and visibility events. Clear the old account
// synchronously if shared storage changed, including when a cached page returns.
function resumeShellAccount() {
  if (!authClient || shellAuth.busy || accountDeletionInFlight) return;
  if (shellAuth.user && (!storedAccountId() || storedAccountId() !== shellAuth.user.id ||
      (verifiedHomeToken && !storedSessionMatches({access_token:verifiedHomeToken,user:shellAuth.user})))) {
    ++authRevision;
    updateShellAuth({ loading: true, user: null, profile: null, privateClient: null });
  }
  if (accountLoadRevision === authRevision) return;
  scheduleShellAccountLoad();
}
window.addEventListener('pageshow', event => {
  if (event.persisted) resumeShellAccount();
});
window.addEventListener('focus', resumeShellAccount);
// Mobile browsers may resume a tab without emitting focus.
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => {
  if (!document.hidden && document.querySelector('.home-returning')) resumeShellAccount();
});
