import { shouldShowAnswers } from '../shared/quiz-settings.js?v=shorturls1';
import { createDiscoKeyboard } from '../shared/keyboard.js?v=scrollall1';
import { createSuggestions } from '../shared/suggestions.js';
import { createRoundPool, createServerRoundPool } from '../shared/rounds.js?v=deck1';
import { createMockFlagApi, createFlagApi, productionPlay } from './api.js?v=album1';
import { guestChallenge } from './turnstile.js';

import {album, groupKey, groupName} from './album.js?v=continuous1';
const query = new URLSearchParams(location.search);
const readOnly = !productionPlay && query.get('mode') === 'read';
const live = productionPlay || ['play', 'live'].includes(query.get('mode'));
const usesRealData = readOnly || live;
const registered = query.get('account') === 'registered';
const api = usesRealData ? createFlagApi({ live }) : createMockFlagApi(registered);

const byId = id => document.getElementById(id);
const main = document.querySelector('main');
const back = main.querySelector('.back');
const filterDialog = byId('filters');
const result = byId('capital-result');
const flag = byId('flag');
const notice = byId('notice');
const feedback = byId('feedback');
const guestDialog = byId('guest-check');
const keyboardContainer = byId('answer-keyboard');
const nameLists = new Map();
let suggest = () => [];
let account, catalog = [], counters = {}, completed = new Set(), missed = new Set();
let round, current, active = false, busy = false, generation = 0;
const keyboard = createDiscoKeyboard(keyboardContainer, {
  submitOnSuggestion: true, suggestionLimit: 3, scrollAllSuggestions: true, hideEmptySuggestions: true,
  suggest: text => suggest(text),
  placeholder: 'Country or region…',
  onSubmit: guess => submit('guess',guess),
  onSkip: () => submit('skip')
});
const skip = document.createElement('button');
skip.id = 'skip';
skip.textContent = 'Skip';
skip.onclick = () => submit('skip');
keyboardContainer.querySelector('.disco-answer').append(skip);

