import { createPlayoffApi } from './api.js?v=edit1';
import { guestChallenge } from '../flag-quiz/turnstile.js';

const byId = id => document.getElementById(id);
const api = createPlayoffApi();
let teamButtons = [];
let feedRunId;
let feedCards = [];
let feedStages = [];
let feedStep = -1;
let editingStep = null;
const matchFeed = byId('match-feed');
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
  const seasonMenu = id === 'menu' && Boolean(selected);
  byId('back-tournaments').hidden = !seasonMenu;
  byId('back-games').hidden = seasonMenu;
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
  const pool = tournament ? editions.filter(e => e.tournament === tournament) : editions;
  const perfect = pool.filter(e => e.best === e.maximum).length;
  byId('stats').textContent = perfect + ' / ' + pool.length + ' points';
  byId('menu-note').textContent = tournament
    ? 'Select a season'
    : 'Get every match right in an edition to earn 1 point.';
  byId('menu-title').textContent = tournament ? titles.get(tournament) : 'Select a tournament';
  const menu = byId('menu-options');
  menu.classList.toggle('season-grid', Boolean(tournament));
  menu.classList.toggle('tournament-grid', !tournament);

  const options = tournament
    ? pool.map(e => {
      const button = optionsButton('', () => start(e.id));
      button.classList.add('season-tile');
      const full = e.best === e.maximum;
      const title = element('span', e.season);
      title.className = 'menu-tile-title';
      const score = element('span', (e.best ?? 0) + '/' + e.maximum);
      score.className = 'menu-tile-score';
      button.classList.toggle('is-unplayed', e.best == null);
      button.classList.toggle('is-perfect', full);
      if (full) {
        const star = element('span', '★');
        star.className = 'season-star';
        star.setAttribute('aria-hidden', 'true');
        title.append(star);
      }
      button.append(title, score);
      button.setAttribute('aria-label', e.season + ', ' +
        (e.best == null ? 'not played, ' + e.maximum + ' matches' :
          e.best + ' of ' + e.maximum + ' correct' + (full ? ', perfect play-off' : '')));
      return button;
    })
    : [...titles].sort((a,b) => a[1].localeCompare(b[1], 'en')).map(([id,title]) => {
      const items = editions.filter(e => e.tournament === id);
      const points = items.filter(e => e.best === e.maximum).length;
      const button = optionsButton('', () => showMenu(id));
      button.classList.add('tournament-tile');
      button.classList.toggle('is-perfect', points === items.length);
      const name = element('span', title);
      name.className = 'menu-tile-title';
      const score = element('span', points + '/' + items.length);
      score.className = 'menu-tile-score';
      button.append(name, score);
      button.setAttribute('aria-label', title + ', ' + points + ' of ' + items.length + ' points');
      return button;
    });
  menu.replaceChildren(...options);
  view('menu');
  window.scrollTo({top: 0, behavior: 'instant'});
}

// Each round is a column with its own vertical scroll. The server's
// chronological question order stays intact, even for irregular brackets.
function scrollFeedCard(entry, behavior) {
  const list = entry.stage.list;
  const top = list.scrollTop + entry.card.getBoundingClientRect().top
    - list.getBoundingClientRect().top - 4;
  list.scrollTo({top: Math.max(0, top), behavior});
}

