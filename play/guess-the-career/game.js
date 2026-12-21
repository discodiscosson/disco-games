import { shouldShowAnswers } from '../shared/quiz-settings.js?v=3';
import { createDiscoKeyboard } from '../shared/keyboard.js?v=scrollall1';
import { createRoundPool, createServerRoundPool } from '../shared/rounds.js?v=deck1';
import { createSuggestions, normaliseAnswer } from '../shared/suggestions.js';
import { leagues as fixtureLeagues, players as fixturePlayers } from './fixtures.js';
import { createGuest, hasSession, productionPlay, readCatalog, readProgress } from './read-api.js?v=career108b';

import { guestChallenge } from '../flag-quiz/turnstile.js';

const mode = new URLSearchParams(location.search).get('mode');
const readOnly = mode === 'read';
const live = !readOnly && (productionPlay || mode === 'play');
const real = readOnly || live;
const leagueNames = new Map([
  ['epl', 'Premier League'], ['laliga', 'La Liga'], ['seriea', 'Serie A'],
  ['bundesliga', 'Bundesliga'], ['ligue1', 'Ligue 1'], ['allsvenskan', 'Allsvenskan']
]);
let leagues = fixtureLeagues;
let players = fixturePlayers.map(player => ({ ...player, id: player.name, clubName: player.club }));
let progress;
let progressError = false;

const byId = id => document.getElementById(id);
const filters = byId('filters');
const groups = byId('filter-groups');
const stage = byId('career-stage');
const more = byId('career-more');
const rows = byId('career-rows');
const guestDialog = byId('career-guest-check');
const entry = byId('career-entry');
const guestButton = byId('start-career-guest');
const completed = new Set();
let suggestions = createSuggestions(players.map(player => player.name));

let pool;
let current;
let active = false;
let stagedResult = false;
const resultDelay = 500;
let advanceTimer;
let revision = 0;
let streak = 0;
let bestStreak = 0;
const sheet = byId('career-result');

const keyboardRoot = byId('answer-keyboard');
const keyboard = createDiscoKeyboard(keyboardRoot, {
  suggest: value => suggestions(value),
  placeholder: 'Type a player’s name',
  suggestionLimit: 3,
  scrollAllSuggestions: true,
  hideEmptySuggestions: true,
  suggestionMount: byId('career-suggestions'),
  submitOnSuggestion: !readOnly,
  onSubmit: submit,
  onSkip: skipRound
});

function skipRound() {
  if (!active) return;
  if (readOnly) { void startNext(); return; }
  if (live) { void submitLive(''); return; }
  streak = 0;
  pool.retry(current);
  void startNext();
}

const answerField = keyboardRoot.querySelector('.disco-answer');
const resultText = document.createElement('span');
resultText.className = 'disco-answer-result';
resultText.setAttribute('role', 'status');
answerField.append(resultText);
const skip = document.createElement('button');
skip.type = 'button';
skip.id = 'career-skip';
skip.textContent = 'Skip';
skip.disabled = true;
skip.addEventListener('click', skipRound);
answerField.tabIndex = -1;
answerField.append(skip);
byId('career-next').addEventListener('click', () => sheet.close());
sheet.addEventListener('cancel', event => { event.preventDefault(); });
sheet.addEventListener('close', () => { if (stagedResult) void startNext(); });

function renderProgress() {
  byId('career-progress').max = Math.max(1, players.length);
  byId('career-progress').value = completed.size;
  byId('career-streak').textContent = streak ? `🔥 ${streak}` : '';
  const count = `${completed.size} / ${players.length}`;
  byId('metrics').textContent = real && (readOnly || !progress)
    ? progress ? count : progressError ? 'Could not verify your session' : 'Open Profile to see progress'
    : count;
}

function stopInput() {
  active = false;
  skip.disabled = true;
  keyboard.setEnabled(false);
  clearTimeout(advanceTimer);
  stagedResult = false;
}

