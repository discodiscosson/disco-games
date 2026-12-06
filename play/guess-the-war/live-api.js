import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../flag-quiz/public-config.js';

export const production = location.origin === 'https://www.disco.games';
export const preview = location.origin === 'https://disco-games-git-guess-the-war-disco8.vercel.app';
const sessionKey = production ? `sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`
  : 'disco-preview-google-auth-v1';
const chunkLength = 3000;
const chunkCount = 10;
const cookieAge = 60 * 60 * 24 * 400;

function cookiePart(index) {
  const name = `${sessionKey}.${index}=`;
  return document.cookie.split('; ').find(part => part.startsWith(name))?.slice(name.length);
}

function stored() {
  if (!production) return sessionStorage.getItem(sessionKey);
  let encoded = '';
  for (let index = 0; index < chunkCount; index++) {
    const part = cookiePart(index);
    if (!part) break;
    encoded += part;
  }
  return encoded ? decodeURIComponent(encoded) : localStorage.getItem(sessionKey);
}

function persist(value) {
  if (!production) {
    sessionStorage.setItem(sessionKey, value);
    return;
  }
  const encoded = encodeURIComponent(value);
  if (encoded.length > chunkLength * chunkCount) throw new Error('Shared session is too large');
  for (let index = 0; index < chunkCount; index++) {
    const part = encoded.slice(index * chunkLength, (index + 1) * chunkLength);
    if (part || cookiePart(index)) {
      document.cookie = `${sessionKey}.${index}=${part}; Path=/; Max-Age=${part ? cookieAge : 0}; SameSite=Lax; Secure; Domain=.disco.games`;
    }
  }
  if (stored() !== value) throw new Error('Shared session unavailable');
  localStorage.removeItem(sessionKey);
}

async function request(path, { token, body } = {}) {
  if ((!production && !preview) || location.pathname !== '/play/guess-the-war') {
    throw new Error('War game origin required');
  }

  const headers = { apikey: SUPABASE_ANON_KEY };
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(new URL(path, SUPABASE_URL), {
    method: body === undefined ? 'GET' : 'POST',
    headers, credentials: 'omit', redirect: 'error', cache: 'no-store',
    signal: AbortSignal.timeout(12000),
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    const error = new Error('War request failed');
    error.closed = data.code === '42501' && data.message === 'Guess the War is not open yet';
    throw error;
  }
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

function saveSession(raw, previous) {
  const { user, access_token, refresh_token, expires_in, token_type } = raw;
  const expires_at = raw.expires_at ?? Math.floor(Date.now() / 1000) + expires_in;
  if (!user?.id || !access_token || !refresh_token || !(expires_at > Date.now() / 1000) ||
      stored() !== previous) throw new Error('Invalid or replaced session');
  persist(JSON.stringify({
    user, access_token, refresh_token, expires_in, expires_at, token_type
  }));
}

export function createWarApi() {
  let raw;
  let session;
  let verified;
  let armed;

  function privateRequest(path, body) {
    if (!verified || raw !== stored() || session.expires_at <= Date.now() / 1000) {
      throw new Error('War session unavailable');
    }
    const previous = raw;
    return request('/rest/v1/rpc/' + path, { token: session.access_token, body }).then(data => {
      if (previous !== stored()) throw new Error('Account changed');
      return data;
    });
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
      if (user?.id !== session.user.id || raw !== stored() || (preview && user.is_anonymous)) throw new Error('Account changed');
      verified = user;
      return user;
    },
    async createGuest(token) {
      if (!production || !token || stored()) throw new Error('Guest sign-in unavailable');
      const data = await request('/auth/v1/signup', { body: { gotrue_meta_security: { captcha_token: token } } });
      if (!data?.user?.is_anonymous) throw new Error('Expected anonymous account');
      saveSession(data, null);
    },
    names: () => privateRequest('gw_all_names', {}),
    progress: () => privateRequest('gw_my_progress', {}),
    async start() {
      armed = null;
      const data = await privateRequest('gw_start_round', {});
      if (data?.done === true) return data;
      if (typeof data?.round_id !== 'string' || !Array.isArray(data.sides)) throw new Error('Invalid round');
      armed = data.round_id;
      return data;
    },
    async guess(id, guess) {
      if (armed !== id) throw new Error('Round is no longer active');
      armed = null;
      return privateRequest('gw_submit_guess', { p_round_id: id, p_guess: guess });
    }
  };
}
