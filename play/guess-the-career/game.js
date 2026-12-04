import { createDiscoKeyboard } from '../shared/keyboard.js';
import { createRoundTimer } from '../shared/timer.js';
import { createRoundPool } from '../shared/rounds.js';
import { createSuggestions, normaliseAnswer } from '../shared/suggestions.js';
import { leagues as fixtureLeagues, players as fixturePlayers } from './fixtures.js';
import { readCatalog, readProgress } from './read-api.js';

const readOnly = new URLSearchParams(location.search).get('mode') === 'read';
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
const easyMode = byId('easy-mode');
const stage = byId('career-stage');
const more = byId('career-more');
const rows = byId('career-rows');
const completed = new Set();
let suggestions = createSuggestions(players.map(player => player.name));

let pool;
let current;
let active = false;
let stagedResult = false;
let advanceTimer;
let streak = 0;
let bestStreak = 0;
let freePlayers = 1;
let rewardDays = 4;
let playedToday = false;

const timer = createRoundTimer(byId('timer'), byId('seconds'), () => {
  if (active) finishRound('timeout', 'Time’s up', true);
});
const keyboardRoot = byId('answer-keyboard');
const keyboard = createDiscoKeyboard(keyboardRoot, {
  suggest: value => suggestions(value),
  placeholder: 'Type a player’s name',
  suggestionLimit: 30,
  hideEmptySuggestions: true,
  submitOnSuggestion: !readOnly,
  onSubmit: submit,
  onSkip() {
    if (readOnly) { if (pool) startNext(); return; }
    if (!active) return;
    if (timer.expired()) {
      finishRound('timeout', 'Time’s up', true);
      return;
    }
    streak = 0;
    pool.retry(current);
    startNext();
  }
});
const answerField = keyboardRoot.querySelector('.disco-answer');
const resultText = document.createElement('span');
resultText.className = 'disco-answer-result';
resultText.setAttribute('role', 'status');
answerField.append(resultText);

function renderProgress() {
  const days = rewardDays % 5 || (rewardDays ? 5 : 0);
  const count = `${completed.size} players found`;
  byId('metrics').textContent = readOnly
    ? progress ? count : progressError ? 'Could not verify your Preview session' : 'Open Preview Profile to see progress'
    : `Streak ${streak} · ${count}`;
  byId('progress-details').textContent = readOnly && !progress
    ? `${players.length} players in the catalog`
    : `${completed.size} / ${players.length} players · Best streak ${bestStreak}`;
  byId('reward-details').textContent = readOnly && !progress ? ''
    : `${days}/5 reward days · ${freePlayers} free ${freePlayers === 1 ? 'player' : 'players'}`;
}

function stopInput() {
  active = false;
  timer.stop();
  keyboard.setEnabled(false);
  clearTimeout(advanceTimer);
  stagedResult = false;
}

function renderCareer(player) {
  byId('career-table').hidden = !player;
  byId('empty-careers').hidden = Boolean(player);
  let apps = 0;
  let goals = 0;
  rows.replaceChildren(...(player?.rows ?? []).map(row => {
    apps += Number.parseInt(row.apps, 10) || 0;
    goals += Number.parseInt(row.goals, 10) || 0;
    const tr = document.createElement('tr');
    for (const value of [row.years, row.team, `${row.apps} (${row.goals})`]) {
      const td = document.createElement('td');
      td.textContent = value;
      tr.append(td);
    }
    return tr;
  }));
  byId('career-total').textContent = `${apps} (${goals})`;
  stage.scrollTop = 0;
  updateMoreIndicator();
}

function updateMoreIndicator() {
  const lastClub = rows.lastElementChild;
  more.hidden = !lastClub || lastClub.getBoundingClientRect().bottom <= stage.getBoundingClientRect().bottom + 1;
}

function startNext() {
  stopInput();
  current = pool.next();
  renderCareer(current);
  keyboard.reset();
  answerField.removeAttribute('data-result');
  resultText.textContent = '';
  renderProgress();
  if (!current) {
    timer.reset();
    return;
  }
  active = true;
  keyboard.setEnabled(true);
  if (!readOnly) timer.start(20);
}

function queueNext() {
  if (!stagedResult || filters.open) return;
  clearTimeout(advanceTimer);
  advanceTimer = setTimeout(startNext, 500);
}

function finishRound(status, message, retry = false) {
  stopInput();
  if (retry) {
    streak = 0;
    pool.retry(current);
  }
  if (status === 'timeout') timer.reset();
  answerField.dataset.result = status;
  resultText.textContent = message;
  renderProgress();
  stagedResult = true;
  queueNext();
}

function submit(guess) {
  if (readOnly || !active) return;
  if (timer.expired()) {
    finishRound('timeout', 'Time’s up', true);
    return;
  }
  if (!playedToday) {
    rewardDays = 5;
    freePlayers = Math.min(3, freePlayers + 1);
    playedToday = true;
  }
  if (normaliseAnswer(guess) === normaliseAnswer(current.name)) {
    completed.add(current.id);
    streak++;
    bestStreak = Math.max(bestStreak, streak);
    finishRound('correct', 'Correct');
  } else finishRound('wrong', 'Incorrect', true);
}