function renderCareer(player) {
  byId('career-table').hidden = !player;
  byId('empty-careers').hidden = Boolean(player);
  let apps = 0;
  let goals = 0;
  const careerRows = player?.rows ?? [];
  rows.replaceChildren(...careerRows.map((row, index) => {
    apps += Number.parseInt(row.apps, 10) || 0;
    goals += Number.parseInt(row.goals, 10) || 0;
    const tr = document.createElement('tr');
    const loan = /^\s*[→↳]/u.test(row.team) || /\(loan\)/i.test(row.team);
    const team = loan ? '↳ ' + row.team.replace(/^\s*[→↳]\s*/u, '').replace(/\s*\(loan\)/ig, '').trim() + ' (loan)' : row.team;
    if (loan) tr.classList.add('career-loan');
    if (index === careerRows.length - 1) tr.classList.add('career-latest');
    for (const value of [row.years, team, `${row.apps} (${row.goals})`]) {
      const td = document.createElement('td');
      td.textContent = value;
      tr.append(td);
    }
    return tr;
  }));
  byId('career-total').textContent = `${apps} (${goals})`;
  byId('career-summary').textContent = player ? `${apps} apps · ${goals} goals` : '';
  stage.scrollTop = 0;
  updateMoreIndicator();
}

function updateMoreIndicator() {
  more.hidden = stage.scrollHeight - stage.scrollTop - stage.clientHeight <= 2;
}

async function startNext() {
  const run = ++revision;
  stopInput();
  if (live && !progress?.isCurrent()) {
    checkSession();
    renderProgress();
    return;
  }
  let next;
  byId('open-filters').disabled = true;
  try {
    next = await pool.next();
  } catch {
    if (run === revision) recoverRound();
    return;
  }
  if (run !== revision || (live && !progress?.isCurrent())) { checkSession(); return; }
  if (live && next) {
    try {
      const stats = await progress.start(next.id);
      if (run === revision && progress?.isCurrent()) { streak = stats.current_streak; bestStreak = stats.longest_streak; }
    } catch {
      if (run === revision) recoverRound();
      return;
    }
    if (run !== revision || !progress?.isCurrent()) { checkSession(); return; }
  }
  byId('open-filters').disabled = false;
  current = next;
  renderCareer(current);
  keyboard.reset();
  answerField.removeAttribute('data-result');
  resultText.textContent = '';
  resultText.removeAttribute('aria-label');
  renderProgress();
  if (!current) return;
  active = true;
  skip.disabled = readOnly;
  keyboard.setEnabled(true);
  answerField.focus({ preventScroll: true });
}

function queueNext() {
  if (!stagedResult || filters.open || sheet.open) return;
  clearTimeout(advanceTimer);
  advanceTimer = setTimeout(startNext, resultDelay);
}

function finishRound(status, message, retry = false, correctName = '', guess = '') {
  stopInput();
  if (retry) { streak = 0; pool.retry(current); }
  answerField.dataset.result = status;
  resultText.textContent = message;
  renderProgress();
  stagedResult = true;
  if (correctName && (status === 'correct' || shouldShowAnswers())) {
    byId('career-result-title').textContent = status === 'correct' ? 'Correct!' : 'Not quite';
    byId('career-result-streak').textContent = status === 'correct' ? streak + ' in a row · Best ' + bestStreak : 'Streak reset · Best ' + bestStreak;
    byId('career-result-name').textContent = correctName;
    byId('career-result-facts').textContent = (current?.rows?.at(-1)?.team ?? '') + ' · ' + byId('career-summary').textContent;
    byId('career-result-guess').hidden = status === 'correct';
    byId('career-result-guess').textContent = 'Your guess: ' + guess;
    sheet.dataset.result = status;
    sheet.showModal();
    sheet.scrollTop = 0;
  } else queueNext();
}

function submit(guess) {
  if (readOnly || !active || typeof guess !== 'string' || !guess.trim()) return;
  if (live) { void submitLive(guess); return; }
  if (normaliseAnswer(guess) === normaliseAnswer(current.name)) {
    completed.add(current.id);
    streak++;
    bestStreak = Math.max(bestStreak, streak);
    finishRound('correct', 'Correct', false, current.name, guess);
  } else finishRound('wrong', 'Incorrect', true, current.name, guess);
}

function recoverRound() {
  stopInput();
  byId('metrics').textContent = 'Could not confirm the round. Reload to continue.';
}

