import { createDiscoKeyboard } from '../shared/keyboard.js';
import { createRoundTimer } from '../shared/timer.js';
import { createSuggestions } from '../shared/suggestions.js';
import { createRoundPool } from '../shared/rounds.js';
import { createMockFlagApi, createPreviewFlagApi } from './api.js';

const query = new URLSearchParams(location.search);
const readOnly = query.get('mode') === 'read';
const live = query.get('mode') === 'live';
const usesRealData = readOnly || live;
const registered = query.get('account') === 'registered';
const api = usesRealData ? createPreviewFlagApi({ live }) : createMockFlagApi(registered);
const categories = [
  ['countries', 'Countries'], ['regions', 'Regions/Provinces'], ['coat_of_arms', 'Coat of Arms'],
  ['organizations', 'Organizations'], ['historical', 'Historical Flags']
];
const continentOrder = ['Europe', 'Asia', 'Africa', 'North America', 'South America', 'Oceania'];
const byId = id => document.getElementById(id);
const flag = byId('flag');
const roundInfo = byId('feedback').parentElement;
const feedback = byId('feedback');
const metrics = byId('metrics');
const progressDetails = byId('progress-details');
const filterDialog = byId('filters');
const filterGroups = byId('filter-groups');
const rewardButton = byId('reward');
const previewButton = byId('next-preview');
const retryButton = byId('retry');
const filterButton = byId('open-filters');

let catalog = [];
let completed = new Set();
let selected = new Set();
let account;
let accountReadFailed = false;
let current;
let generation = 0;
let active = false;
let pool;
let counters = {};
let suggest = () => [];
const art = new Map();
const nameLists = new Map();
const timer = createRoundTimer(byId('timer'), byId('seconds'), () => {
  if (active) finishRound('timeout', 'Time’s up.', true, true);
});
const keyboard = createDiscoKeyboard(byId('answer-keyboard'), {
  suggest: text => suggest(text),
  placeholder: 'Type a country or region',
  onSubmit: guess => submit('submit_flag_guess', guess),
  onSkip() {
    if (!active) return;
    if (timer.expired()) {
      finishRound('timeout', 'Time’s up.', true, true);
      return;
    }
    pool.retry(current);
    counters.streak = 0;
    void startNext();
  }
});

const groupName = item => item.category === 'countries' ? item.continent : item.subcategory;
const groupKey = item => JSON.stringify([item.category, groupName(item) ?? null]);
const matchesSelection = item => !selected.size || selected.has(groupKey(item));

function updateMetrics() {
  const values = [];
  if (current) values.push(categories.find(([id]) => id === current.category)?.[1] ?? 'Flags');
  if (account || !usesRealData) {
    if (!readOnly) values.push(`Streak ${counters.streak ?? 0}`);
    values.push(`${completed.size} flags found`);
  } else {
    values.push(accountReadFailed ? 'Could not verify session' : 'Sign in to see progress');
  }
  metrics.textContent = values.join(' · ');

  const details = [];
  if (Number.isInteger(counters.longest_streak)) details.push(`Best streak ${counters.longest_streak}`);
  if (Number.isInteger(counters.play_days)) details.push(`${counters.play_days % 5 || (counters.play_days ? 5 : 0)}/5 reward days`);
  if (Number.isInteger(counters.free_players)) details.push(`${counters.free_players} free flags`);
  progressDetails.textContent = details.join(' · ');
  progressDetails.hidden = !details.length;
  rewardButton.hidden = usesRealData || !active || !counters.free_players;
}

function stopInput() {
  active = false;
  timer.stop();
  keyboard.setEnabled(false);
  rewardButton.hidden = true;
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
  roundInfo.removeAttribute('data-result');
  feedback.textContent = 'Loading flag…';
  timer.reset();
  retryButton.hidden = true;
  previewButton.hidden = true;
  if (live && (!account || !api.isCurrentAccount() || !api.remainingRounds())) {
    flag.hidden = true;
    filterButton.disabled = true;
    byId('pilot-profile').hidden = Boolean(account && api.isCurrentAccount());
    const message = account && api.isCurrentAccount() ? 'Live test complete.' : 'Open this test with the approved Preview account.';
    feedback.textContent = message;
    return;
  }
  current = pool.next();
  flag.hidden = true;

  if (!current) {
    const finished = 'No flags left in this selection. Try another filter.';
    feedback.textContent = finished;
    updateMetrics();
    return;
  }
  const target = current;
  try {
    const svg = await getCached(art, target.id, () => api.rpc('get_flag_svg', { p_flag_id: target.id }));
    if (run !== generation) return;
    if (typeof svg !== 'string' || !svg.includes('<svg')) throw new Error('Missing flag artwork');
    flag.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    await flag.decode();
    if (run !== generation) return;
    flag.hidden = false;
    updateMetrics();
    byId('question').textContent = target.category === 'countries' ? 'Which country is this?'
      : target.category === 'regions' ? 'Which region is this?'
      : target.category === 'coat_of_arms' ? 'Whose coat of arms is this?' : 'Which flag is this?';
    if (readOnly) {
      previewButton.hidden = false;
      feedback.textContent = 'Catalog preview · no progress is saved here.';
      return;
    }
    if (account) await api.rpc('flag_start_round', { p_flag_id: target.id });
    if (run !== generation) return;
    if (live && !api.isCurrentAccount()) {
      clearStaleProgress();
      return;
    }
    keyboard.reset();
    keyboard.setEnabled(true);
    active = true;
    filterButton.disabled = false;
    updateMetrics();
    feedback.textContent = '';
    timer.start(20);

    const next = pool.peek();
    if (next) getCached(art, next.id, () => api.rpc('get_flag_svg', { p_flag_id: next.id })).catch(() => {});
  } catch {
    if (run !== generation) return;
    pool.retry(target);
    feedback.textContent = 'Could not load this round. Try again.';
    retryButton.hidden = false;
  }
}

