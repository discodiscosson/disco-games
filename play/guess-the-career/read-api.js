import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../flag-quiz/public-config.js';

const previewHost = 'disco-games-git-disco-20-disco8.vercel.app';
const secureOrigin = location.protocol === 'https:';
export const productionPlay = secureOrigin && location.hostname === 'www.disco.games';
const sessionKey = productionPlay ? `sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`
  : 'disco-preview-google-auth-v1';
const cookieChunks = 10;
const chunkSize = 3000;
const cookieMaxAge = 60 * 60 * 24 * 400;

function cookiePart(index) {
  const name = `${sessionKey}.${index}=`;
  return document.cookie.split('; ').find(part => part.startsWith(name))?.slice(name.length);
}

function readStored() {
  if (!productionPlay) return sessionStorage.getItem(sessionKey);

  let encoded = '';
  for (let index = 0; index < cookieChunks; index++) {
    const part = cookiePart(index);
    if (!part) break;
    encoded += part;
  }
  if (!encoded) return localStorage.getItem(sessionKey);
  try { return decodeURIComponent(encoded); } catch { return encoded; }
}

function writeStored(value) {
  if (!productionPlay) {
    sessionStorage.setItem(sessionKey, value);
    return;
  }
  const encoded = encodeURIComponent(value);
  if (encoded.length > chunkSize * cookieChunks) throw new Error('Shared session is too large');
  for (let index = 0; index < cookieChunks; index++) {
    const part = encoded.slice(index * chunkSize, (index + 1) * chunkSize);
    if (part || cookiePart(index)) {
      document.cookie = `${sessionKey}.${index}=${part}; Path=/; Max-Age=${part ? cookieMaxAge : 0}; SameSite=Lax; Secure; Domain=.disco.games`;
    }
  }
  if (readStored() !== value) throw new Error('Could not store shared session');
  localStorage.removeItem(sessionKey);
}

async function request(path, query, token, body, prefer) {
  if ((!productionPlay && (!secureOrigin || location.hostname !== previewHost)) || location.pathname !== '/play/guess-the-career') {
    throw new Error('Career is unavailable on this origin');
  }
  if (body !== undefined && (productionPlay ? new URLSearchParams(location.search).get('mode') === 'read' : new URLSearchParams(location.search).get('mode') !== 'play')) {
    throw new Error('Career is read only');
  }
  const url = new URL(path, SUPABASE_URL);
  url.search = new URLSearchParams(query);
  const headers = { apikey: SUPABASE_ANON_KEY };
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (prefer) headers.Prefer = prefer;
  const response = await fetch(url, {
    method: body === undefined ? 'GET' : 'POST', headers,
    body: body === undefined ? undefined : JSON.stringify(body), credentials: 'omit', redirect: 'error',
    cache: 'no-store', signal: AbortSignal.timeout(12000)
  });
  if (!response.ok) throw new Error('Career read failed');
  const data = await response.text();
  return data ? JSON.parse(data) : null;
}

const read = (path, query, token) => request(path, query, token);

async function pagedRead(path, query, token) {
  const values = [];
  for (;;) {
    const rows = await read(path, { ...query, limit: 500, offset: values.length }, token);
    if (!Array.isArray(rows)) throw new Error('Invalid collection');
    if (!rows.length) return values;
    values.push(...rows);
  }
}

export function readCatalog() {
  return Promise.all([
    pagedRead('/rest/v1/players', { select: 'id,club_id,club_name,league_id,rows', order: 'id.asc' }),
    read('/rest/v1/rpc/all_player_names')
  ]);
}

export function hasSession() {
  return Boolean(readStored());
}

export async function createGuest(captchaToken) {
  if (!captchaToken || hasSession()) throw new Error('Guest sign-in unavailable');
  const data = await request('/auth/v1/signup', {}, undefined, {
    gotrue_meta_security: { captcha_token: captchaToken }
  });
  const { user, access_token, refresh_token, expires_in } = data;
  const expires_at = data.expires_at ?? Math.floor(Date.now() / 1000) + expires_in;
  if (!user?.id || !user.is_anonymous || !access_token || !refresh_token ||
      !(expires_at > Date.now() / 1000) || hasSession()) throw new Error('Invalid or replaced guest session');
  writeStored(JSON.stringify({ user, access_token, refresh_token, expires_in, expires_at }));
}