async function submitLive(guess) {
  const run = revision;
  const target = current;
  stopInput();
  byId('open-filters').disabled = true;
  try {
    const result = await progress.submit(target.id, guess);
    if (run !== revision || !progress?.isCurrent()) { checkSession(); return; }
    if (Number.isInteger(result.streak)) streak = result.streak;
    if (Number.isInteger(result.longest_streak)) bestStreak = result.longest_streak;
    switch (result.status) {
      case 'skipped':
        streak = 0;
        pool.retry(target);
        void startNext();
        break;
      case 'correct':
      case 'already_completed':
        if (result.status === 'correct') {
          answerField.dataset.result = 'correct';
          resultText.textContent = 'Correct';
        }
        if (!(await progress.verify(target.id))) throw new Error('Progress not confirmed');
        if (run !== revision || !progress?.isCurrent()) { checkSession(); return; }
        completed.add(target.id);
        finishRound('correct', result.status === 'already_completed' ? 'Already found' : 'Correct', false, result.display_name, guess);
        break;
      case 'wrong':
        finishRound('wrong', 'Incorrect', true, result.correct_name ?? result.display_name, guess);
        break;
      case 'timeout':
      case 'no_active_round':
        recoverRound();
        break;
      case 'rate_limited':
        byId('metrics').textContent = 'Too many guesses. Wait before reloading.';
        break;
      default:
        recoverRound();
    }
  } catch {
    if (run === revision) {
      if (progress?.isCurrent()) recoverRound();
      else checkSession();
    }
  }
}

function checkSession() {
  if (!progress || progress.isCurrent()) return;
  streak = bestStreak = 0;
  ++revision;
  if (live) {
    stopInput();
    if (sheet.open) sheet.close();
    keyboard.reset();
    answerField.removeAttribute('data-result');
    resultText.textContent = '';
    resultText.removeAttribute('aria-label');
    byId('open-filters').disabled = false;
  }
  progress = null;
  completed.clear();
  progressError = true;
  if (live) showEntry();
  if (filters.open) filters.close();
  renderProgress();
}

function rebuildPool() {
  const clubs = [...groups.querySelectorAll('[data-club]:checked')].map(input => input.value);
  const eligible = players.filter(player => (readOnly || !completed.has(player.id)) &&
    (clubs.length === 0 || clubs.includes(player.club)));
  pool = productionPlay && live && progress ? createServerRoundPool(eligible, {
    choose: (ids, previous) => progress.deck(ids, previous),
    isEligible: item => !completed.has(item.id)
  }) : createRoundPool(eligible, { shuffle: real });
  if (!live) streak = 0;
  void startNext();
}

function buildFilters() {
  groups.replaceChildren();
  for (const [index, [league, clubs]] of leagues.entries()) {
    if (!clubs.length) continue;
    const group = document.createElement('div');
    group.className = 'filter-group career-league';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', league);

    const header = document.createElement('div');
    header.className = 'career-league-header';
    const leagueLabel = document.createElement('label');
    leagueLabel.className = 'career-league-select';
    const leagueBox = document.createElement('input');
    leagueBox.type = 'checkbox';
    leagueBox.dataset.league = '';
    leagueBox.setAttribute('aria-label', 'Select all clubs in ' + league);
    leagueLabel.append(leagueBox);

    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'career-league-toggle';
    toggle.textContent = league;
    toggle.setAttribute('aria-expanded', 'false');

    const clubList = document.createElement('div');
    clubList.className = 'career-league-clubs';
    clubList.id = 'career-league-clubs-' + index;
    clubList.hidden = true;
    toggle.setAttribute('aria-controls', clubList.id);
    toggle.addEventListener('click', () => {
      clubList.hidden = !clubList.hidden;
      toggle.setAttribute('aria-expanded', String(!clubList.hidden));
    });
    header.append(leagueLabel, toggle);
    group.append(header, clubList);

    for (const club of clubs) {
      const label = document.createElement('label');
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.value = typeof club === 'string' ? club : club.id;
      input.dataset.club = '';
      label.append(input, document.createTextNode(typeof club === 'string' ? club : club.name));
      clubList.append(label);
    }
    groups.append(group);
  }
}

function collapseLeagues() {
  for (const toggle of groups.querySelectorAll('.career-league-toggle')) {
    toggle.setAttribute('aria-expanded', 'false');
    byId(toggle.getAttribute('aria-controls')).hidden = true;
  }
}

