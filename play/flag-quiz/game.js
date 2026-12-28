import { shouldShowAnswers } from '../shared/quiz-settings.js?v=shorturls1';
import { createDiscoKeyboard } from '../shared/keyboard.js?v=scrollall1';
import { createSuggestions } from '../shared/suggestions.js';
import { createRoundPool, createServerRoundPool } from '../shared/rounds.js?v=deck1';
import { createMockFlagApi, createFlagApi, productionPlay } from './api.js?v=album1';
import { guestChallenge } from './turnstile.js';

import {album, groupKey, groupName, continentOrder} from './album.js?v=album1';
const query = new URLSearchParams(location.search);
const readOnly = !productionPlay && query.get('mode') === 'read';
const live = productionPlay || ['play', 'live'].includes(query.get('mode'));
const usesRealData = readOnly || live;
const registered = query.get('account') === 'registered';
const api = usesRealData ? createFlagApi({ live }) : createMockFlagApi(registered);

const categories = [['countries','Countries'],['regions','States & regions'],['coat_of_arms','Coats of arms']];
const byId = id => document.getElementById(id);
const main = document.querySelector('main');
const back = main.querySelector('.back');
const filterDialog = byId('filters');
const filterGroups = byId('filter-groups');
const result = byId('capital-result');
const flag = byId('flag');
const notice = byId('notice');
const feedback = byId('feedback');
const guestDialog = byId('guest-check');
const keyboardContainer = byId('answer-keyboard');
const nameLists = new Map();
let suggest = () => [];
let account, catalog = [], counters = {}, completed = new Set(), missed = new Set();
let round, current, selected = new Set(), active = false, busy = false, generation = 0;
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
        Number.isInteger(saved.limit) && saved.limit <= 10 && saved.limit > saved.outcomes.length &&
        (!saved.turn || catalog.some(f=>f.id===saved.turn.id))) round = saved;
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
  round = {groups:[...new Set(items.map(groupKey))],practice,limit:Math.min(10,eligible.length),outcomes:[]};
  persist();
  void next();
}
function eligible() {
  return catalog.filter(f=>round.groups.includes(groupKey(f)) && !completed.has(f.id) &&
    (!round.practice || missed.has(f.id)) && !round.outcomes.some(o=>o.id===f.id));
}
function header() {
  const pos = round.outcomes.length;
  byId('collection').textContent = round.practice ? 'Missed' : round.groups.length === 1 ? groupName(current)
    : round.groups.every(k=>JSON.parse(k)[0]==='countries') ? 'Country flags' : 'Flags';
  byId('position').textContent = 'Flag '+(pos+1)+' of '+round.limit;
  byId('marks').replaceChildren(...Array.from({length:round.limit},(_,i)=>{
    const mark = document.createElement('i');
    mark.className = round.outcomes[i]?.status || (pos === i ? 'current' : '');
    return mark;
  }));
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
      if (!items.length || round.outcomes.length >= round.limit) return finish();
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
      round.limit = Math.min(round.limit,round.outcomes.length+eligible().length);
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
  byId('marks').children[round.outcomes.length].className = outcome;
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
function showFilters() {
  filterGroups.replaceChildren();
  for (const [id, label] of categories) {
    const fieldset = document.createElement('fieldset');
    fieldset.className = 'filter-group';
    const legend = document.createElement('legend');
    legend.textContent = label;
    fieldset.append(legend);
    const items = catalog.filter(item => item.category === id);
    const groups = [...new Set(items.map(item => groupName(item) ?? null))];
    groups.sort((a, b) => id === 'countries' ? continentOrder.indexOf(a) - continentOrder.indexOf(b)
      : String(a ?? '').localeCompare(String(b ?? ''), 'en'));
    if (!groups.length) continue;
    {
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'button';
      toggle.textContent = 'Toggle group';
      toggle.setAttribute('aria-label', 'Toggle ' + label);
      toggle.addEventListener('click', () => {
        const groupInputs = [...fieldset.querySelectorAll('input')];
        const check = groupInputs.some(input => !input.checked);
        for (const input of groupInputs) input.checked = check;
      });
      fieldset.append(toggle);
    }
    for (const group of groups) {
      const row = document.createElement('label');
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.value = JSON.stringify([id, group]);
      checkbox.checked = !selected.size || selected.has(checkbox.value);
      const subset = items.filter(item => (groupName(item) ?? null) === group);
      const count = subset.filter(item => completed.has(item.id)).length;
      row.append(checkbox, document.createTextNode(`${group ?? label} · ${count}/${subset.length}`));
      fieldset.append(row);
    }
    filterGroups.append(fieldset);
  }
  filterDialog.showModal();
}
byId('open-filters').onclick = () => {
  const values = [];
  if (Number.isInteger(counters.play_days)) values.push((counters.play_days%5 || (counters.play_days?5:0))+'/5 reward days');
  if (Number.isInteger(counters.free_players)) values.push(counters.free_players+' free flags');
  byId('progress-details').hidden = !values.length;
  byId('progress-details').textContent = values.join(' · ');
  selected = new Set(round?.groups);
  showFilters();
};
byId('reset-filters').onclick = () => {
  for (const input of filterGroups.querySelectorAll('input')) input.checked = true;
};
byId('apply-filters').onclick = () => {
  selected = new Set([...filterGroups.querySelectorAll('input:checked')].map(input=>input.value));
  filterDialog.close();
  begin(catalog.filter(f=>selected.has(groupKey(f))));
};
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
