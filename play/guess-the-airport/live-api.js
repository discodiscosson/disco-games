import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../flag-quiz/public-config.js';

const sessionKey = 'disco-preview-google-auth-v1';
const stored = () => sessionStorage.getItem(sessionKey);

async function request(path, { token, body } = {}) {
  if (location.origin !== 'https://disco-games-git-disco-20-disco8.vercel.app' ||
      location.pathname !== '/play/guess-the-airport') throw new Error('Airport Preview required');

  const headers = { apikey: SUPABASE_ANON_KEY };
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(new URL(path, SUPABASE_URL), {
    method: body === undefined ? 'GET' : 'POST',
    headers, credentials: 'omit', redirect: 'error', cache: 'no-store',
    signal: AbortSignal.timeout(12000),
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  if (!response.ok) throw new Error('Airport request failed');
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

function saveSession(raw, previous) {
  const { user, access_token, refresh_token, expires_in, token_type } = raw;
  const expires_at = raw.expires_at ?? Math.floor(Date.now() / 1000) + expires_in;
  if (!user?.id || !access_token || !refresh_token || !(expires_at > Date.now() / 1000) ||
      stored() !== previous) throw new Error('Invalid or replaced session');
  sessionStorage.setItem(sessionKey, JSON.stringify({
    user, access_token, refresh_token, expires_in, expires_at, token_type
  }));
}

export function createAirportApi() {
  let raw;
  let session;
  let verified;
  let armed;

  function privateRequest(path, body) {
    if (!verified || raw !== stored() || session.expires_at <= Date.now() / 1000) {
      throw new Error('Airport session unavailable');
    }
    return request('/rest/v1/rpc/' + path, { token: session.access_token, body });
  }

  return {
    hasAccount: () => Boolean(stored()),
    needsRefresh: () => session?.expires_at <= Date.now() / 1000 + 40,
    async account() {
      verified = armed = null;
      raw = stored();
      if (!raw) return null;
      session = JSON.parse(raw);
      if (!session?.access_token || !session.user?.id) throw new Error('Invalid session');
      if (session.expires_at <= Date.now() / 1000 + 40) {
        if (!session.refresh_token) throw new Error('Session expired');
        const renewed = await request('/auth/v1/token?grant_type=refresh_token', {
          body: { refresh_token: session.refresh_token }
        });
        if (renewed.user?.id !== session.user.id) throw new Error('Account changed');
        saveSession(renewed, raw);
        raw = stored();
        session = JSON.parse(raw);
      }
      const user = await request('/auth/v1/user', { token: session.access_token });
      if (user?.id !== session.user.id || raw !== stored()) throw new Error('Account changed');
      verified = user;
      return user;
    },
    async createGuest(token) {
      if (!token || stored()) throw new Error('Guest sign-in unavailable');
      const data = await request('/auth/v1/signup', { body: { gotrue_meta_security: { captcha_token: token } } });
      if (!data?.user?.is_anonymous) throw new Error('Expected anonymous account');
      saveSession(data, null);
    },
    names: () => request('/rest/v1/rpc/ap_all_names', { body: {} }),
    progress: () => privateRequest('ap_my_progress'),
    async start(id) {
      armed = null;
      await privateRequest('ap_start_round', { p_airport_id: id });
      armed = id;
    },
    async guess(id, guess) {
      if (armed !== id) throw new Error('Round is no longer active');
      armed = null;
      return privateRequest('ap_submit_guess', { p_airport_id: id, p_guess: guess });
    }
  };
}
