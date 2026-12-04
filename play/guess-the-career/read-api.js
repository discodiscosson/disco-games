import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../flag-quiz/public-config.js';

const previewHost = 'disco-games-git-disco-20-disco8.vercel.app';
const sessionKey = 'disco-preview-google-auth-v1';

async function request(path, query, token, body, prefer) {
  if (location.protocol !== 'https:' || location.hostname !== previewHost || location.pathname !== '/play/guess-the-career') {
    throw new Error('Career data is available only in the approved Preview');
  }
  if (body !== undefined && new URLSearchParams(location.search).get('mode') !== 'play') {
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
    pagedRead('/rest/v1/players', { select: 'id,club_id,club_name,league_id,rows,is_easy', order: 'id.asc' }),
    read('/rest/v1/rpc/all_player_names')
  ]);
}

export function hasSession() {
  return Boolean(sessionStorage.getItem(sessionKey));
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
  sessionStorage.setItem(sessionKey, JSON.stringify({ user, access_token, refresh_token, expires_in, expires_at }));
}

export async function readProgress({ play = false } = {}) {
  const raw = sessionStorage.getItem(sessionKey);
  if (!raw) return null;
  const session = JSON.parse(raw);
  if (!session?.access_token || !session.user?.id || !(session.expires_at > Date.now() / 1000)) {
    throw new Error('Preview session ended');
  }
  const token = session.access_token;
  const user = await read('/auth/v1/user', {}, token);
  if (user.id !== session.user.id || sessionStorage.getItem(sessionKey) !== raw) throw new Error('Session changed');
  const isCurrent = () => raw === sessionStorage.getItem(sessionKey) && session.expires_at > Date.now() / 1000;
  if (!isCurrent()) throw new Error('Session changed');
  const scope = { select: 'longest_streak', user_id: 'eq.' + user.id, limit: 1 };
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
  const [progress, rewards] = await Promise.all([
    pagedRead('/rest/v1/completed_players', { select: 'player_id', user_id: 'eq.' + user.id, order: 'player_id.asc' }, token),
    read('/rest/v1/rpc/get_my_rewards', {}, token)
  ]);
  if (!isCurrent()) throw new Error('Session changed');
  let started;
  function playRpc(name, params) {
    if (!play || !isCurrent()) throw new Error('Career session ended');
    return request('/rest/v1/rpc/' + name, {}, token, params);
  }
  return {
    async start(id) {
      started = null;
      await playRpc('start_round', { p_player_id: id });
      if (!isCurrent()) throw new Error('Career session changed');
      started = id;
    },
    submit(id, guess) {
      if (started !== id) throw new Error('Round is no longer active');
      started = null;
      return guess === undefined ? playRpc('use_free_player', { p_player_id: id })
        : playRpc('submit_guess', { p_player_id: id, p_guess: guess });
    },
    async verify(id) {
      if (!play || !isCurrent()) return false;
      const rows = await read('/rest/v1/completed_players', {
        select: 'player_id', user_id: 'eq.' + user.id, player_id: 'eq.' + id, limit: 1
      }, token);
      return isCurrent() && rows[0]?.player_id === id;
    },
    isCurrent, ids: new Set(progress.map(row => row.player_id)), guest: user.is_anonymous,
    freePlayers: rewards.free_players ?? 0, rewardDays: rewards.play_days ?? 0, bestStreak: profile[0]?.longest_streak ?? 0
  };
}
