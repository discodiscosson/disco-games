import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../flag-quiz/public-config.js';
import { checkGuessResult, throwGuessRequestError } from '../shared/mumla-guess-errors.js?v=1';
import { guestChallenge } from '../flag-quiz/turnstile.js';

const production = ['https://www.disco.games', 'https://disco.games'].includes(location.origin);
export const pilot = location.origin === 'https://disco-games-git-disco-20-disco8.vercel.app'
  && location.pathname === '/play/mumla'
  && new URLSearchParams(location.search).get('mode') === 'pilot';
const live = production || pilot;
export const guestControls = live;
const claimKey = pilot ? 'disco-mumla-pilot-claim' : 'disco-mumla-guest-claim-v1';
const pilotGuestKey = 'disco-mumla-pilot-guest';
const previewGoogleKey = 'disco-preview-google-auth-v1';
const sessionKey = 'sb-' + new URL(SUPABASE_URL).hostname.split('.')[0] + '-auth-token';

function readSession() {
  if (pilot) {
    try {
      return JSON.parse(sessionStorage.getItem(previewGoogleKey) || sessionStorage.getItem(pilotGuestKey));
    } catch { return null; }
  }
  let encoded = '';
  for (let i=0; i<10; i++) {
    const prefix = `${sessionKey}.${i}=`;
    const part = document.cookie.split('; ').find(value => value.startsWith(prefix));
    if (!part) break;
    encoded += part.slice(prefix.length);
  }
  try {
    const session = JSON.parse(encoded ? decodeURIComponent(encoded) : localStorage.getItem(sessionKey));
    return session?.access_token ? session : null;
  } catch { return null; }
}

let refreshing;
function storeSession(raw) {
  const { access_token, refresh_token, user, expires_in, token_type } = raw;
  const expires_at = raw.expires_at ?? Math.floor(Date.now()/1000) + expires_in;
  if (!access_token || !refresh_token || !user?.id || !(expires_at > Date.now()/1000)) throw new Error('Invalid session');
  const encoded = encodeURIComponent(JSON.stringify({access_token,refresh_token,user,expires_in,expires_at,token_type}));
  if (pilot) {
    if (!user.is_anonymous) throw new Error('Refresh registered session through Profile');
    sessionStorage.setItem(pilotGuestKey, decodeURIComponent(encoded));
    return readSession();
  }
  if (encoded.length > 30000) throw new Error('Session too large');
  for (let i=0; i<10; i++) {
    const name = `${sessionKey}.${i}`;
    const part = encoded.slice(i*3000,(i+1)*3000);
    if (part || document.cookie.split('; ').some(item => item.startsWith(name+'='))) {
      document.cookie = `${name}=${part}; Path=/; Max-Age=${part ? 34560000 : 0}; SameSite=Lax; Secure; Domain=.disco.games`;
    }
  }
  if (readSession()?.access_token !== access_token) throw new Error('Session storage unavailable');
  localStorage.removeItem(sessionKey);
  return readSession();
}