function renderMatchFeed(data) {
  const fresh = feedRunId !== data.id || feedCards.length !== data.matches.length;
  const previousStep = fresh ? -1 : feedStep;
  const moveFocus = teamButtons.includes(document.activeElement);
  if (fresh) {
    feedRunId = data.id;
    feedCards = [];
    feedStages = [];
    const nodes = [];
    let lastStage;
    let stage;
    data.matches.forEach((match, index) => {
      if (match.stage !== lastStage) {
        const column = element('section');
        column.className = 'feed-column';
        const heading = element('h3', match.stage);
        heading.className = 'feed-stage';
        const list = element('div');
        list.className = 'feed-column-list';
        list.setAttribute('role', 'group');
        list.setAttribute('aria-label', match.stage + ' matches');
        column.append(heading, list);
        stage = {column, list, index: feedStages.length};
        feedStages.push(stage);
        nodes.push(column);
        lastStage = match.stage;
      }
      const card = element('article');
      card.className = 'feed-match';
      const label = element('p');
      label.className = 'feed-match-label';
      const teams = element('div');
      teams.className = 'feed-teams';
      const buttons = [0, 1].map(slot => {
        const button = element('button');
        button.type = 'button';
        button.className = 'button feed-team';
        button.dataset.step = String(index);
        button.dataset.slot = String(slot);
        teams.append(button);
        return button;
      });
      const edit = element('button');
      edit.type = 'button';
      edit.className = 'feed-edit-hit';
      edit.dataset.editStep = String(index);
      edit.setAttribute('aria-label', 'Edit match ' + (index + 1));
      edit.hidden = true;
      const cancel = element('button', 'Cancel');
      cancel.type = 'button';
      cancel.className = 'feed-edit-cancel';
      cancel.dataset.cancelEdit = '';
      cancel.hidden = true;
      card.append(label, teams, edit, cancel);
      feedCards.push({card, label, buttons, stage, edit, cancel});
      stage.list.append(card);
    });
    matchFeed.replaceChildren(...nodes);
    matchFeed.scrollLeft = 0;
  }
  const active = feedCards[editingStep ?? data.step];
  data.matches.forEach((match, index) => {
    const {card, label, buttons, stage, edit, cancel} = feedCards[index];
    const current = index === (editingStep ?? data.step);
    const played = index < data.step;
    const editable = played && stage === feedCards[data.step].stage && !current;
    edit.hidden = !editable;
    cancel.hidden = !(current && editingStep !== null);
    card.dataset.editable = String(editable);
    card.dataset.state = current ? 'current' : played ? 'played' : 'upcoming';
    if (current) card.setAttribute('aria-current', 'step');
    else card.removeAttribute('aria-current');
    label.textContent = 'Match ' + (index + 1) + (current
      ? (editingStep === null ? ' · Your turn' : ' · Change your pick')
      : editable ? ' · Edit' : '');
    buttons.forEach((button, slot) => {
      const team = match.teams[slot];
      button.textContent = team ?? '—';
      button.classList.toggle('picked', Boolean(played && team && team === match.choice));
      button.disabled = !current;
      button.setAttribute('aria-disabled', String(!current || busy));
      if (played && team && team === match.choice) button.setAttribute('aria-label', team + ', selected');
      else button.removeAttribute('aria-label');
    });
    if (current) teamButtons = buttons;
  });
  const stageChanged = fresh || previousStep < 0 ||
    feedCards[previousStep]?.stage !== active.stage;
  for (const stage of feedStages) {
    stage.column.dataset.state = stage === active.stage ? 'current'
      : stage.index < active.stage.index ? 'played' : 'upcoming';
    stage.column.inert = stage !== active.stage;
  }
  const behavior = fresh || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
  if (moveFocus) teamButtons[0].focus({preventScroll: true});
  // Advance down the current column. Only change horizontal position when
  // the server advances to a different round.
  scrollFeedCard(active, stageChanged ? 'instant' : behavior);
  if (stageChanged) {
    const left = matchFeed.scrollLeft + active.stage.column.getBoundingClientRect().left
      - matchFeed.getBoundingClientRect().left;
    matchFeed.scrollTo({left: Math.max(0, left), behavior});
  }

  feedStep = data.step;
}

// Keep the active full-width round aligned after viewport changes (rotation,
// browser resizing). This never changes the server-selected match.
let feedWidth = 0;
const feedResize = new ResizeObserver(() => {
  const width = matchFeed.clientWidth;
  if (!width || width === feedWidth) return;
  feedWidth = width;
  if (!run || run.finished || byId('round').hidden) return;
  const active = feedCards[editingStep ?? run.step];
  if (!active) return;
  const left = matchFeed.scrollLeft + active.stage.column.getBoundingClientRect().left
    - matchFeed.getBoundingClientRect().left;
  matchFeed.scrollTo({left: Math.max(0, left), behavior: 'instant'});
  scrollFeedCard(active, 'instant');
});
feedResize.observe(matchFeed);

