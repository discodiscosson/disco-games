import { createPlayoffApi } from './api.js';
import { guestChallenge } from '../flag-quiz/turnstile.js';

const byId = id => document.getElementById(id);
const api = createPlayoffApi();
const teamButtons = [byId('team-0'), byId('team-1')];
let catalog;
let selected;
let run;
let busy = false;
let retryAction;

function element(tag, value) {
  const node = document.createElement(tag);
  if (value !== undefined) node.textContent = value;
  return node;
}

function view(id) {
  for (const name of ['gate', 'menu', 'round', 'results']) byId(name).hidden = name !== id;
  byId('open-tree').hidden = id !== 'round';
}

function optionsButton(label, action) {
  const button = element('button', label);
  button.className = 'button';
  button.type = 'button';
  button.addEventListener('click', action);
  return button;
}

function showMenu(tournament) {
  selected = tournament;
  const editions = catalog.editions;
  const titles = new Map(editions.map(e => [e.tournament, e.title]));
  byId('stats').textContent = `${catalog.total} total points · ${catalog.played} editions played · ${catalog.perfect} perfect play-offs`;
  byId('menu-title').textContent = tournament ? titles.get(tournament) : 'Select a tournament';
  byId('back-tournaments').hidden = !tournament;
  const options = tournament
    ? editions.filter(e => e.tournament === tournament).map(e => {
      const button = optionsButton(e.best === e.maximum ? `${e.season} 🏆` : e.season, () => start(e.id));
      button.append(element('small', e.best === null
        ? `Not played · ${e.maximum} points available`
        : `Personal best: ${e.best} / ${e.maximum} points`));
      const progress = element('progress');
      progress.max = e.maximum;
      progress.value = e.best ?? 0;
      progress.setAttribute('aria-label', e.season + ' progress');
      button.append(progress);
      return button;
    })
    : [...titles].sort((a,b) => a[1].localeCompare(b[1], 'en'))
      .map(([id,title]) => optionsButton(title, () => showMenu(id)));
  byId('menu-options').replaceChildren(...options);
  view('menu');
}

function showRound(data) {
  if (!data || !Array.isArray(data.matches) || data.matches.length !== data.maximum) throw new Error('Invalid run');
  run = data;
  if (run.finished) {
    byId('result-edition').textContent = `${run.title} · ${run.season}`;
    byId('result-trophy').hidden = run.points !== run.maximum;
    const values = [
      ['Correct answers', `${run.points} / ${run.maximum} · ${Math.round(100 * run.points / run.maximum)}%`],
      ['Previous personal best', run.old_best ?? 'Not played'],
      ['Personal best', run.saved_best],
      ['Leaderboard points gained', '+' + run.increase]
    ];
    byId('result-stats').replaceChildren(...values.flatMap(([label, value]) => [element('dt', label), element('dd', value)]));
    view('results');
    byId('results-title').focus();
    return;
  }
  const match = run.matches[run.step];
  if (!match?.teams.every(team => typeof team === 'string' && team)) throw new Error('Invalid match');
  byId('edition').textContent = `${run.title} · ${run.season}`;
  byId('stage').textContent = `${match.stage} · Match ${run.step + 1} of ${run.maximum}`;
  byId('progress').max = run.maximum;
  byId('progress').value = run.step;
  byId('question').textContent = run.step === run.maximum - 1 ? 'Who won the tournament?' : 'Which team advanced?';
  teamButtons.forEach((button, index) => { button.textContent = match.teams[index]; });
  view('round');
}

