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
const shellAuth = { enabled: authEnabled, loading: true, busy: false, user: null, profile: null, privateClient: null, error: '', notice: '' };
let authClient;
let authRevision = 0;
let hadSession = false;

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

  const readTable = ['/rest/v1/profiles', '/rest/v1/completed_players', '/rest/v1/flag_completed']
    .includes(url.pathname);
  const readRPC = [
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
  // Allow precisely one account write, only on the real production site.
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
  if (authRead || authSession || ((readTable || readRPC) && request.method === 'GET')) {
    return fetch(request, { credentials: 'omit', redirect: 'error' });
  }
  if (readRPC && request.method === 'POST') {
    const params = await request.json();
    for (const [name, value] of Object.entries(params)) {
      if (value !== null) url.searchParams.set(name, String(value));
    }
    const headers = new Headers(request.headers);
    headers.delete('content-type');
    return fetch(url, {
      method: 'GET', headers, signal: request.signal, credentials: 'omit', redirect: 'error'
    });
  }
  throw new Error('This API operation is disabled in Disco Games');
}

function updateShellAuth(fields) {
  const wasLoading = shellAuth.loading;
  Object.assign(shellAuth, fields);
  if (location.hash === '#profile') render();
  if (wasLoading !== shellAuth.loading && document.getElementById('ranking-results')) loadRankings();
}

