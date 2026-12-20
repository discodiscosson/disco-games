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
  if (!production) {
    throw new Error('Disco Games origin required');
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
    const error = new Error('Disco Games request failed');
    if (path === '/auth/v1/signup') {
      let code;
      try { code = (await response.json())?.error_code; } catch {}
      const allowed = ['captcha_failed', 'anonymous_provider_disabled', 'signup_disabled',
        'over_request_rate_limit', 'over_email_send_rate_limit', 'unexpected_failure',
        'hook_timeout', 'hook_timeout_after_retry', 'hook_payload_invalid_content_type',
        'validation_failed', 'bad_json'];
      error.diagnostic = 'signup-http-' + response.status +
        (allowed.includes(code) ? '-' + code : '');
    }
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

export function createDiscoRpcClient() {
  let raw;
  let session;
  let verified;

  async function privateRequest(path, body) {
    if (!verified || raw !== stored()) throw new Error('Disco Games session unavailable');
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
      let data;
      try {
        data = await request('/auth/v1/signup', { body: { gotrue_meta_security: { captcha_token: token } } });
      } catch (error) {
        if (error?.diagnostic) throw error;
        throw Object.assign(new Error('Guest signup request failed'), { diagnostic: 'signup-network' });
      }
      if (!data?.user?.is_anonymous) throw Object.assign(new Error('Expected anonymous account'), { diagnostic: 'signup-unexpected-account' });
      try { saveSession(data, null); }
      catch { throw Object.assign(new Error('Guest session could not be saved'), { diagnostic: 'guest-session-save' }); }
    },
    matchesSession() {
      try { return raw === stored(); } catch { return false; }
    },
    publicRpc(name) { return request('/rest/v1/rpc/' + name); },
    rpc: privateRequest
  };
}