function controls(enabled) {
  active = enabled;
  keyboard.setEnabled(enabled);
  skip.disabled = byId('letter').disabled = byId('map-hint').disabled = !enabled;
  byId('reward').hidden = !enabled || !counters.free_players;
  byId('open-filters').disabled = busy || !catalog.length;
}
function status(text = '', retry) {
  feedback.textContent = text;
  notice.hidden = !text;
  byId('retry').hidden = !retry;
  byId('retry').onclick = retry || null;
}
function checkSession() {
  if (usesRealData && (account ? !api.isCurrentAccount() : live && api.hasStoredAccount())) {
    location.reload();
    return false;
  }
  return true;
}
function view(id) {
  for (const key of ['album','play','summary']) byId(key).hidden = key !== id;
  main.classList.toggle('playing',id === 'play');
  byId('round-head').hidden = id !== 'play';
  main.querySelector('.game-leaderboard').hidden = id === 'play';
  back.hidden = id !== 'album';
  byId('back-album').hidden = !back.hidden;
  byId('resume').hidden = true;
  status();
  window.scrollTo(0,0);
}
const storageKey = () => 'disco.flags.round.1.'+account.id;
function persist() {
  if (!live || !account) return;
  try {
    if (round) localStorage.setItem(storageKey(),JSON.stringify(round));
    else localStorage.removeItem(storageKey());
  } catch { /* Server completions and misses are independent of device storage. */ }
}
function restore() {
  if (!live || !account) return;
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey()));
    const groups = new Set(catalog.map(groupKey));
    if (Array.isArray(saved?.groups) && saved.groups.every(k=>groups.has(k)) &&
        Array.isArray(saved.outcomes) && saved.outcomes.every(o=>o?.id && typeof o.status==='string') &&
        saved.groups.length > 0 &&
        (!saved.turn || catalog.some(f=>f.id===saved.turn.id))) {
      // Existing ten-question checkpoints become continuous sessions.
      delete saved.limit;
      round = saved;
    }
  } catch { /* Ignore damaged storage. */ }
}
function showAlbum() {
  ++generation;
  busy = false;
  controls(false);
  view('album');
  album(byId('album'),catalog,completed,missed,begin,byId('album').querySelector('.expand')?.ariaExpanded === 'true');
  byId('resume').hidden = !round;
  const gate = live && !account;
  byId('start-guest').hidden = byId('pilot-profile').hidden = !gate;
  if (gate) {
    status('Sign in or play as guest to collect flags.');
    for (const button of byId('album').querySelectorAll('.button:not(:disabled)')) {
      button.onclick = () => byId('start-guest').focus();
    }
  }
  if (!usesRealData) status('Preview · Sample flags');
}
function begin(items, practice = false) {
  if (busy || !checkSession() || (live && !account)) return;
  const eligible = items.filter(item => !completed.has(item.id));
  if (!eligible.length) return showAlbum();
  round = {groups:[...new Set(items.map(groupKey))],practice,outcomes:[]};
  persist();
  void next();
}
function selectionItems() {
  return catalog.filter(f=>round.groups.includes(groupKey(f)));
}
function eligible() {
  const remaining = selectionItems().filter(f=>!completed.has(f.id) &&
    (!round.practice || missed.has(f.id)));
  const attempted = new Set(round.outcomes.map(o=>o.id));
  const fresh = remaining.filter(f=>!attempted.has(f.id));
  if (fresh.length) return fresh;
  // Misses return after the other remaining flags have been tried.
  // Never stop simply because ten questions have been answered.
  const previous = round.outcomes.at(-1)?.id;
  return remaining.length > 1 ? remaining.filter(f=>f.id!==previous) : remaining;
}
function header() {
  const items = selectionItems();
  byId('collection').textContent = round.practice ? 'Missed' : round.groups.length === 1 ? groupName(current)
    : round.groups.every(k=>JSON.parse(k)[0]==='countries') ? 'Country flags' : 'Flags';
  byId('position').textContent = round.practice
    ? items.filter(f=>missed.has(f.id)&&!completed.has(f.id)).length+' remaining'
    : items.filter(f=>completed.has(f.id)).length+' / '+items.length+' collected';
  byId('capital-streak').hidden = !counters.streak;
  byId('capital-streak-text').textContent = counters.streak+' in a row';
}
async function loadNames(item) {
  const params = {p_category:item.category,p_subcategory:item.category==='countries'?null:item.subcategory};
  const key = JSON.stringify(params);
  if (!nameLists.has(key)) nameLists.set(key,await api.rpc('all_flag_names',params));
  return createSuggestions(nameLists.get(key));
}
async function next() {
  if (busy || !checkSession()) return;
  const run = ++generation;
  busy = true;
  controls(false);
  keyboard.reset();
  view('play');
  byId('browse-catalog').hidden = true;
  byId('play').style.visibility = 'hidden';
  status('Loading flag…');
  try {
    if (!account && !usesRealData) account = await api.ensureGuest();
    if (!round.turn) {
      const items = eligible();
      if (!items.length) return finish();
      const pool = live ? createServerRoundPool(items,{
        choose:(ids)=>api.deck(ids,round.outcomes.at(-1)?.id ?? null),
        isEligible:item=>!completed.has(item.id)
      }) : createRoundPool(items);
      const item = await pool.next();
      if (run !== generation) return;
      if (!item) return finish();
      round.turn = {id:item.id, token:crypto.randomUUID()};
      persist();
    }
    const turn = round.turn;
    current = catalog.find(f=>f.id===turn.id);
    const [data, names] = await Promise.all([
      readOnly ? {} : api.album('start',turn),
      readOnly ? null : loadNames(current)
    ]);
    if (run !== generation || !checkSession()) return;
    if (data.status === 'changed') {
      delete round.turn;
      persist();
      busy = false;
      status('This round changed on another device.',next);
      return;
    }
    if (data.status === 'collected') {
      completed.add(turn.id);
      missed.delete(turn.id);
      delete round.turn;
      persist();
      busy = false;
      return next();
    }
    const svg = data.svg || await api.rpc('get_flag_svg',{p_flag_id:turn.id});
    if (run !== generation || !svg?.includes('<svg')) throw Error();
    flag.src = 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
    await flag.decode();
    if (run !== generation || !checkSession()) return;
    suggest = names;
    counters.streak = data.streak ?? counters.streak;
    header();
    const country = current.category === 'countries';
    byId('question').textContent = country ? 'Which flag is this?' : current.category === 'regions' ? 'Which region is this?' : 'Whose coat of arms?';
    byId('proportions').hidden = !data.checked;
    byId('continent').hidden = !country;
    byId('continent').textContent = country ? current.continent : '';
    byId('map-hint').hidden = !country || !data.map;
    byId('letter').hidden = readOnly;
    byId('letter').textContent = '+ First letter';
    keyboardContainer.hidden = readOnly;
    byId('browse-catalog').hidden = !readOnly;
    flag.hidden = false;
    byId('play').style.visibility = '';
    status();
    busy = false;
    if (data.receipt) return await answered(data.receipt);
    controls(!readOnly);
  } catch {
    if (run !== generation) return;
    busy = false;
    controls(false);
    status('Could not load this flag.',next);
  }
}
async function submit(action, guess) {
  if (!active || busy || !checkSession()) return;
  const run = generation;
  busy = true;
  controls(false);
  status('Saving…');
  round.turn.guess = guess;
  persist();
  try {
    const response = await api.album(action,round.turn,guess);
    if (run !== generation || !checkSession()) return;
    await answered(response);
  } catch {
    if (run !== generation) return;
    busy = false;
    controls(false);
    status('Could not confirm your answer. Reload this flag.',next);
  }
}
async function answered(response) {
  const {status:outcome,display_name:name} = response;
  const found = ['correct','revealed','already_completed'].includes(outcome);
  if (!name || (!found && !['wrong','skipped'].includes(outcome))) throw Error();
  if (found && live && !await api.verifyCompleted(current.id)) throw Error();
  if (!checkSession()) return;
  if (found) {
    completed.add(current.id);
    missed.delete(current.id);
  } else missed.add(current.id);
  Object.assign(counters,response);
  busy = false;
  controls(false);
  status();
  const subset = catalog.filter(f=>groupKey(f)===groupKey(current));
  const title = {correct:'Correct',wrong:'Incorrect',skipped:'Skipped',revealed:'Free flag',already_completed:'Already collected'};
  result.dataset.result = found ? 'correct' : 'wrong';
  byId('capital-result-title').textContent = title[outcome];
  const earned = outcome === 'correct' || outcome === 'revealed';
  byId('capital-result-streak').textContent = [earned?'+1 point':'0 points',counters.streak+' in a row',response.earned_free_player?'Free flag earned':''].filter(Boolean).join(' · ');
  byId('result-art').src = flag.src;
  const answer = byId('capital-result-answer');
  answer.textContent = name;
  answer.hidden = !found && !shouldShowAnswers();
  byId('reveal').hidden = !answer.hidden;
  header();
  byId('progress').textContent = groupName(current)+' · '+subset.filter(f=>completed.has(f.id)).length+' / '+subset.length;
  const guess = byId('capital-result-guess');
  guess.hidden = outcome !== 'wrong';
  guess.textContent = guess.hidden ? '' : 'You guessed '+(round.turn.guess || '—');
  byId('capital-next').onclick = () => {
    result.close();
    advance(outcome);
  };
  result.showModal();
}
function advance(outcome) {
  round.outcomes.push({id:current.id,status:outcome});
  delete round.turn;
  persist();
  void next();
}
function finish() {
  busy = false;
  controls(false);
  view('summary');
  const previous = round;
  const outcomes = previous.outcomes.map(o=>o.status);
  const right = outcomes.filter(s=>s==='correct').length;
  const wrong = outcomes.filter(s=>s==='wrong').length;
  const skipped = outcomes.filter(s=>s==='skipped').length;
  const found = right + outcomes.filter(s=>s==='revealed').length;
  byId('score').textContent = right+' correct · '+wrong+' wrong · '+skipped+' skipped';
  byId('points').textContent = found+' newly collected · '+found+(found===1?' point':' points');
  const items = catalog.filter(f=>previous.groups.includes(groupKey(f)) && (!previous.practice || missed.has(f.id)));
  byId('again').disabled = !items.some(f=>!completed.has(f.id));
  byId('again').onclick = () => begin(items,previous.practice);
  byId('practice').disabled = !missed.size;
  byId('practice').onclick = () => begin(catalog.filter(f=>missed.has(f.id)),true);
  round = null;
  persist();
}
byId('open-filters').onclick = () => {
  const values = [];
  if (Number.isInteger(counters.play_days)) values.push((counters.play_days%5 || (counters.play_days?5:0))+'/5 reward days');
  if (Number.isInteger(counters.free_players)) values.push(counters.free_players+' free flags');
  byId('progress-details').hidden = !values.length;
  byId('progress-details').textContent = values.join(' · ');
  filterDialog.showModal();
};
byId('apply-filters').onclick = () => filterDialog.close();
byId('reward').onclick = () => { filterDialog.close(); void submit('free'); };
byId('reveal').onclick = () => { byId('capital-result-answer').hidden = false; byId('reveal').hidden = true; };
result.oncancel = event => event.preventDefault();
byId('home').onclick = showAlbum;
byId('resume').onclick = next;
byId('browse-catalog').onclick = () => advance('viewed');
byId('back-album').onclick = () => { if (!busy) showAlbum(); };
async function hint(action) {
  const turn = round?.turn;
  if (!active || !turn) return;
  try {
    const data = await api.album(action,turn);
    if (!active || turn !== round?.turn || !checkSession()) return;
    if (action === 'letter') byId('letter').textContent = 'First letter · '+data.letter;
    else {
      byId('map').querySelector('img').src = 'data:image/webp;base64,'+data.image;
      byId('map').showModal();
    }
    status();
  } catch {
    if (active && turn === round?.turn) status('Hint unavailable. Try again.');
  }
}
byId('letter').onclick = e => { if (e.detail) e.currentTarget.blur(); void hint('letter'); };
byId('map').onclose = () => byId('map-hint').blur();
filterDialog.onclose = () => byId('open-filters').blur();
byId('map-hint').onclick = () => hint('map');
byId('map').querySelector('button').onclick = () => {
  byId('map').close();
  byId('map-hint').blur();
};
byId('cancel-guest').onclick = () => guestDialog.close();
byId('start-guest').onclick = async () => {
  byId('start-guest').disabled = true;
  try {
    await api.createGuest(await guestChallenge(guestDialog,byId('turnstile-widget')));
    await initialise();
  } catch {
    if (api.hasStoredAccount()) location.reload();
    else status('Guest verification failed. Try again or sign in.');
  } finally { byId('start-guest').disabled = false; }
};
async function initialise() {
  busy = true;
  controls(false);
  status('Loading flags…');
  try {
    catalog = await api.rpc('get_flag_list');
    if (!catalog?.length) throw Error();
    account = await api.account({refresh:live});
    if (account) {
      const [progress,state] = await Promise.all([api.completed(),live?api.album('state'):api.rpc('get_my_flag_rewards')]);
      if (!checkSession()) return;
      completed = new Set(progress);
      counters = state;
      missed = new Set(catalog.filter(f=>!completed.has(f.id) && state.missed?.includes(f.id)).map(f=>f.id));
      restore();
    }
    showAlbum();
  } catch {
    status('Could not load your album.',initialise);
    byId('pilot-profile').hidden = false;
  }
}
if (live) {
  window.addEventListener('focus',()=>{ if (catalog.length && !busy) checkSession(); });
  window.addEventListener('pageshow',e=>{ if (e.persisted) location.reload(); });
  document.addEventListener('visibilitychange',()=>{ if (!document.hidden && !busy) checkSession(); });
}
void initialise();
