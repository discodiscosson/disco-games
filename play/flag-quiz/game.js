import { wrongAnswer } from '../shared/quiz-settings.js?v=shorturls1';
import { createDiscoKeyboard } from '../shared/keyboard.js?v=scrollall1';
import { createSuggestions } from '../shared/suggestions.js';
import { createRoundPool, createServerRoundPool } from '../shared/rounds.js?v=deck1';
import { createMockFlagApi, createFlagApi, productionPlay } from './api.js?v=shorturls1';
import { guestChallenge } from './turnstile.js';

const query = new URLSearchParams(location.search);
const readOnly = !productionPlay && query.get('mode') === 'read';
const live = productionPlay || ['play', 'live'].includes(query.get('mode'));
const usesRealData = readOnly || live;
const registered = query.get('account') === 'registered';
const api = usesRealData ? createFlagApi({ live }) : createMockFlagApi(registered);
const categories = [
  ['countries', 'Countries'], ['regions', 'Regions/Provinces'], ['coat_of_arms', 'Coat of Arms'],
  ['organizations', 'Organizations'], ['historical', 'Historical Flags']
];
const continentOrder = ['Europe', 'Asia', 'Africa', 'North America', 'South America', 'Oceania'];
const byId = id => document.getElementById(id);
let flag = byId('flag');
const feedback = byId('feedback');
const metrics = byId('metrics');
const progressDetails = byId('progress-details');
const filterDialog = byId('filters');
const filterGroups = byId('filter-groups');
const rewardButton = byId('reward');
const browseButton = byId('browse-catalog');
const retryButton = byId('retry');
const filterButton = byId('open-filters');
const guestButton = byId('start-guest');
const profileLink = byId('pilot-profile');
if (productionPlay) profileLink.href = '/#profile';
const guestDialog = byId('guest-check');

let catalog = [];
let completed = new Set();
let selected = new Set();
let account;
let accountReadFailed = false;
let current;
let generation = 0;
let active = false;
let nextRoundTimer;
let nextRoundPending = false;
let pool;
let counters = {};
let suggest = () => [];
const art = new Map();
const nameLists = new Map();
const keyboardContainer = byId('answer-keyboard');
const keyboard = createDiscoKeyboard(keyboardContainer, {
  submitOnSuggestion: true,
  suggestionLimit: 3,
  scrollAllSuggestions: true,
  hideEmptySuggestions: true,
  suggest: text => suggest(text),
  placeholder: 'Type a country or region',
  onSubmit: guess => submit('submit_flag_guess', guess),
  onSkip() {
    if (!active) return;
    pool.retry(current);
    counters.streak = 0;
    void startNext();
  }
});

const answerField = keyboardContainer.querySelector('.disco-answer');
const answerResult = document.createElement('span');
answerResult.className = 'disco-answer-result';
answerResult.setAttribute('role', 'status');
answerField.append(answerResult);

const groupName = item => item.category === 'countries' ? item.continent : item.subcategory;
const groupKey = item => JSON.stringify([item.category, groupName(item) ?? null]);
const matchesSelection = item => !selected.size || selected.has(groupKey(item));

function updateMetrics() {
  const values = [];
  if (account || !usesRealData) {
    values.push(`${completed.size} / ${catalog.length} flags found`);
  } else {
    values.push(accountReadFailed ? 'Could not verify session' : 'Sign in to see progress');
  }
  metrics.textContent = values.join(' · ');

  const details = [];
  if (Number.isInteger(counters.play_days)) details.push(`${counters.play_days % 5 || (counters.play_days ? 5 : 0)}/5 reward days`);
  if (Number.isInteger(counters.free_players)) details.push(`${counters.free_players} free flags`);
  progressDetails.textContent = details.join(' · ');
  progressDetails.hidden = !details.length;
  rewardButton.hidden = readOnly || !active || !counters.free_players;
  if (live) {
    const status = account ? (account.guest ? 'Guest' : 'Signed in') : '';
    const modeLabel = byId('mode-label');
    modeLabel.textContent = [status, !productionPlay && 'Preview'].filter(Boolean).join(' · ');
    modeLabel.hidden = !modeLabel.textContent;
  }
}

function stopInput({ pending = false } = {}) {
  active = false;
  clearTimeout(nextRoundTimer);
  nextRoundPending = false;
  keyboardContainer.toggleAttribute('data-pending', pending);
  keyboard.setEnabled(false, { preserveSuggestions: pending });
  rewardButton.disabled = pending;
  if (!pending) rewardButton.hidden = true;
}