async function auth(path, body) {
  const response = await fetch(new URL('/auth/v1/'+path,SUPABASE_URL),{
    method:'POST', headers:{apikey:SUPABASE_ANON_KEY,'Content-Type':'application/json'},
    body:JSON.stringify(body),credentials:'omit',redirect:'error',cache:'no-store',
    signal:AbortSignal.timeout(10000)
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw Object.assign(new Error('Account request failed'), { code: error.error_code, status: response.status });
  }
  return response.json();
}

async function sessionForRequest() {
  const session = readSession();
  if (!session || session.expires_at > Date.now()/1000+35) return session;
  if (pilot && !session.user?.is_anonymous) throw new Error('Open Profile to renew your session');
  if (!session.refresh_token || !session.user?.id) throw Object.assign(new Error('Session expired'), { status: 401 });
  refreshing ??= auth('token?grant_type=refresh_token',{refresh_token:session.refresh_token})
    .then(renewed => {
      if (renewed.user?.id!==session.user.id || readSession()?.access_token!==session.access_token) {
        throw new Error('Session changed');
      }
      return storeSession(renewed);
    }).finally(()=>{refreshing=undefined;});
  return refreshing;
}

export async function validateSession() {
  const saved = readSession();
  if (!saved) return false;
  let session;
  try {
    session = await sessionForRequest();
    const response = await fetch(new URL('/auth/v1/user', SUPABASE_URL), {
      headers: { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + session.access_token },
      credentials: 'omit', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) throw Object.assign(new Error('Session check failed'), { status: response.status });
    if ((await response.json()).id !== session.user?.id) throw new Error('Session user mismatch');
    return true;
  } catch (error) {
    if (error.status !== 401 && !['session_not_found', 'refresh_token_not_found', 'refresh_token_already_used', 'bad_jwt', 'user_not_found'].includes(error.code)) throw error;
    if (readSession()?.access_token !== (session ?? saved).access_token) throw new Error('Session changed');
    if (pilot) {
      sessionStorage.removeItem(previewGoogleKey);
      sessionStorage.removeItem(pilotGuestKey);
    } else {
      localStorage.removeItem(sessionKey);
      for (let i = 0; i < 10; i++) {
        document.cookie = `${sessionKey}.${i}=; Path=/; Max-Age=0; SameSite=Lax; Secure; Domain=.disco.games`;
      }
    }
    return false;
  }
}

export async function playAsGuest(dialog, widget) {
  if (!live || readSession()) throw new Error('Session already available');
  const token = await guestChallenge(dialog,widget);
  if (!token || readSession()) throw new Error('Guest verification unavailable');
  const result = await auth('signup',{gotrue_meta_security:{captcha_token:token}});
  if (!result.user?.is_anonymous || readSession()) throw new Error('Expected anonymous session');
  storeSession(result);
}

export const pilotAccountId = () => pilot ? readSession()?.user?.id : null;
export const hasSession = () => Boolean(readSession());
export const hasGuest = () => Boolean(live && readSession()?.user?.is_anonymous);
export async function prepareGuestClaim() {
  if (!hasGuest()) throw new Error('Guest session required');
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
  await rpc('prepare_guest_claim',{p_token:token},true);
  sessionStorage.setItem(claimKey,token);
}
export async function claimGuest() {
  const token = sessionStorage.getItem(claimKey);
  if (!live || !token || !readSession() || hasGuest()) return false;
  await rpc('claim_guest',{p_token:token},true);
  sessionStorage.removeItem(claimKey);
  return true;
}

export async function redeemLegacyGuest(ticket) {
  const session = await sessionForRequest();
  if (!production || !session) throw new Error('Current session required');
  const response = await fetch('/api/mumla-legacy-claim', {
    method:'POST', headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},
    body:JSON.stringify({ticket}), cache:'no-store',signal:AbortSignal.timeout(10000)
  });
  if (!response.ok) throw new Error('Legacy history unavailable');
}

let day;
async function rpc(name, args = {}, personal = false, prefix = 'mumla_') {
  const session = await sessionForRequest();
  if (personal && !session?.access_token) throw new Error('Sign in required');
  const headers = { apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' };
  if (session?.access_token) headers.Authorization = 'Bearer ' + session.access_token;
  const response = await fetch(new URL('/rest/v1/rpc/' + prefix + name, SUPABASE_URL), {
    method: 'POST', headers, body: JSON.stringify(args), credentials: 'omit',
    redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) {
    if (name === 'check_guess') await throwGuessRequestError(response, args.p_guess, new URL('./allowed.txt', import.meta.url));
    throw new Error('Mumla request failed');
  }
  return response.json();
}

const liveApi = {
  async puzzle() {
    const result = await rpc('puzzle_day');
    if (!result.available) throw new Error('Puzzle unavailable');
    day = result.day;
    return { day, number: result.number, label: 'Dagens ord · #' + result.number };
  },
  otherPlay: () => rpc('my_play', { p_day: day }, true, 'mumla_eng_'),
  async myPlay() {
    return await rpc('my_play', {}, true) ?? { guesses: [], results: [], done: false, won: false };
  },
  guess: async guess => checkGuessResult(await rpc('check_guess', { p_guess: guess }, true)),
  wordDetails: async () => {
    const word = await rpc('word_details', { p_day: day }, true);
    return { ...word, forms: word.forms ?? [] };
  },
  myStats: () => rpc('my_stats', {}, true),
  leaderboard: async () => (await rpc('leaderboard')).map(row => ({ ...row, id: row.public_id })),
  playerStats: id => rpc('player_stats', { p_public_id: id })
};

export const api = live ? liveApi : (await import('./preview-api.js?v=result1')).api;
