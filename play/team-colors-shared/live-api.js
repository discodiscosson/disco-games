import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../flag-quiz/public-config.js';
const production = location.origin === 'https://www.disco.games';
const key = `sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`;
const chunkLength = 3000,
  chunkCount = 10,
  cookieAge = 60 * 60 * 24 * 400;
function part(i) {
  const prefix = `${key}.${i}=`;
  return document.cookie
    .split('; ')
    .find((x) => x.startsWith(prefix))
    ?.slice(prefix.length);
}
function stored() {
  let encoded = '';
  for (let i = 0; i < chunkCount; i++) {
    const p = part(i);
    if (!p) break;
    encoded += p;
  }
  return encoded ? decodeURIComponent(encoded) : localStorage.getItem(key);
}
function save(raw, previous) {
  const { user, access_token, refresh_token, expires_in, token_type } = raw;
  const expires_at = raw.expires_at ?? Math.floor(Date.now() / 1000) + expires_in;
  if (
    !user?.id ||
    !access_token ||
    !refresh_token ||
    !(expires_at > Date.now() / 1000) ||
    stored() !== previous
  )
    throw Error('Invalid session');
  const value = JSON.stringify({ user, access_token, refresh_token, expires_in, expires_at, token_type });
  const encoded = encodeURIComponent(value);
  if (encoded.length > chunkLength * chunkCount) throw Error('Session too large');
  for (let i = 0; i < chunkCount; i++) {
    const p = encoded.slice(i * chunkLength, (i + 1) * chunkLength);
    if (p || part(i))
      document.cookie = `${key}.${i}=${p}; Path=/; Max-Age=${p ? cookieAge : 0}; SameSite=Lax; Secure; Domain=.disco.games`;
  }
  if (stored() !== value) throw Error('Session unavailable');
  localStorage.removeItem(key);
}
async function request(path, { token, body } = {}) {
  if (!production || !/^\/play\/(team-colors|(nhl|nba|nfl|mlb)-team-colors)$/.test(location.pathname))
    throw Error('Production origin required');
  const headers = { apikey: SUPABASE_ANON_KEY };
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const r = await fetch(new URL(path, SUPABASE_URL), {
    method: body === undefined ? 'GET' : 'POST',
    headers,
    credentials: 'omit',
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(15000),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!r.ok) throw Error('Team request failed');
  return r.json();
}
export function createTeamApi(league) {
  let raw, session, verified, armed;
  async function rpc(name, body = {}) {
    if (!verified || stored() !== raw) throw Error('Session unavailable');
    if (session.expires_at <= Date.now() / 1000 + 40) {
      const renewed = await request('/auth/v1/token?grant_type=refresh_token', {
        body: { refresh_token: session.refresh_token },
      });
      if (renewed.user?.id !== verified.id) throw Error('Account changed');
      save(renewed, raw);
      raw = stored();
      session = JSON.parse(raw);
    }
    const previous = raw;
    const data = await request('/rest/v1/rpc/tc_' + name, {
      token: session.access_token,
      body: { ...body, p_league: league },
    });
    if (stored() !== previous) throw Error('Account changed');
    return data;
  }
  return {
    needsRefresh: () => session?.expires_at <= Date.now() / 1000 + 40,
    async account() {
      verified = armed = null;
      raw = stored();
      if (!raw) return null;
      session = JSON.parse(raw);
      if (!session?.access_token || !session.user?.id) throw Error('Invalid session');
      if (session.expires_at <= Date.now() / 1000 + 40) {
        const renewed = await request('/auth/v1/token?grant_type=refresh_token', {
          body: { refresh_token: session.refresh_token },
        });
        if (renewed.user?.id !== session.user.id) throw Error('Account changed');
        save(renewed, raw);
        raw = stored();
        session = JSON.parse(raw);
      }
      const user = await request('/auth/v1/user', { token: session.access_token });
      if (user?.id !== session.user.id || stored() !== raw) throw Error('Account changed');
      verified = user;
      return user;
    },
    async createGuest(token) {
      if (!token || stored()) throw Error('Guest unavailable');
      const data = await request('/auth/v1/signup', {
        body: { gotrue_meta_security: { captcha_token: token } },
      });
      if (!data?.user?.is_anonymous) throw Error('Expected anonymous account');
      save(data, null);
    },
    names: () => rpc('all_names'),
    async start() {
      armed = null;
      const data = await rpc('start_round');
      if (data?.done === true) return data;
      if (
        typeof data?.round_id !== 'string' ||
        !Array.isArray(data.colors) ||
        !Array.isArray(data.color_names) ||
        data.color_names.length !== data.colors.length ||
        !data.color_names.every((n) => typeof n === 'string' && n.trim()) ||
        !data.conference ||
        !data.division ||
        data.colors.length < 2 ||
        data.colors.length > 8 ||
        !data.colors.every((c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c))
      )
        throw Error('Invalid round');
      armed = data.round_id;
      return data;
    },
    async guess(id, guess) {
      if (armed !== id) throw Error('Round inactive');
      const data = await rpc('submit_guess', { p_round_id: id, p_guess: guess });
      if (data.status !== 'ambiguous') armed = null;
      return data;
    },
  };
}