function getCached(cache, key, read) {
  if (!cache.has(key)) {
    cache.set(key, read().catch(error => {
      cache.delete(key);
      throw error;
    }));
  }
  return cache.get(key);
}

async function namesForSelection() {
  const groups = new Map();
  for (const item of catalog.filter(matchesSelection)) {
    const subcategory = item.category === 'countries' ? null : item.subcategory;
    groups.set(JSON.stringify([item.category, subcategory]), { p_category: item.category, p_subcategory: subcategory });
  }
  const lists = await Promise.all([...groups].map(([key, params]) =>
    getCached(nameLists, key, () => api.rpc('all_flag_names', params))));
  return lists.flat();
}

async function startNext() {
  const run = ++generation;
  stopInput();
  feedback.textContent = '';
  retryButton.hidden = true;
  browseButton.hidden = true;
  filterButton.disabled = true;
  guestButton.hidden = true;
  profileLink.hidden = true;
  if (live && (!account || !api.isCurrentAccount())) {
    account = null;
    completed.clear();
    counters = {};
    current = null;
    clearAnswer();
    flag.hidden = true;
    const canCreateGuest = !accountReadFailed && !api.hasStoredAccount();
    guestButton.hidden = !canCreateGuest;
    profileLink.hidden = false;
    retryButton.hidden = canCreateGuest;
    feedback.textContent = canCreateGuest ? 'Sign in to continue or start as a guest.' : 'Could not verify your session. Try again or open Profile.';
    updateMetrics();
    return;
  }
  let target;
  try {
    current = await pool.next();
    if (run !== generation) return;
    if (live && !api.isCurrentAccount()) { clearStaleProgress(); return; }

  if (!current) {
    clearAnswer();
    flag.hidden = true;
    const finished = 'No flags left in this selection. Try another filter.';
    feedback.textContent = finished;
    filterButton.disabled = false;
    updateMetrics();
    return;
  }
    target = current;
    const svg = await getCached(art, target.id, () => api.rpc('get_flag_svg', { p_flag_id: target.id }));
    if (run !== generation) return;
    if (typeof svg !== 'string' || !svg.includes('<svg')) throw new Error('Missing flag artwork');
    const nextFlag = flag.cloneNode(false);
    nextFlag.hidden = false;
    nextFlag.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    await nextFlag.decode();
    if (run !== generation) return;

    if (!readOnly) {
      if (live && !api.isCurrentAccount()) {
        clearStaleProgress();
        return;
      }
      if (live && api.needsRefresh()) {
        await api.refreshIfNeeded();
        if (run !== generation) return;
      }
      if (account) await api.rpc('flag_start_round', { p_flag_id: target.id });
      if (run !== generation) return;
      if (live && !api.isCurrentAccount()) {
        clearStaleProgress();
        return;
      }
    }

    flag.replaceWith(nextFlag);
    flag = nextFlag;
    clearAnswer();
    byId('question').textContent = target.category === 'regions' ? 'Which region is this?'
      : target.category === 'coat_of_arms' ? 'Whose coat of arms is this?' : 'Which flag is this?';
    if (readOnly) {
      updateMetrics();
      browseButton.hidden = false;
      filterButton.disabled = false;
      feedback.textContent = 'Catalog preview · no progress is saved here.';
      return;
    }
    keyboard.setEnabled(true);
    active = true;
    filterButton.disabled = false;
    updateMetrics();
    feedback.textContent = '';

    const next = pool.peek();
    if (next) getCached(art, next.id, () => api.rpc('get_flag_svg', { p_flag_id: next.id })).catch(() => {});
  } catch {
    if (run !== generation) return;
    if (target) pool.retry(target);
    feedback.textContent = 'Could not load this round. Try again.';
    retryButton.hidden = false;
  }
}

let nextRoundDelay = 500;
function finishRound(status, message, retry, resetStreak, { label = message, revealedAnswer } = {}) {
  stopInput();
  if (retry && current) pool.retry(current);
  if (resetStreak) counters.streak = 0;
  nextRoundDelay = status === 'wrong' && revealedAnswer ? 1400 : 500;
  if (revealedAnswer && status !== 'wrong') keyboard.setAnswer(revealedAnswer);
  if (status === 'error') feedback.textContent = message;
  else showRoundResult(status, label, message);
  filterButton.disabled = true;
  updateMetrics();
  nextRoundPending = true;
  queueNextRound();
}