function rebuildPool() {
  const clubs = [...groups.querySelectorAll('[data-club]:checked')].map(input => input.value);
  const eligible = players.filter(player => (readOnly || !completed.has(player.id)) &&
    (easyMode.checked ? player.easy : clubs.length < 5 || clubs.includes(player.club)));
  pool = createRoundPool(eligible, { shuffle: readOnly });
  streak = 0;
  startNext();
}

function buildFilters() {
  groups.replaceChildren();
  for (const [league, clubs] of leagues) {
    const fieldset = document.createElement('fieldset');
    fieldset.className = 'filter-group';
    const legend = document.createElement('legend');
    legend.textContent = league;
    fieldset.append(legend);

    const leagueLabel = document.createElement('label');
    const leagueBox = document.createElement('input');
    leagueBox.type = 'checkbox';
    leagueBox.dataset.league = '';
    leagueLabel.append(leagueBox, document.createTextNode('All clubs'));
    fieldset.append(leagueLabel);

    for (const club of clubs) {
      const label = document.createElement('label');
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.value = typeof club === 'string' ? club : club.id;
      input.dataset.club = '';
      label.append(input, document.createTextNode((typeof club === 'string' ? club : club.name) + ' '));
      const progress = document.createElement('small');
      label.append(progress);
      fieldset.append(label);
    }
    groups.append(fieldset);
  }
}

function updateFilters() {
  const count = groups.querySelectorAll('[data-club]:checked').length;
  byId('filter-note').textContent = easyMode.checked ? 'Club filters are paused in Easy Mode.'
    : count < 5 ? 'Select at least five clubs to filter the player pool.' : `${count} clubs selected`;
  for (const fieldset of groups.children) {
    fieldset.disabled = easyMode.checked;
    const clubs = [...fieldset.querySelectorAll('[data-club]')];
    const selected = clubs.filter(club => club.checked).length;
    const league = fieldset.querySelector('[data-league]');
    league.checked = selected === clubs.length;
    league.indeterminate = selected > 0 && selected < clubs.length;
    for (const club of clubs) {
      const team = players.filter(player => player.club === club.value);
      const found = team.filter(player => completed.has(player.id)).length;
      club.nextElementSibling.textContent = readOnly && !progress ? String(team.length) : `${found}/${team.length}`;
    }
  }
}

groups.addEventListener('change', event => {
  if (event.target.hasAttribute('data-league')) {
    for (const club of event.target.closest('fieldset').querySelectorAll('[data-club]')) {
      club.checked = event.target.checked;
    }
  }
  updateFilters();
});
easyMode.addEventListener('change', updateFilters);
byId('open-filters').addEventListener('click', () => {
  renderProgress();
  updateFilters();
  byId('free-player').disabled = !active || freePlayers === 0;
  filters.showModal();
});
byId('reset-filters').addEventListener('click', () => {
  easyMode.checked = false;
  for (const club of groups.querySelectorAll('[data-club]')) club.checked = false;
  updateFilters();
});
byId('apply-filters').addEventListener('click', () => {
  filters.close();
  rebuildPool();
});
filters.addEventListener('close', queueNext);
byId('free-player').addEventListener('click', () => {
  if (readOnly || !active || freePlayers === 0 || timer.expired()) return;
  freePlayers--;
  completed.add(current.id);
  filters.close();
  keyboard.setAnswer(current.name);
  finishRound('correct', 'Free player');
});

stage.addEventListener('scroll', updateMoreIndicator, { passive: true });
const tableResize = new ResizeObserver(updateMoreIndicator);
tableResize.observe(stage);
tableResize.observe(byId('career-table'));

async function openReadOnly() {
  byId('career-mode').textContent = 'Read only';
  byId('timer').hidden = true;
  byId('career-clock').hidden = true;
  byId('free-player').hidden = true;
  byId('career-profile').hidden = false;
  byId('open-filters').disabled = true;
  byId('metrics').textContent = 'Reading Career data…';
  let names;
  try {
    const [catalog, allNames] = await readCatalog();
    names = allNames;
    players = catalog.map(player => ({
      id: player.id, club: String(player.club_id), clubName: player.club_name,
      league: player.league_id, easy: player.is_easy,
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
    progress = await readProgress();
    if (progress?.isCurrent()) {
      for (const id of progress.ids) completed.add(id);
      ({ freePlayers, rewardDays, bestStreak } = progress);
    } else progress = null;
  } catch {
    progressError = true;
  }
  const checkSession = () => {
    if (!progress || progress.isCurrent()) return;
    progress = null;
    completed.clear();
    freePlayers = rewardDays = bestStreak = 0;
    progressError = true;
    if (filters.open) filters.close();
    renderProgress();
  };
  window.addEventListener('focus', checkSession);
  window.addEventListener('pageshow', checkSession);
  byId('browse-career').hidden = false;
  byId('browse-career').addEventListener('click', startNext);
  byId('open-filters').disabled = false;
  buildFilters();
  rebuildPool();
}

if (readOnly) void openReadOnly();
else {
  buildFilters();
  rebuildPool();
}
