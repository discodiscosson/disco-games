import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../flag-quiz/public-config.js';
import { api as preview } from './preview-api.js?v=1';

const live = location.origin === 'https://www.disco.games' && location.pathname === '/play/mumla';
const sessionKey = 'sb-' + new URL(SUPABASE_URL).hostname.split('.')[0] + '-auth-token';

function readSession() {
  let encoded = '';
  for (let i=0; i<10; i++) {
    const prefix = `${sessionKey}.${i}=`;
    const part = document.cookie.split('; ').find(value => value.startsWith(prefix));
    if (!part) break;
    encoded += part.slice(prefix.length);
  }
  try {
    const session = JSON.parse(encoded ? decodeURIComponent(encoded) : localStorage.getItem(sessionKey));
    return session?.expires_at > Date.now()/1000 ? session : null;
  } catch { return null; }
}

let day;
async function rpc(name, args = {}, personal = false) {
  const session = readSession();
  if (personal && !session?.access_token) throw new Error('Sign in required');
  const headers = { apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' };
  if (session?.access_token) headers.Authorization = 'Bearer ' + session.access_token;
  const response = await fetch(new URL('/rest/v1/rpc/mumla_' + name, SUPABASE_URL), {
    method: 'POST', headers, body: JSON.stringify(args), credentials: 'omit',
    redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) throw new Error('Mumla request failed');
  return response.json();
}

const liveApi = {
  async puzzle() {
    const result = await rpc('puzzle_day');
    if (!result.available) throw new Error('Puzzle unavailable');
    day = result.day;
    return { label: 'Dagens ord · Nr ' + result.number };
  },
  async myPlay() {
    return await rpc('my_play', {}, true) ?? { guesses: [], results: [], done: false, won: false };
  },
  guess: guess => rpc('check_guess', { p_guess: guess }, true),
  wordDetails: async () => {
    const word = await rpc('word_details', { p_day: day }, true);
    return { ...word, forms: word.forms ?? [] };
  },
  myStats: () => rpc('my_stats', {}, true),
  leaderboard: async () => (await rpc('leaderboard')).map(row => ({ ...row, id: row.public_id })),
  playerStats: id => rpc('player_stats', { p_public_id: id })
};

export const api = live ? liveApi : preview;