function finishRound(status, message, retry, resetStreak, answer) {
  stopInput();
  if (retry && current) pool.retry(current);
  if (resetStreak) counters.streak = 0;
  if (status === 'timeout') timer.reset();
  const name = answer || (status !== 'error' ? api.revealAnswer?.(current?.id) : undefined);
  roundInfo.dataset.result = status;
  const answerText = name && (status === 'correct' ? name : `Answer: ${name}`);
  feedback.textContent = [message, answerText].filter(Boolean).join(' · ');
  previewButton.hidden = false;
  previewButton.focus({ preventScroll: true });
  updateMetrics();
}

async function submit(rpc, guess) {
  if (readOnly || !active || (live && rpc !== 'submit_flag_guess')) return;
  if (timer.expired()) {
    finishRound('timeout', 'Time’s up.', true, true);
    return;
  }
  const run = generation;
  const target = current;
  stopInput();
  filterButton.disabled = true;
  feedback.textContent = 'Checking answer…';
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
        if (live && result.status === 'correct') {
          let confirmed = false;
          try { confirmed = await api.verifyCompleted(target.id); } catch { /* Do not retry a write. */ }
          if (run !== generation) return;
          if (!api.isCurrentAccount()) {
            clearStaleProgress();
            return;
          }
          if (!confirmed) {
            feedback.textContent = 'Correct answer. Could not confirm saved progress. Return to Profile to check.';
            flag.hidden = true;
            return;
          }
        }
        completed.add(target.id);
        finishRound('correct', result.status === 'correct' ? `Correct${live ? ' · Progress saved' : ''}${earned}`
          : result.status === 'revealed' ? 'Free flag used' : 'Already completed', false, false, result.display_name);
        break;
      case 'wrong':
        finishRound('wrong', 'Incorrect' + earned, true, true, result.display_name);
        break;
      case 'timeout':
        finishRound('timeout', 'Time’s up.', true, true, result.display_name);
        break;
      default:
        finishRound('error', 'Could not submit the answer. Try again on the next round.', true, true);
    }
  } catch {
    if (run === generation) finishRound('error', 'Could not submit the answer. Try again on the next round.', true, true);
  } finally {
    filterButton.disabled = live && (!roundInfo.hasAttribute('data-result') || !api.isCurrentAccount());
  }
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
  previewButton.hidden = true;
  retryButton.hidden = true;
  feedback.textContent = message || 'Loading selection…';
  try {
    suggest = createSuggestions(await namesForSelection());
    pool = createRoundPool(catalog.filter(item => (readOnly || !completed.has(item.id)) && matchesSelection(item)));
    counters.streak = account && !readOnly ? 0 : counters.streak;
    feedback.textContent = message;
    updateMetrics();
    await startNext();
  } catch {
    feedback.textContent = 'Could not load this selection. Try again.';
    pool = null;
    retryButton.hidden = false;
  } finally {
    filterButton.disabled = live && !active;
  }
}

byId('mode-label').textContent = live ? 'Limited live test' : readOnly ? 'Read-only data' : registered ? 'Simulated account' : 'Simulated guest';
const footer = byId('mode-links');
footer.replaceChildren();
for (const [href, label] of usesRealData
  ? [['/play/flag-quiz', 'Back to simulated play'], ['/mobile-shell#profile', 'Preview Profile']]
  : [['/play/flag-quiz?mode=read', 'Real catalog & my progress'],
     [registered ? '/play/flag-quiz' : '/play/flag-quiz?account=registered', registered ? 'Try guest mode' : 'Try registered mode']]) {
  const link = document.createElement('a');
  link.href = href;
  link.textContent = label;
  footer.append(link);
}
filterButton.disabled = true;
filterButton.addEventListener('click', showFilters);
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
previewButton.addEventListener('click', startNext);
retryButton.addEventListener('click', () => {
  if (pool) void startNext();
  else if (catalog.length) void rebuild();
  else void initialise();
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
    previewButton.hidden = true;
    roundInfo.removeAttribute('data-result');
    timer.reset();
    filterButton.disabled = true;
    byId('pilot-profile').hidden = false;
    feedback.textContent = 'Preview session changed. Open Profile to sign in again.';
  }
  updateMetrics();
}

if (usesRealData) {
  window.addEventListener('pageshow', clearStaleProgress);
  window.addEventListener('focus', clearStaleProgress);
}

async function initialise() {
  if (readOnly) {
    byId('timer').hidden = true;
    byId('clock').hidden = true;
    byId('answer-keyboard').hidden = true;
  }
  try {
    catalog = await api.rpc('get_flag_list');
    if (!Array.isArray(catalog) || !catalog.length) throw new Error('Missing catalog');
    selected = new Set(catalog.filter(item => item.category === 'countries').map(groupKey));
    try {
      account = await api.account();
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
    await rebuild(live ? (account ? 'Correct answers save to your existing account.' : '')
      : readOnly ? '' : 'Test rounds only · real progression is untouched.');
  } catch {
    feedback.textContent = 'Could not load flags. Try again.';
    retryButton.hidden = false;
  }
}

void initialise();