function showTree() {
  if (!run) return;
  const stages = new Map();
  run.matches.forEach((match, index) => {
    if (!stages.has(match.stage)) {
      const section = element('section');
      section.append(element('h3', match.stage));
      stages.set(match.stage, section);
    }
    const card = element('article');
    card.id = 'tree-match-' + (index + 1);
    if (!run.finished && index === run.step) card.setAttribute('aria-current', 'step');
    if (run.finished) card.classList.add(match.choice === match.winner ? 'correct' : 'incorrect');
    card.append(element('h4', 'Match ' + (index + 1)));
    match.slots.forEach((slot, position) => {
      const line = element('p', match.teams[position] ?? 'Pending team');
      if (typeof slot === 'number') {
        const feed = element('a', 'From match ' + (slot + 1));
        feed.href = '#tree-match-' + (slot + 1);
        feed.className = 'match-detail';
        feed.addEventListener('click', event => {
          event.preventDefault();
          byId('tree-match-' + (slot + 1)).scrollIntoView({block:'nearest',inline:'nearest'});
        });
        line.append(' · ', feed);
      }
      card.append(line);
    });
    if (match.choice) card.append(element('p', 'Your pick: ' + match.choice));
    if (run.finished) {
      card.append(element('p', 'Historical winner: ' + match.winner),
        element('p', match.historical_teams.join(' vs ')),
        element('p', [match.score, match.legs.length > 1 ? 'Legs: ' + match.legs.join(', ') : null, match.note].filter(Boolean).join(' · ')));
    }
    stages.get(match.stage).append(card);
  });
  const scroller = byId('tree-scroll');
  scroller.replaceChildren(...stages.values());
  if (run.finished && /^https:\/\/en\.wikipedia\.org\//.test(run.source)) {
    const source = element('a','Tournament source');
    source.href = run.source;
    source.target = '_blank';
    source.rel = 'noopener noreferrer';
    scroller.append(source);
  }
  byId('tree').showModal();
  scroller.scrollTo(0,0);
}

async function act(action) {
  if (busy) return;
  busy = true;
  byId('status').textContent = '';
  for (const button of teamButtons) button.disabled = true;
  byId('guest').disabled = true;
  byId('retry').disabled = true;
  try {
    await action();
    byId('retry').hidden = true;
  } catch {
    retryAction = action;
    byId('status').textContent = 'Could not connect. Try again to continue.';
    if (!run) view('gate');
    byId('retry').hidden = false;
    byId('gate').hidden = false;
    byId('guest').hidden = true;
  } finally {
    busy = false;
    const canChoose = Boolean(run && !run.finished && byId('retry').hidden);
    for (const button of teamButtons) button.disabled = !canChoose;
    byId('guest').disabled = false;
    byId('retry').disabled = false;
  }
}

function start(edition) {
  return act(async () => showRound(await api.start(edition)));
}

async function loadMenu(tournament) {
  const data = await api.menu();
  if (!Array.isArray(data?.editions)) throw new Error('Editions unavailable');
  catalog = data;
  run = null;
  showMenu(tournament);
}

async function connect() {
  const user = await api.account();
  if (user) return loadMenu();
  view('gate');
  byId('status').textContent = 'Sign in or play as a guest to save your results.';
  byId('guest').hidden = false;
}

teamButtons.forEach((button, slot) => button.addEventListener('click', () => {
  const current = run;
  void act(async () => showRound(await api.choose(current.id, current.step, slot)));
}));
byId('open-tree').addEventListener('click', showTree);
byId('result-tree').addEventListener('click', showTree);
byId('close-tree').addEventListener('click', () => byId('tree').close());
byId('back-tournaments').addEventListener('click', () => showMenu());
byId('again').addEventListener('click', () => start(run.edition));
byId('another-season').addEventListener('click', () => act(() => loadMenu(selected)));
byId('another-tournament').addEventListener('click', () => act(() => loadMenu()));
byId('retry').addEventListener('click', () => act(retryAction));
byId('cancel').addEventListener('click', () => byId('guest-check').close());
async function createGuest() {
  const token = await guestChallenge(byId('guest-check'), byId('turnstile'));
  await api.createGuest(token);
  await connect();
}
byId('guest').addEventListener('click', () => act(createGuest));

if (location.origin === 'https://www.disco.games') void act(connect);
else byId('status').textContent = 'Live play will be available on Disco Games after launch.';