export async function readProgress({ play = false } = {}) {
  let raw = readStored();
  if (!raw) return null;
  let session = JSON.parse(raw);
  if (!session?.access_token || !session.user?.id) throw new Error('Invalid session');
  if (!(session.expires_at > Date.now() / 1000 + (play ? 35 : 0))) {
    if (!play || !session.refresh_token) throw new Error('Session ended');
    const renewed = await request('/auth/v1/token', { grant_type: 'refresh_token' }, undefined, {
      refresh_token: session.refresh_token
    });
    const expires_at = renewed.expires_at ?? Math.floor(Date.now() / 1000) + renewed.expires_in;
    if (renewed.user?.id !== session.user.id || !renewed.access_token || !renewed.refresh_token ||
        !(expires_at > Date.now() / 1000 + 35) || readStored() !== raw) throw new Error('Session changed');
    session = { user: renewed.user, access_token: renewed.access_token, refresh_token: renewed.refresh_token, expires_at };
    raw = JSON.stringify(session);
    writeStored(raw);
  }
  let token = session.access_token;
  const user = await read('/auth/v1/user', {}, token);
  if (user.id !== session.user.id || readStored() !== raw) throw new Error('Session changed');
  const sameAccount = () => raw === readStored();
  const isCurrent = () => sameAccount() && (play || session.expires_at > Date.now() / 1000);
  if (!isCurrent()) throw new Error('Session changed');
  const scope = { select: 'user_id', user_id: 'eq.' + user.id, limit: 1 };
  let profile = await read('/rest/v1/profiles', scope, token);
  if (!isCurrent()) throw new Error('Session changed');
  if (play && profile.length === 0) {
    const name = user.user_metadata?.full_name;
    const username = user.is_anonymous ? 'Guest'
      : typeof name === 'string' && name.trim() ? name.trim().slice(0, 40) : 'Player';
    await request('/rest/v1/profiles', { on_conflict: 'user_id' }, token,
      { user_id: user.id, username }, 'resolution=ignore-duplicates,return=minimal');
    if (!isCurrent()) throw new Error('Session changed');
    profile = await read('/rest/v1/profiles', scope, token);
    if (profile.length !== 1) throw new Error('Career profile could not be verified');
  }
  if (!isCurrent()) throw new Error('Session changed');
  const progress = await pagedRead('/rest/v1/completed_players', { select: 'player_id', user_id: 'eq.' + user.id, order: 'player_id.asc' }, token);
  if (!isCurrent()) throw new Error('Session changed');
  let started;
  async function refreshIfNeeded() {
    if (!play || !sameAccount()) throw new Error('Career session ended');
    if (session.expires_at > Date.now() / 1000 + 35) return;
    const previous = raw;
    const renewed = await request('/auth/v1/token', { grant_type: 'refresh_token' }, undefined, {
      refresh_token: session.refresh_token
    });
    const expires_at = renewed.expires_at ?? Math.floor(Date.now() / 1000) + renewed.expires_in;
    if (renewed.user?.id !== user.id || !renewed.access_token || !renewed.refresh_token ||
        !(expires_at > Date.now() / 1000 + 35) || readStored() !== previous) throw new Error('Session changed');
    const next = { user: renewed.user, access_token: renewed.access_token, refresh_token: renewed.refresh_token, expires_at };
    const nextRaw = JSON.stringify(next);
    writeStored(nextRaw);
    if (readStored() !== nextRaw) throw new Error('Session changed');
    session = next;
    raw = nextRaw;
    token = next.access_token;
  }
  async function playRpc(name, params) {
    await refreshIfNeeded();
    if (!sameAccount()) throw new Error('Career session ended');
    return request('/rest/v1/rpc/' + name, {}, token, params);
  }
  return {
    async deck(ids, previous) {
      if (!productionPlay || !play || !isCurrent()) throw new Error('Deck session unavailable');
      const result = await playRpc('quiz_deck_next', { p_game: 'career', p_ids: ids, p_previous: previous });
      if (!isCurrent()) throw new Error('Career session changed');
      return result;
    },
    async start(id) {
      started = null;
      await playRpc('start_round', { p_player_id: id });
      if (!isCurrent()) throw new Error('Career session changed');
      const stats = await read('/rest/v1/profiles', { ...scope, select: 'current_streak,longest_streak' }, token);
      if (!isCurrent() || stats.length !== 1) throw new Error('Career stats unavailable');
      started = id;
      return { current_streak: Number(stats[0].current_streak) || 0, longest_streak: Number(stats[0].longest_streak) || 0 };
    },
    submit(id, guess) {
      if (started !== id || typeof guess !== 'string') throw new Error('Round is no longer active or guess is invalid');
      started = null;
      return playRpc('submit_guess', { p_player_id: id, p_guess: guess });
    },
    async verify(id) {
      if (!play || !isCurrent()) return false;
      await refreshIfNeeded();
      const rows = await read('/rest/v1/completed_players', {
        select: 'player_id', user_id: 'eq.' + user.id, player_id: 'eq.' + id, limit: 1
      }, token);
      return isCurrent() && rows[0]?.player_id === id;
    },
    isCurrent, ids: new Set(progress.map(row => row.player_id)), guest: user.is_anonymous
  };
}