function showRoundResult(status, label, description = label) {
  answerField.dataset.result = status;
  answerResult.textContent = label;
  answerResult.title = description;
}

function clearAnswer() {
  keyboard.reset();
  answerField.removeAttribute('data-result');
  answerResult.textContent = '';
  answerResult.removeAttribute('title');
}

function queueNextRound() {
  if (!nextRoundPending || filterDialog.open) return;
  const run = generation;
  clearTimeout(nextRoundTimer);
  nextRoundTimer = setTimeout(() => {
    if (run === generation && nextRoundPending && !filterDialog.open) void startNext();
  }, nextRoundDelay);
}

async function submit(rpc, guess) {
  if (readOnly || !active) return;
  const run = generation;
  const target = current;
  stopInput({ pending: true });
  filterButton.disabled = true;
  try {
    if (!account) {
      account = await api.ensureGuest();
      await api.rpc('flag_start_round', { p_flag_id: target.id });
    }
    const result = await api.rpc(rpc, { p_flag_id: target.id, ...(guess === undefined ? {} : { p_guess: guess }) });
    if (run !== generation) return;
    if (live && !api.isCurrentAccount()) {
      clearStaleProgress();
      return;
    }
    Object.assign(counters, result);
    const earned = result.earned_free_player ? ' · Free flag earned' : '';
    switch (result.status) {
      case 'correct':
      case 'revealed':
      case 'already_completed':
        if (live && result.status !== 'already_completed') {
          if (result.status === 'correct') showRoundResult('correct', 'Correct');
          let confirmed = false;
          try { confirmed = await api.verifyCompleted(target.id); } catch { /* Do not retry a write. */ }
          if (run !== generation) return;
          if (!api.isCurrentAccount()) {
            clearStaleProgress();
            return;
          }
          if (!confirmed) {
            recoverAfterWrite('Could not confirm saved progress. Reload progress before continuing.');
            return;
          }
        }
        completed.add(target.id);
        finishRound('correct', result.status === 'correct' ? `Correct${live ? ' · Progress saved' : ''}${earned}`
          : result.status === 'revealed' ? 'Free flag used' : 'Already completed', false, false, {
          label: result.status === 'correct' ? 'Correct' : result.status === 'revealed' ? 'Free flag' : 'Already found',
          revealedAnswer: result.status === 'revealed' ? result.display_name : undefined
        });
        break;
      case 'wrong':
        { const reveal = typeof guess === 'string' && guess.trim() ? wrongAnswer(result) : '';
        finishRound('wrong', 'Incorrect' + earned, true, true, { label: reveal || 'Incorrect', revealedAnswer: reveal }); }

        break;
      case 'timeout':
        recoverAfterWrite('Round unavailable. Reload progress before continuing.');
        break;
      default:
        finishRound('error', 'Could not submit the answer. Try again on the next round.', true, true);
    }
  } catch {
    if (run !== generation) return;
    if (live) recoverAfterWrite('Connection lost. Reload progress before continuing.');
    else finishRound('error', 'Could not submit the answer. Try again on the next round.', true, true);
  }
}

