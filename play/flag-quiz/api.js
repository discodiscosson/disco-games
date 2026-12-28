import { SUPABASE_URL, SUPABASE_ANON_KEY } from './public-config.js';
import { normaliseAnswer } from '../shared/suggestions.js';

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
const publicRPCs = new Set(['get_flag_list', 'get_flag_svg', 'all_flag_names']);
const privateRPCs = new Set(['get_my_flag_rewards']);


export function createFlagApi({ live = false } = {}) {
  let session;
  let user;
  let storedSession;


  function isCurrentAccount() {
    return Boolean(user && storedSession === readStored() && (live || session.expires_at > Date.now() / 1000));
  }

  function storeSession(raw, previous) {
    const { user, access_token, refresh_token, expires_in } = raw;
    const expires_at = raw.expires_at ?? Math.floor(Date.now() / 1000) + expires_in;
    if (!user?.id || !access_token || !refresh_token || !(expires_at > Date.now() / 1000) || readStored() !== previous) {
      throw new Error('Invalid or replaced session');
    }
    const value = JSON.stringify({ user, access_token, refresh_token, expires_in, expires_at, token_type: raw.token_type });
    writeStored(value);
    return value;
  }

  async function request(path, params, token, body) {
    if ((!productionPlay && (!secureOrigin || location.hostname !== previewHost)) || location.pathname !== '/play/flags') {
      throw new Error('Flag Quiz is unavailable on this origin');
    }
    const url = new URL(path, SUPABASE_URL);
    for (const [name, value] of Object.entries(params || {})) {
      if (value != null) url.searchParams.set(name, String(value));
    }
    const headers = { apikey: SUPABASE_ANON_KEY };
    if (token) headers.Authorization = 'Bearer ' + token;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetch(url, {
      method: body === undefined ? 'GET' : 'POST',
      signal: AbortSignal.timeout(12000),
      headers, credentials: 'omit', redirect: 'error', cache: 'no-store',
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    if (!response.ok) throw new Error('Flag Quiz request failed');
    const text = await response.text();
    return text ? JSON.parse(text) : null;
  }

  async function account({ refresh = false } = {}) {
    user = null;

    let raw = readStored();
    if (!raw) return null;
    session = JSON.parse(raw);
    if (!session?.access_token || !session.user?.id) throw new Error('Invalid session');
    if (!(session.expires_at > Date.now() / 1000 + (refresh ? 35 : 0))) {
      if (!live || !refresh || !session.refresh_token) throw new Error('Session ended');
      const renewed = await request('/auth/v1/token', { grant_type: 'refresh_token' }, null, {
        refresh_token: session.refresh_token
      });
      if (renewed.user?.id !== session.user.id) throw new Error('Account changed while refreshing');
      raw = storeSession(renewed, raw);
      session = JSON.parse(raw);
    }
    const verified = await request('/auth/v1/user', {}, session.access_token);
    if (verified.id !== session.user.id || readStored() !== raw) throw new Error('Session changed');
    user = verified;
    storedSession = raw;
    return { id: user.id, guest: Boolean(user.is_anonymous) };
  }

  async function refreshIfNeeded() {
    if (!isCurrentAccount()) throw new Error('Session changed');
    if (session.expires_at > Date.now() / 1000 + 35) return;
    if (!live || !session.refresh_token) throw new Error('Session ended');
    const renewed = await request('/auth/v1/token', { grant_type: 'refresh_token' }, null, { refresh_token: session.refresh_token });
    if (renewed.user?.id !== user.id) throw new Error('Account changed');
    storedSession = storeSession(renewed, storedSession);
    session = JSON.parse(storedSession);
  }
  return {
    account,
    refreshIfNeeded,
    async album(action, turn, guess) {
      if (!live || !isCurrentAccount()) throw Error('Inactive session');
      await refreshIfNeeded();
      if (!isCurrentAccount()) throw Error('Session changed');
      const data = await request('/rest/v1/rpc/flag_album', {}, session.access_token, {
        p_action: action, p_flag_id: turn?.id, p_token: turn?.token, p_guess: guess
      });
      if (!isCurrentAccount()) throw Error('Session changed');
      return data;
    },
    async deck(ids, previous) {
      if (!live || !isCurrentAccount()) throw new Error('Deck session unavailable');
      await refreshIfNeeded();
      if (!isCurrentAccount()) throw new Error('Session changed');
      const result = await request('/rest/v1/rpc/quiz_deck_next', {}, session.access_token, {
        p_game: 'flag', p_ids: ids, p_previous: previous
      });
      if (!isCurrentAccount()) throw new Error('Session changed');
      return result;
    },
    hasStoredAccount: () => Boolean(readStored()),
    async createGuest(captchaToken) {
      if (!live || !captchaToken || readStored()) throw new Error('Guest sign-in unavailable');
      const data = await request('/auth/v1/signup', {}, null, {
        gotrue_meta_security: { captcha_token: captchaToken }
      });
      if (!data.user?.is_anonymous) throw new Error('Expected anonymous account');
      storeSession(data, null);
    },
    isCurrentAccount,
    needsRefresh: () => Boolean(user && session.expires_at <= Date.now() / 1000 + 35),
    async completed() {
      if (!user) return [];
      const ids = [];
      let offset = 0;
      for (;;) {
        const rows = await request('/rest/v1/flag_completed', {
          select: 'flag_id', user_id: 'eq.' + user.id, order: 'flag_id.asc', offset, limit: 500
        }, session.access_token);
        if (!Array.isArray(rows)) throw new Error('Invalid progression response');
        if (!rows.length) return ids;
        ids.push(...rows.map(row => row.flag_id));
        offset += rows.length;
      }
    },
    async verifyCompleted(flagId) {
      if (!live || !isCurrentAccount()) return false;
      await refreshIfNeeded();
      const rows = await request('/rest/v1/flag_completed', {
        select: 'flag_id', user_id: 'eq.' + user.id, flag_id: 'eq.' + flagId, limit: 1
      }, session.access_token);
      return isCurrentAccount() && rows[0]?.flag_id === flagId;
    },
    async rpc(name, params) {
      const path = '/rest/v1/rpc/' + name;
      if (publicRPCs.has(name)) return request(path, params);
      if (privateRPCs.has(name) && isCurrentAccount()) { await refreshIfNeeded(); return request(path, params, session.access_token); }
      throw new Error('RPC is unavailable for this session');
    }
  };
}

const sampleFlags = [
  { id: 'ci', name: 'Côte d’Ivoire', category: 'countries', continent: 'Africa', pattern: 'vertical', colors: ['#f77f00', '#fff', '#009e60'] },
  { id: 'fr', name: 'France', category: 'countries', continent: 'Europe', pattern: 'vertical', colors: ['#0055a4', '#fff', '#ef4135'] },
  { id: 'it', name: 'Italy', category: 'countries', continent: 'Europe', pattern: 'vertical', colors: ['#009246', '#fff', '#ce2b37'] },
  { id: 'de', name: 'Germany', category: 'countries', continent: 'Europe', pattern: 'horizontal', colors: ['#000', '#d00', '#ffce00'] },
  { id: 'jp', name: 'Japan', category: 'countries', continent: 'Asia', pattern: 'circle', colors: ['#fff', '#bc002d'] },
  { id: 'ua', name: 'Ukraine', category: 'countries', continent: 'Europe', pattern: 'horizontal', colors: ['#0057b7', '#ffdd00'] },
  { id: 'jp-13', name: 'Tokyo', category: 'regions', subcategory: 'Japanese Prefectures', pattern: 'circle', colors: ['#fff', '#591f8c'] },
  { id: 'crest-test', name: 'Sample coat of arms', category: 'coat_of_arms', subcategory: 'Sample coats of arms', pattern: 'circle', colors: ['#2259a9', '#ffe54e'] }
];

function sampleArt(flag) {
  const { pattern, colors } = flag;
  const shapes = pattern === 'circle'
    ? `<rect width="300" height="200" fill="${colors[0]}"/><circle cx="150" cy="100" r="52" fill="${colors[1]}"/>`
    : colors.map((color, index) => {
        const vertical = pattern === 'vertical';
        const size = (vertical ? 300 : 200) / colors.length;
        return `<rect x="${vertical ? size * index : 0}" y="${vertical ? 0 : size * index}" width="${vertical ? size : 300}" height="${vertical ? 200 : size}" fill="${color}"/>`;
      }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 200">${shapes}</svg>`;
}

// Simulates the server contract without a network connection or persistent storage.
export function createMockFlagApi(registered) {
  const completed = new Set(registered ? ['fr'] : []);
  let account = registered ? { guest: false } : null;
  let current;
  let streak = 0;
  let longest = registered ? 3 : 0;
  let free = registered ? 1 : 0;
  let days = registered ? 4 : 0;
  let playedToday = false;

  function counters() {
    return { streak, longest_streak: longest, free_players: free, play_days: days };
  }

  return {
    account: async () => account,
    completed: async () => [...completed],
    async album(action, turn, guess) {
      const flag = sampleFlags.find(item => item.id === turn?.id);
      if (action === 'state') return {...counters(),missed:[]};
      if (action === 'letter') return {letter:flag.name[0]};
      if (action === 'start') {
        if (current !== flag.id) await this.rpc('flag_start_round',{p_flag_id:flag.id});
        return {svg:sampleArt(flag),streak};
      }
      if (action === 'skip') { current=null; streak=0; return {status:'skipped',display_name:flag.name,streak}; }
      const result=await this.rpc(action==='free'?'use_free_flag':'submit_flag_guess',{p_flag_id:flag.id,p_guess:guess});
      return {...result,display_name:flag.name};
    },
    async ensureGuest() {
      account ||= { guest: true };
      return account;
    },
    async rpc(name, params = {}) {
      const { p_flag_id, p_guess, p_category, p_subcategory } = params;
      const flag = sampleFlags.find(item => item.id === p_flag_id);
      switch (name) {
        case 'get_flag_list':
          return sampleFlags.map(({ id, category, subcategory, continent }) => ({ id, category, subcategory, continent }));
        case 'get_flag_svg':
          return sampleArt(flag);
        case 'all_flag_names':
          return sampleFlags.filter(item => (!p_category || item.category === p_category)
            && (!p_subcategory || item.subcategory === p_subcategory)).map(item => item.name);
        case 'get_my_flag_rewards':
          return counters();
        case 'flag_start_round':
          if (current) streak = 0;
          current = p_flag_id;
          return null;
        case 'use_free_flag':
        case 'submit_flag_guess': {
          if (!account || !flag || current !== p_flag_id) return { status: 'error' };
          if (completed.has(flag.id)) {
            current = null;
            return { status: 'already_completed', ...counters() };
          }
          if (name === 'use_free_flag') {
            if (!free) return { status: 'error' };
            free--;
            completed.add(flag.id);
            current = null;
            return { status: 'revealed', display_name: flag.name, ...counters() };
          }
          current = null;
          let earned = false;
          if (!playedToday) {
            playedToday = true;
            days++;
            if (days % 5 === 0 && free < 3) {
              free++;
              earned = true;
            }
          }
          if (normaliseAnswer(flag.name) === normaliseAnswer(p_guess)) {
            streak++;
            longest = Math.max(longest, streak);
            completed.add(flag.id);
            return { status: 'correct', display_name: flag.name, earned_free_player: earned, ...counters() };
          }
          streak = 0;
          return { status: 'wrong', earned_free_player: earned, ...counters() };
        }
        default:
          throw new Error('Unknown Flag Quiz RPC');
      }
    }
  };
}