async function loadShellAccount() {
  const revision = ++authRevision;
  updateShellAuth({ loading: true, user: null, profile: null, privateClient: null, error: '' });
  let verified = false;
  try {
    const { data: { session }, error } = await authClient.auth.getSession();
    if (error) throw error;
    if (revision !== authRevision) return;
    if (!session) {
      const ended = hadSession && !shellAuth.busy && !shellAuth.notice;
      hadSession = false;
      updateShellAuth({
        user: null, profile: null,
        notice: ended
          ? 'Your session ended. Sign in again to continue.' : shellAuth.notice
      });
      return;
    }
    hadSession = true;
    // A cookie is not proof of identity. Validate the session before showing account details.
    const { data: { user }, error: userError } = await authClient.auth.getUser(session.access_token);
    if (userError) throw userError;
    if (!user || user.id !== session.user?.id || (previewGoogleReadOnly && user.is_anonymous)) throw new Error('Session user mismatch');
    if (revision !== authRevision) return;
    verified = true;
    // Acquire a client bound to this verified token. A pending private request
    // must not pick up a different identity from mutable session storage.
    const privateClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      accessToken: async () => session.access_token,
      ...((previewGoogleReadOnly || sharesGameSession) && { global: { fetch: readOnlyShellFetch } })
    });
    updateShellAuth({ user, privateClient });
    if (user.is_anonymous) return;

    const { data: profile, error: profileError } = await privateClient.from('profiles')
      .select('username, country_code').eq('user_id', user.id).maybeSingle();
    if (profileError) throw profileError;
    if (revision === authRevision) updateShellAuth({ profile });
  } catch (error) {
    if (revision !== authRevision) return;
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
        user: verified ? shellAuth.user : null, profile: null,
        error: 'Could not load your account. Check your connection and try again.'
      });
    }
  } finally {
    if (revision === authRevision) {
      updateShellAuth({ loading: false });
      const url = new URL(location.href);
      if (url.searchParams.get('mumla-eng-sign-in') === '1') {
        url.searchParams.delete('mumla-eng-sign-in');
        history.replaceState(null, '', url);
        if (verified) location.replace('/play/mumla-eng');
        else if (!shellAuth.error) void signInWithGoogle('/play/mumla-eng');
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

function allowedGameReturn(path) {
  return typeof path === 'string' && games.some(game => game.url === path) ? path : null;
}

function guestReturnPath() {
  return allowedGameReturn(new URL(location.href).searchParams.get('guest-return'));
}

async function finishGuestSwitch(code, attempt) {
  if (!sharesGameSession || previewGoogleReadOnly || !authClient) throw new Error('Guest switching unavailable');
  await authClient.auth.stopAutoRefresh();
  try {
    const current = await authClient.auth.getSession();
    const guest = current.data?.session;
    if (current.error || !guest?.user?.is_anonymous || guest.user.id !== attempt.switchGuestId) {
      throw new Error('Guest session changed');
    }
    const verifiedGuest = await authClient.auth.getUser(guest.access_token);
    if (verifiedGuest.error || !verifiedGuest.data?.user?.is_anonymous ||
        verifiedGuest.data.user.id !== attempt.switchGuestId) throw new Error('Guest account changed');

    const client = createGuestSwitchClient();
    const { data, error } = await client.auth.exchangeCodeForSession(code, { flowId: attempt.flowId });
    if (error || !data.session || !data.user?.id || data.user.is_anonymous) throw new Error('Google session unavailable');
    const verified = await client.auth.getUser(data.session.access_token);
    if (verified.error || !verified.data?.user || verified.data.user.is_anonymous ||
        verified.data.user.id !== data.user.id) throw new Error('Google account not verified');

    // Never overwrite an account that changed while Google sign-in was in flight.
    const previous = shellAuthStorage.getItem(authStorageKey);
    const latest = JSON.parse(previous);
    if (!latest?.user?.is_anonymous || latest.user.id !== attempt.switchGuestId) throw new Error('Guest session changed');
    try {
      shellAuthStorage.setItem(authStorageKey, JSON.stringify(data.session));
    } catch (error) {
      // Restore the guest if storing the new session failed.
      shellAuthStorage.setItem(authStorageKey, previous);
      throw error;
    }
    clearGuestSwitchStorage();
    location.replace(allowedGameReturn(attempt.returnToGame) || '/#profile');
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
  for (const key of oauthFields) url.searchParams.delete(key);
  if (oauthFields.some(key => fragment.has(key))) url.hash = '';
  url.hash ||= '#profile';
  history.replaceState(null, '', url);

  try {
    const attempt = JSON.parse(sessionStorage.getItem(authAttemptKey));
    sessionStorage.removeItem(authAttemptKey);
    if (!attempt?.flowId || (flowId && flowId !== attempt.flowId) ||
        Date.now() - attempt.started > 15 * 60 * 1000 || hasError || !code) {
      throw new Error('Google sign-in did not complete');
    }
    if (attempt.guestId) throw new Error('Guest linking is disabled');
    if (attempt.switchGuestId) return await finishGuestSwitch(code, attempt);
    const { data, error } = await authClient.auth.exchangeCodeForSession(code, { flowId: attempt.flowId });
    if (error || !data.session || data.user?.is_anonymous) {
      throw new Error('Google session could not be established');
    }
    if (attempt.returnToMumlaEng === true) location.replace('/play/mumla-eng');
    else if (attempt.returnToMumla === true) location.replace('/play/mumla');
    else updateShellAuth({ notice: 'Signed in with Google.' });
  } catch {
    try { clearGuestSwitchStorage(); } catch {}
    updateShellAuth({ notice: 'Google sign-in did not finish. Try again. If you played as a guest, return to that game to check your progress.' });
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
    authClient = sdk.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      ...((previewGoogleReadOnly || sharesGameSession) && { global: { fetch: readOnlyShellFetch } }),
      auth: {
        storage: shellAuthStorage, storageKey: authStorageKey, persistSession: true,
        autoRefreshToken: true, detectSessionInUrl: false, flowType: 'pkce'
      }
    });
    if (await completeGoogleReturn()) return;
    authClient.auth.onAuthStateChange((event, session) => {
      // Clear private state before rendering an identity transition. Defer SDK
      // calls until its auth callback has returned.
      if (event === 'SIGNED_OUT' || session?.user?.id !== shellAuth.user?.id) {
        ++authRevision;
        updateShellAuth({ loading: true, user: null, profile: null, privateClient: null });
      }
      setTimeout(loadShellAccount, 0);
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
  if (switchGuest && !window.confirm('Switch from your guest account to Google? Guest progress will not transfer to your Google account and may no longer be accessible on this browser. You can cancel and keep playing as a guest.')) return;
  updateShellAuth({ busy: true, error: '', notice: '' });
  try {
    // Re-read storage in case a sibling game created or changed the session.
    const { data: { session }, error } = await authClient.auth.getSession();
    if (error) throw error;
    let client = authClient;
    if (switchGuest) {
      if (!session?.user?.is_anonymous || session.user.id !== shellAuth.user?.id) throw new Error('Guest session changed');
      clearGuestSwitchStorage();
      client = createGuestSwitchClient();
    } else if (session) throw new Error('An existing session must be managed before signing in');
    // Match the exact root origin on the production redirect allowlist.
    const redirectTo = previewOAuthRedirect || (sharesGameSession ? location.origin : location.origin + location.pathname);
    const result = await client.auth.signInWithOAuth({
      provider: 'google', options: { redirectTo, skipBrowserRedirect: true }
    });
    if (result.error || !result.data?.url || !result.data.flowId) throw new Error('Google redirect unavailable');
    const destination = new URL(result.data.url);
    if (destination.origin !== SUPABASE_URL && destination.origin !== 'https://accounts.google.com') {
      throw new Error('Unexpected Google redirect');
    }
    sessionStorage.setItem(authAttemptKey, JSON.stringify({
      flowId: result.data.flowId, started: Date.now(),
      ...(switchGuest ? { switchGuestId: session.user.id, returnToGame: allowedGameReturn(returnPath) }
        : { returnToMumla: returnPath === '/play/mumla', returnToMumlaEng: returnPath === '/play/mumla-eng' })
    }));
    location.assign(destination);
  } catch {
    try {
      sessionStorage.removeItem(authAttemptKey);
      if (switchGuest) clearGuestSwitchStorage();
    } catch { /* Storage may be disabled. */ }
    updateShellAuth({ busy: false, error: 'Could not start Google sign-in. Try again. If you have guest progress, return to the game before switching accounts.' });
  }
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
  } catch {
    updateShellAuth({ notice: 'Sign-out could not be confirmed by the account service.' });
  } finally {
    updateShellAuth({ busy: false });
    await loadShellAccount();
  }
}

window.addEventListener('pageshow', event => {
  if (event.persisted && authClient) loadShellAccount();
});
window.addEventListener('focus', () => {
  if (authClient && !shellAuth.loading && !shellAuth.busy) loadShellAccount();
});