function recoverAfterWrite(message) {
  stopInput();
  pool = null;
  clearAnswer();
  feedback.textContent = message;
  retryButton.textContent = 'Reload progress';
  retryButton.hidden = false;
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
    if (!groups.length) {
      const empty = document.createElement('small');
      empty.textContent = 'Coming soon';
      fieldset.append(empty);
    } else {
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

async function rebuild(message = '') {
  ++generation;
  stopInput();
  filterButton.disabled = true;
  browseButton.hidden = true;
  retryButton.hidden = true;
  feedback.textContent = message || 'Loading selection…';
  try {
    suggest = createSuggestions(await namesForSelection());
    const eligible = catalog.filter(item => (readOnly || !completed.has(item.id)) && matchesSelection(item));
    pool = productionPlay && live && account ? createServerRoundPool(eligible, {
      choose: (ids, previous) => api.deck(ids, previous),
      isEligible: item => !completed.has(item.id)
    }) : createRoundPool(eligible);
    counters.streak = account && !readOnly ? 0 : counters.streak;
    feedback.textContent = message;
    updateMetrics();
    await startNext();
  } catch {
    feedback.textContent = 'Could not load this selection. Try again.';
    pool = null;
    retryButton.hidden = false;
  } finally {
    if (!live) filterButton.disabled = false;
  }
}

byId('mode-label').hidden = productionPlay;
byId('mode-label').textContent = live ? 'Preview' : readOnly ? 'Read-only data' : registered ? 'Simulated account' : 'Simulated guest';
const footer = byId('mode-links');
footer.replaceChildren();
for (const [href, label] of productionPlay ? [] : usesRealData
  ? [['/play/flags', 'Back to simulated play'], ['/mobile-shell#profile', 'Preview Profile']]
  : [['/play/flags?mode=play', 'Play in Preview'], ['/play/flags?mode=read', 'Real catalog & my progress'],
     [registered ? '/play/flags' : '/play/flags?account=registered', registered ? 'Try guest mode' : 'Try registered mode']]) {
  const link = document.createElement('a');
  link.href = href;
  link.textContent = label;
  footer.append(link);
}
filterButton.disabled = true;
filterButton.addEventListener('click', showFilters);
filterDialog.addEventListener('close', queueNextRound);
byId('reset-filters').addEventListener('click', () => {
  for (const checkbox of filterGroups.querySelectorAll('input')) checkbox.checked = true;
});
byId('apply-filters').addEventListener('click', () => {
  selected = new Set([...filterGroups.querySelectorAll('input:checked')].map(input => input.value));
  filterDialog.close();
  filterButton.blur();
  void rebuild();
});
rewardButton.addEventListener('click', () => submit('use_free_flag'));
browseButton.addEventListener('click', () => {
  if (readOnly && !browseButton.hidden) void startNext();
});
retryButton.addEventListener('click', () => {
  retryButton.textContent = 'Try again';
  if (pool && (!live || api.isCurrentAccount())) void startNext();
  else if (!live && catalog.length) void rebuild();
  else void initialise();
});
byId('cancel-guest').addEventListener('click', () => guestDialog.close());
guestButton.addEventListener('click', async () => {
  guestButton.disabled = true;
  profileLink.hidden = true;
  feedback.textContent = 'Opening guest verification…';
  try {
    await api.createGuest(await guestChallenge(guestDialog, byId('turnstile-widget')));
    await initialise();
  } catch {
    if (api.hasStoredAccount()) await initialise();
    else {
      feedback.textContent = 'Guest verification could not finish. Try again or sign in.';
      profileLink.hidden = false;
    }
  } finally {
    guestButton.disabled = false;
  }
});

function clearStaleProgress() {
  if (!usesRealData || !account || api.isCurrentAccount()) return;
  account = null;
  completed.clear();
  counters = {};
  if (filterDialog.open) filterDialog.close();
  if (live) {
    ++generation;
    stopInput();
    flag.hidden = true;
    browseButton.hidden = true;
    clearAnswer();
    filterButton.disabled = true;
    profileLink.hidden = false;
    retryButton.hidden = false;
    pool = null;
    feedback.textContent = 'Session changed. Open Profile to sign in again.';
  }
  updateMetrics();
}

if (usesRealData) {
  window.addEventListener('pageshow', event => {
    if (live && event.persisted) location.reload();
    else clearStaleProgress();
  });
  if (live) window.addEventListener('pagehide', () => {
    ++generation;
    stopInput();
  });
  window.addEventListener('focus', clearStaleProgress);
}

async function initialise() {
  if (readOnly) {
    byId('answer-keyboard').hidden = true;
  }
  stopInput();
  flag.hidden = true;
  filterButton.disabled = true;
  guestButton.hidden = true;
  retryButton.hidden = true;
  profileLink.hidden = true;
  clearAnswer();
  feedback.textContent = 'Loading flags…';
  try {
    const firstLoad = !catalog.length;
    catalog = await api.rpc('get_flag_list');
    if (!Array.isArray(catalog) || !catalog.length) throw new Error('Missing catalog');
    if (firstLoad) selected = new Set(catalog.filter(item => item.category === 'countries').map(groupKey));
    accountReadFailed = false;
    completed.clear();
    counters = {};
    try {
      account = await api.account({ refresh: live });
      if (account) {
        const [progress, reward] = await Promise.all([api.completed(), api.rpc('get_my_flag_rewards')]);
        if (!api.isCurrentAccount || api.isCurrentAccount()) {
          completed = new Set(progress);
          counters = reward || {};
        } else account = null;
      }
    } catch {
      account = null;
      accountReadFailed = true;
    }
    await rebuild(usesRealData ? '' : 'Test rounds only · real progression is untouched.');
  } catch {
    feedback.textContent = 'Could not load flags. Try again.';
    retryButton.hidden = false;
  }
}

void initialise();
