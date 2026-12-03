import { createDiscoKeyboard } from '../shared/keyboard.js';
import { createRoundTimer } from '../shared/timer.js';
import { createRoundPool } from '../shared/rounds.js';
import { createSuggestions, normaliseAnswer } from '../shared/suggestions.js';
import { leagues, players } from './fixtures.js';

const byId = id => document.getElementById(id);
const filters = byId('filters');
const groups = byId('filter-groups');
const easyMode = byId('easy-mode');
const stage = byId('career-stage');
const more = byId('career-more');
const rows = byId('career-rows');
const completed = new Set();
const suggestions = createSuggestions(players.map(player => player.name));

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
  suggest: suggestions,
  placeholder: 'Type a player’s name',
  suggestionLimit: players.length,
  hideEmptySuggestions: true,
  submitOnSuggestion: true,
  onSubmit: submit,
  onSkip() {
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
  byId('metrics').textContent = `Streak ${streak} · ${completed.size} players found`;
  byId('progress-details').textContent = `${completed.size} / ${players.length} players · Best streak ${bestStreak}`;
  byId('reward-details').textContent = `${rewardDays}/5 reward days · ${freePlayers} free ${freePlayers === 1 ? 'player' : 'players'}`;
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
    apps += row.apps;
    goals += row.goals;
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
  timer.start(20);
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
  if (!active) return;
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
    completed.add(current);
    streak++;
    bestStreak = Math.max(bestStreak, streak);
    finishRound('correct', 'Correct');
  } else finishRound('wrong', 'Incorrect', true);
}

function rebuildPool() {
  const clubs = [...groups.querySelectorAll('[data-club]:checked')].map(input => input.value);
  const eligible = players.filter(player => !completed.has(player) &&
    (easyMode.checked ? player.easy : clubs.length < 5 || clubs.includes(player.club)));
  pool = createRoundPool(eligible, { shuffle: false });
  streak = 0;
  startNext();
}

function buildFilters() {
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
      input.value = club;
      input.dataset.club = '';
      label.append(input, document.createTextNode(club + ' '));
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
      const found = players.filter(player => player.club === club.value && completed.has(player)).length;
      club.nextElementSibling.textContent = `${found}/1`;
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
  if (!active || freePlayers === 0 || timer.expired()) return;
  freePlayers--;
  completed.add(current);
  filters.close();
  keyboard.setAnswer(current.name);
  finishRound('correct', 'Free player');
});

stage.addEventListener('scroll', updateMoreIndicator, { passive: true });
const tableResize = new ResizeObserver(updateMoreIndicator);
tableResize.observe(stage);
tableResize.observe(byId('career-table'));

buildFilters();
rebuildPool();
