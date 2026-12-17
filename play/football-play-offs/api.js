import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../flag-quiz/public-config.js';

const production = location.origin === 'https://www.disco.games';
const sessionKey = `sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`;
const chunkLength = 3000;
const chunkCount = 10;
const cookieAge = 60 * 60 * 24 * 400;

function cookiePart(index) {
  const name = `${sessionKey}.${index}=`;
  return document.cookie.split('; ').find(part => part.startsWith(name))?.slice(name.length);
}

function stored() {
  let encoded = '';
  for (let index = 0; index < chunkCount; index++) {
    const part = cookiePart(index);
    if (!part) break;
    encoded += part;
  }
  return encoded ? decodeURIComponent(encoded) : localStorage.getItem(sessionKey);
}

function persist(value) {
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
  if (!production || location.pathname !== '/play/football-play-offs') {
    throw new Error('Football Play-offs game origin required');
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
  if (!response.ok) throw new Error('Football Play-offs request failed');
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

export function createPlayoffApi() {
  let raw;
  let session;
  let verified;

  async function privateRequest(path, body) {
    if (!verified || raw !== stored()) throw new Error('Football Play-offs session unavailable');
    if (session.expires_at <= Date.now() / 1000 + 40) {
      if (!session.refresh_token) throw new Error('Session expired');
      const renewed = await request('/auth/v1/token?grant_type=refresh_token', {
        body: { refresh_token: session.refresh_token }
      });
      if (renewed.user?.id !== verified.id) throw new Error('Account changed');
      saveSession(renewed, raw);
      raw = stored();
      session = JSON.parse(raw);
    }
    const previous = raw;
    const data = await request('/rest/v1/rpc/' + path, { token: session.access_token, body });
    if (stored() !== previous) throw new Error('Account changed');
    return data;
  }

  return {
    async account() {
      verified = null;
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
    menu: () => privateRequest('fpo_menu', {}),
    start: edition => privateRequest('fpo_start', { p_edition: edition }),
    choose: (run, step, slot) => privateRequest('fpo_choose', { p_run: run, p_step: step, p_slot: slot }),
    revise: (run, step, slot, expectedStep, expectedChoice) => privateRequest('fpo_revise', {
      p_run: run, p_step: step, p_slot: slot, p_expected_step: expectedStep, p_expected_choice: expectedChoice
    })
  };
}