function updateFilters() {
  const count = groups.querySelectorAll('[data-club]:checked').length;
  byId('filter-note').textContent = count === 0 ? 'All clubs' : `${count} ${count === 1 ? 'club' : 'clubs'} selected`;
  for (const fieldset of groups.children) {
    const clubs = [...fieldset.querySelectorAll('[data-club]')];
    const selected = clubs.filter(club => club.checked).length;
    const league = fieldset.querySelector('[data-league]');
    league.checked = selected === clubs.length;
    league.indeterminate = selected > 0 && selected < clubs.length;
  }
}

groups.addEventListener('change', event => {
  if (event.target.hasAttribute('data-league')) {
    for (const club of event.target.closest('.career-league').querySelectorAll('[data-club]')) {
      club.checked = event.target.checked;
    }
  }
  updateFilters();
});
byId('open-filters').addEventListener('click', () => {
  collapseLeagues();
  updateFilters();
  filters.showModal();
  filters.querySelector('.filter-content').scrollTop = 0;
});
byId('reset-filters').addEventListener('click', () => {
  for (const club of groups.querySelectorAll('[data-club]')) club.checked = false;
  updateFilters();
});
byId('apply-filters').addEventListener('click', () => {
  filters.close();
  rebuildPool();
});
// The native close event is queued. Restore focus before the next Enter can reopen Settings.
new MutationObserver(() => {
  if (!filters.open && active) answerField.focus({ preventScroll: true });
}).observe(filters, { attributes: true, attributeFilter: ['open'] });
filters.addEventListener('close', queueNext);

stage.addEventListener('scroll', updateMoreIndicator, { passive: true });
const tableResize = new ResizeObserver(updateMoreIndicator);
tableResize.observe(stage);
tableResize.observe(byId('career-table'));

function showEntry() {
  byId('career-table').hidden = true;
  byId('career-summary').textContent = '';
  byId('empty-careers').hidden = true;
  entry.hidden = false;
  guestButton.hidden = hasSession();
}

if (live) {
  byId('cancel-career-guest').addEventListener('click', () => guestDialog.close());
  guestButton.addEventListener('click', async () => {
    if (guestButton.disabled || hasSession()) return;
    guestButton.disabled = true;
    try {
      await createGuest(await guestChallenge(guestDialog, byId('career-turnstile')));
      location.reload();
    } catch {
      byId('metrics').textContent = 'Guest verification could not finish. Try again or open Profile.';
      guestButton.disabled = false;
    }
  });
}

async function openBackend() {
  if (productionPlay) {
    for (const link of document.querySelectorAll('a[href="/mobile-shell#profile"]')) link.href = '/#profile';
  }
  byId('open-filters').disabled = true;
  byId('metrics').textContent = 'Reading Career data…';
  let names;
  try {
    const [catalog, allNames] = await readCatalog();
    names = allNames;
    players = catalog.map(player => ({
      id: player.id, club: String(player.club_id), clubName: player.club_name,
      league: player.league_id,
      rows: player.rows.map(([years, team, apps, goals]) => ({ years, team, apps, goals }))
    }));
    if (!players.length || !Array.isArray(names) || !names.every(name => typeof name === 'string')) throw new Error('Invalid catalog');
  } catch {
    byId('metrics').textContent = 'Could not read the Career catalog. Reload to try again.';
    return;
  }
  leagues = [...leagueNames].map(([id, name]) => [name, [...new Map(players.filter(p => p.league === id)
    .map(p => [p.club, { id: p.club, name: p.clubName }])).values()].sort((a, b) => a.name.localeCompare(b.name))]);
  suggestions = createSuggestions(names);
  try {
    progress = await readProgress({ play: live });
    if (progress?.isCurrent()) {
      for (const id of progress.ids) completed.add(id);
    } else progress = null;
  } catch {
    progressError = true;
  }
  window.addEventListener('focus', checkSession);
  window.addEventListener('pageshow', event => {
    if (live && event.persisted) location.reload();
    else checkSession();
  });
  if (live) window.addEventListener('pagehide', () => { ++revision; stopInput(); });
  byId('open-filters').disabled = false;
  buildFilters();
  if (live && !progress) {
    showEntry();
    renderProgress();
    return;
  }
  rebuildPool();
}

if (real) void openBackend();
else {
  buildFilters();
  rebuildPool();
}