function showRound(data) {
  if (!data || !Array.isArray(data.matches) || data.matches.length !== data.maximum) throw new Error('Invalid run');
  run = data;
  editingStep = null;
  if (run.finished) {
    byId('result-edition').textContent = `${run.title} · ${run.season}`;
    byId('result-trophy').hidden = run.points !== run.maximum;
    const values = [
      ['Correct answers', `${run.points} / ${run.maximum} · ${Math.round(100 * run.points / run.maximum)}%`],
      ['Previous personal best', run.old_best == null ? 'Not played' : `${run.old_best} / ${run.maximum}`],
      ['Personal best', `${run.saved_best} / ${run.maximum}`],
      ['Leaderboard points gained', '+' + Number(run.saved_best === run.maximum && run.old_best !== run.maximum)]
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
  view('round');
  renderMatchFeed(run);
}

const tree = byId('tree');
const scroller = byId('tree-scroll');
let treeObserver;

// Place a match halfway between its actual feeder matches. Assign leaf
// positions in final-bracket order, not in chronological question order.
function bracketPositions(matches) {
  const positions = new Map();
  let next = 0;
  function place(index) {
    if (positions.has(index)) return positions.get(index);
    const feeders = matches[index].slots.filter(slot => typeof slot === 'number');
    const children = feeders.map(place);
    const position = children.length
      ? children.reduce((sum, value) => sum + value, 0) / children.length
      : next++;
    positions.set(index, position);
    return position;
  }
  place(matches.length - 1);
  matches.forEach((_, index) => place(index));
  return positions;
}

function showTree() {
  if (!run || tree.open) return;
  const snapshot = run;
  const positions = bracketPositions(snapshot.matches);
  const stages = new Map();
  const endpoints = [];
  const columns = element('div');
  columns.className = 'bracket-columns';
  snapshot.matches.forEach((match, index) => {
    if (!stages.has(match.stage)) {
      const section = element('section');
      const body = element('div');
      body.className = 'bracket-stage-body';
      section.append(element('h3', match.stage), body);
      stages.set(match.stage, {section, body});
      columns.append(section);
    }
    const card = element('article');
    card.id = 'tree-match-' + (index + 1);
    card.setAttribute('aria-label', match.stage + ', match ' + (index + 1));
    if (!snapshot.finished && index === snapshot.step) card.setAttribute('aria-current', 'step');
    if (snapshot.finished) {
      card.classList.add(match.choice === match.winner ? 'correct' : 'incorrect');
      card.setAttribute('aria-label', card.getAttribute('aria-label') +
        (match.choice === match.winner ? ', correct pick' : ', incorrect pick'));
    }
    // Always display the player's own bracket. Historical winners are used
    // only for the post-final point indicator, never as displayed team names.
    const slots = match.teams.map(team => {
      const line = element('p', team ?? '—');
      line.className = 'bracket-slot';
      if (team && team === match.choice) {
        line.classList.add('picked');
        line.setAttribute('aria-label', team + ', selected');
      }
      card.append(line);
      return line;
    });
    endpoints.push({card, slots});
    stages.get(match.stage).body.append(card);
  });
  const canvas = element('div');
  canvas.className = 'bracket-canvas';
  const ns = 'http://www.w3.org/2000/svg';
  const lines = document.createElementNS(ns, 'svg');
  lines.classList.add('bracket-lines');
  lines.setAttribute('aria-hidden', 'true');
  canvas.append(lines, columns);
  scroller.replaceChildren(canvas);
  if (snapshot.finished && /^https:\/\/en\.wikipedia\.org\//.test(snapshot.source)) {
    const source = element('a','Tournament source');
    source.href = snapshot.source;
    source.target = '_blank';
    source.rel = 'noopener noreferrer';
    source.className = 'bracket-source';
    scroller.append(source);
  }

  const edges = snapshot.matches.flatMap((match, target) => match.slots.flatMap((slot, position) =>
    typeof slot === 'number' ? [{source: slot, target, position}] : []));
  function layout() {
    // All columns use the same row pitch, even for long, wrapped team names.
    const height = Math.max(...endpoints.map(({card}) => card.offsetHeight));
    const pitch = height + 12;
    const maxPosition = Math.max(...positions.values());
    for (const {body} of stages.values()) body.style.height = (maxPosition * pitch + height) + 'px';
    endpoints.forEach(({card}, index) => {
      card.style.top = (positions.get(index) * pitch + (height - card.offsetHeight) / 2) + 'px';
    });
    const bounds = canvas.getBoundingClientRect();
    lines.setAttribute('viewBox', '0 0 ' + bounds.width + ' ' + bounds.height);
    const center = rect => rect.top + rect.height / 2 - bounds.top;
    lines.replaceChildren(...edges.map(({source, target, position}) => {
      const origin = endpoints[source].card.getBoundingClientRect();
      const destination = endpoints[target].slots[position].getBoundingClientRect();
      const x1 = origin.right - bounds.left;
      const x2 = endpoints[target].card.getBoundingClientRect().left - bounds.left;
      const y1 = center(origin);
      const y2 = center(destination);
      const bend = (x1 + x2) / 2;
      const path = document.createElementNS(ns, 'path');
      path.setAttribute('d', 'M ' + x1 + ' ' + y1 + ' H ' + bend + ' V ' + y2 + ' H ' + x2);
      return path;
    }));
  }
  tree.showModal();
  scroller.scrollTo(0,0);
  layout();
  treeObserver = new ResizeObserver(layout);
  treeObserver.observe(canvas);
  if (!snapshot.finished) endpoints[snapshot.step].card.scrollIntoView({block:'nearest',inline:'nearest'});
}
tree.addEventListener('close', () => treeObserver?.disconnect());

function showConnectionError(action) {
  retryAction = action;
  byId('status').textContent = 'Could not connect. Try again to continue.';
  if (!run) view('gate');
  byId('retry').hidden = false;
  byId('gate').hidden = false;
  byId('guest').hidden = true;
}

async function act(action, onRetry = action) {
  if (busy) return;
  busy = true;
  byId('status').textContent = '';
  byId('round').setAttribute('aria-busy', 'true');
  for (const button of teamButtons) button.setAttribute('aria-disabled', 'true');
  byId('guest').disabled = true;
  byId('retry').disabled = true;
  try {
    await action();
    byId('retry').hidden = true;
  } catch {
    showConnectionError(onRetry);
  } finally {
    busy = false;
    const canChoose = Boolean(run && !run.finished && byId('retry').hidden);
    byId('round').removeAttribute('aria-busy');
    for (const button of teamButtons) button.setAttribute('aria-disabled', String(!canChoose));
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
  editingStep = null;
  showMenu(tournament);
}

async function connect() {
  const user = await api.account();
  if (user) return loadMenu();
  view('gate');
  byId('status').textContent = 'Sign in or play as a guest to save your results.';
  byId('guest').hidden = false;
}

matchFeed.addEventListener('click', event => {
  if (busy || !run || run.finished || !byId('retry').hidden) return;
  const cancel = event.target.closest('button[data-cancel-edit]');
  if (cancel && !cancel.hidden) {
    editingStep = null;
    renderMatchFeed(run);
    teamButtons[0].focus({preventScroll: true});
    return;
  }
  const edit = event.target.closest('button[data-edit-step]');
  if (edit && !edit.hidden) {
    const index = Number(edit.dataset.editStep);
    if (!Number.isInteger(index) || index < 0 || index >= run.step ||
        feedCards[index].stage !== feedCards[run.step].stage) return;
    editingStep = index;
    renderMatchFeed(run);
    if (event.detail === 0) teamButtons[0].focus({preventScroll: true});
    return;
  }
  const button = event.target.closest('button[data-step][data-slot]');
  if (!button || button.disabled || button.getAttribute('aria-disabled') === 'true'
      || Number(button.dataset.step) !== (editingStep ?? run.step)) return;
  const slot = Number(button.dataset.slot);
  if (slot !== 0 && slot !== 1) return;
  if (event.detail > 0) button.blur();
  const current = run;
  const revision = editingStep;
  if (revision !== null) {
    void act(async () => showRound(await api.revise(current.id, revision, slot,
      current.step, current.matches[revision].choice)));
  } else {
    void act(async () => showRound(await api.choose(current.id, current.step, slot)));
  }
});
byId('open-tree').addEventListener('click', showTree);
byId('result-tree').addEventListener('click', showTree);
byId('close-tree').addEventListener('click', () => byId('tree').close());
byId('back-tournaments').addEventListener('click', () => showMenu());
byId('again').addEventListener('click', () => start(run.edition));
byId('another-season').addEventListener('click', () => act(() => loadMenu(selected)));
byId('another-tournament').addEventListener('click', () => act(() => loadMenu()));
byId('retry').addEventListener('click', () => {
  const action = retryAction;
  if (!action) return;
  void act(async () => {
    if (action !== connect && action !== createGuest && !await api.account()) {
      await connect();
      return;
    }
    await action();
  }, action);
});

const challenge = byId('guest-check');
let guestCancelled = false;
function cancelGuest() { guestCancelled = true; }
challenge.addEventListener('cancel', cancelGuest);
byId('cancel').addEventListener('click', () => {
  cancelGuest();
  challenge.close();
});
async function createGuest() {
  // A signup may have succeeded before loading the menu failed.
  if (await api.account()) return loadMenu();
  guestCancelled = false;
  let token;
  try {
    token = await guestChallenge(challenge, byId('turnstile'));
  } catch (error) {
    if (!guestCancelled) throw error;
    byId('status').textContent = 'Guest verification cancelled. You can try again when ready.';
    byId('guest').hidden = false;
    return;
  }
  // Another tab can establish a session while the challenge is open.
  if (!await api.account()) await api.createGuest(token);
  await connect();
}
byId('guest').addEventListener('click', () => act(createGuest));

if (location.origin === 'https://www.disco.games') void act(connect);
else byId('status').textContent = 'Live play will be available on Disco Games after launch.';
