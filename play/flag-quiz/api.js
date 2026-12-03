import { SUPABASE_URL, SUPABASE_ANON_KEY } from './public-config.js';
import { normaliseAnswer } from '../shared/suggestions.js';

const previewHost = 'disco-games-git-disco-20-disco8.vercel.app';
const sessionKey = 'disco-preview-google-auth-v1';
const publicRPCs = new Set(['get_flag_list', 'get_flag_svg', 'all_flag_names']);
const privateRPCs = new Set(['get_my_flag_rewards']);
const pilotAccountDigest = 'de66f0d17bf028d39150c96a538d186c8c9019ef5ee0cdadb608c49042771fb2';
const pilotRoundsKey = 'disco-flag-pilot-rounds-v1';
const pilotRoundLimit = 5;

export function createPreviewFlagApi({ live = false } = {}) {
  let session;
  let user;
  let storedSession;
  let startedFlag;

  function isCurrentAccount() {
    return Boolean(user && storedSession === sessionStorage.getItem(sessionKey)
      && session.expires_at > Date.now() / 1000);
  }

  function remainingRounds() {
    const used = Number(localStorage.getItem(pilotRoundsKey) ?? '0');
    return Number.isInteger(used) && used >= 0 ? Math.max(0, pilotRoundLimit - used) : 0;
  }

  async function request(path, params, token, body) {
    if (location.protocol !== 'https:' || location.hostname !== previewHost || location.pathname !== '/play/flag-quiz') {
      throw new Error('Flag Quiz test is restricted to the approved preview');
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
      headers, credentials: 'omit', redirect: 'error', cache: 'no-store',
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    if (!response.ok) throw new Error('Flag Quiz request failed');
    const text = await response.text();
    return text ? JSON.parse(text) : null;
  }

  return {
    async account() {
      const raw = sessionStorage.getItem(sessionKey);
      session = JSON.parse(raw || 'null');
      if (!session?.access_token || !(session.expires_at > Date.now() / 1000)) return null;
      const verified = await request('/auth/v1/user', {}, session.access_token);
      if (verified.id !== session.user?.id || sessionStorage.getItem(sessionKey) !== raw) {
        throw new Error('Preview session changed');
      }
      if (live) {
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('disco-flag-pilot-v1:' + verified.id));
        const hex = [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
        if (verified.is_anonymous || hex !== pilotAccountDigest) return null;
      }
      user = verified;
      storedSession = raw;
      return { guest: Boolean(user.is_anonymous) };
    },
    isCurrentAccount,
    remainingRounds,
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
      const rows = await request('/rest/v1/flag_completed', {
        select: 'flag_id', user_id: 'eq.' + user.id, flag_id: 'eq.' + flagId, limit: 1
      }, session.access_token);
      return isCurrentAccount() && rows[0]?.flag_id === flagId;
    },
    async rpc(name, params) {
      const path = '/rest/v1/rpc/' + name;
      if (publicRPCs.has(name)) return request(path, params);
      if (privateRPCs.has(name) && isCurrentAccount()) return request(path, params, session.access_token);
      if (live && isCurrentAccount() && name === 'flag_start_round') {
        const remaining = remainingRounds();
        if (!remaining) throw new Error('Live test round limit reached');
        localStorage.setItem(pilotRoundsKey, String(pilotRoundLimit - remaining + 1));
        startedFlag = null;
        const result = await request(path, {}, session.access_token, params);
        if (isCurrentAccount()) startedFlag = params.p_flag_id;
        return result;
      }
      if (live && isCurrentAccount() && name === 'submit_flag_guess' && startedFlag === params?.p_flag_id) {
        startedFlag = null;
        return request(path, {}, session.access_token, params);
      }
      throw new Error('RPC is unavailable in read-only preview');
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
  let started;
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
    revealAnswer: id => sampleFlags.find(flag => flag.id === id)?.name,
    completed: async () => [...completed],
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
          started = performance.now();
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
          if (performance.now() - started > 25000) {
            streak = 0;
            return { status: 'timeout', ...counters() };
          }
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
