import { sport, tournamentStyle } from './sports.js?v=design2';
import { createPlayoffApi } from './api.js?v=shared1';
import { guestChallenge } from '../../flag-quiz/turnstile.js?v=guestfix2';

const byId = id => document.getElementById(id);
const api = createPlayoffApi(sport);
if (sport) {
  document.title = `Play ${sport.title} · Disco Games`;
  document.querySelector('.game-title h1').textContent = sport.title;
}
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
  const seasonMenu = id === 'menu' && Boolean(selected);
  byId('back-tournaments').hidden = !(seasonMenu || id === 'results');
  byId('back-games').hidden = seasonMenu || id === 'round';
  byId('back-seasons').hidden = id !== 'round';

}

function optionsButton(label, action) {
  const button = element('button', label);
  button.className = 'button';
  button.type = 'button';
  button.addEventListener('click', action);
  return button;
}

function sticker(id) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const use = document.createElementNS(ns, 'use');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('playoff-sticker');
  use.setAttribute('href', '/mobile-shell/stickers.svg?v=playoffs-design2#' + id);
  svg.append(use);
  return svg;
}

function meter(value, maximum, label) {
  const bar = element('progress');
  bar.max = maximum;
  bar.value = value;
  bar.setAttribute('aria-label', label);
  return bar;
}

function perfectCount(items) {
  return items.filter(e => e.best === e.maximum).length;
}

function isActive(edition) {
  return Number.isInteger(edition.active_step) && edition.active_step >= 0
    && edition.active_step < edition.maximum;
}

function year(edition) {
  return Number(edition.season.match(/\d{4}/)?.[0]) || 0;
}

function showMenu(tournament) {
  selected = tournament;
  const editions = catalog.editions;
  byId('metrics').textContent = `${catalog.perfect} / ${editions.length} perfect editions completed`;
  const items = tournament ? editions.filter(e => e.tournament === tournament) : editions;
  const intro = byId('menu-intro');
  const options = byId('menu-options');
  intro.replaceChildren();
  options.replaceChildren();
  byId('menu-title').textContent = tournament ? items[0].title : 'Select a tournament';
  if (!tournament) {
    const hero = element('section');
    hero.className = 'playoff-hero';
    const title = element('h2', 'Build your bracket');
    const art = sticker(sport.id);
    const header = element('div');
    header.className = 'hero-heading';
    header.append(title);
    const total = element('div');
    total.className = 'hero-summary';
    total.append(element('strong', `${catalog.perfect} / ${editions.length}`),
      element('span', 'Perfect editions · 1 point per perfect edition'),
      meter(catalog.perfect, editions.length, 'Perfect editions'));
    hero.append(header, art, total);
    intro.append(hero);

    // The backend has no recency field. Use the existing catalog order.
    const active = editions.find(isActive);
    if (active) {
      const resume = optionsButton('', () => start(active.id));
      resume.className = 'continue-card';
      const label = element('span', 'Continue playing');
      label.className = 'eyebrow';
      const arrow = element('span', '▶');
      arrow.className = 'resume-arrow';
      arrow.setAttribute('aria-hidden', 'true');
      resume.append(label, element('strong', `${active.title} · ${active.season}`),
        element('small', `${active.active_step} of ${active.maximum} picks made`),
        meter(active.active_step, active.maximum, 'Picks made'), arrow);
      intro.append(resume);
    }

    const remaining = new Set(editions.map(e => e.tournament));
    for (const [label, ids] of [...sport.groups, ['Other tournaments', [...remaining]]]) {
      const available = ids.filter(id => remaining.delete(id));
      if (!available.length) continue;
      const section = element('section');
      if (sport.groups.length > 1 || label === 'Other tournaments') section.append(element('h2', label));
      const grid = element('div');
      grid.className = 'tournament-grid';
      for (const id of available) {
        const list = editions.filter(e => e.tournament === id);
        const [color, icon] = tournamentStyle(id);
        const years = list.map(year).filter(Boolean);
        const range = years.length ? `${Math.min(...years)}–${Math.max(...years)} · ` : '';
        const card = optionsButton('', () => showMenu(id));
        card.className = `tournament-tile accent-${color}`;
        const chevron = element('span', '›');
        chevron.className = 'tile-chevron';
        chevron.setAttribute('aria-hidden', 'true');
        const count = perfectCount(list);
        card.append(sticker(icon), chevron, element('strong', list[0].title),
          element('small', range + list.length + ' editions'),
          meter(count, list.length, 'Perfect editions'), element('b', `${count}/${list.length} perfect`));
        grid.append(card);
      }
      section.append(grid);
      options.append(section);
    }
  } else {
    const [color, icon] = tournamentStyle(tournament);
    const heading = element('div');
    heading.className = `season-hero accent-${color}`;
    const eyebrow = element('p', sport.title);
    eyebrow.className = 'eyebrow';
    heading.append(eyebrow, element('h1', items[0].title), sticker(icon));
    const summary = element('div');
    summary.className = 'season-summary';
    const count = perfectCount(items);
    const randomPool = items.filter(e => !isActive(e) && e.best !== e.maximum);
    const choices = randomPool.length ? randomPool : items.filter(e => !isActive(e));
    const random = optionsButton('⇄ Random', () => start(choices[Math.floor(Math.random() * choices.length)].id));
    random.disabled = !choices.length;
    summary.append(element('strong', `${count} / ${items.length} perfect`),
      meter(count, items.length, 'Perfect editions'), random);
    intro.append(heading, summary, element('p', 'Choose a season and collect every star.'));
    const decades = new Map();
    for (const edition of [...items].sort((a,b) => b.season.localeCompare(a.season, 'en', {numeric:true}))) {
      const decade = Math.floor(year(edition) / 10) * 10;
      if (!decades.has(decade)) decades.set(decade, []);
      decades.get(decade).push(edition);
    }
    for (const [decade, list] of decades) {
      const section = element('section');
      section.append(element('h2', decade ? decade + 's' : 'Other editions'));
      const grid = element('div');
      grid.className = 'season-grid';
      for (const e of list) {
        const full = e.best === e.maximum;
        const active = isActive(e);
        const tile = optionsButton('', () => start(e.id));
        tile.className = 'season-tile ' + (full ? 'is-perfect' : active ? 'is-active' : e.best == null ? 'is-unplayed' : 'is-played');
        const text = e.best != null ? `${e.best}/${e.maximum} correct`
          : e.maximum === 1 ? 'Final only' : `${e.maximum} matchups`;
        tile.append(element('strong', e.season + (full ? ' ★' : '')), element('small', text));
        if (active) tile.append(element('small', `${e.active_step}/${e.maximum} picks · ${full ? 'Continue replay' : 'Continue'}`));
        grid.append(tile);
      }
      section.append(grid);
      options.append(section);
    }
    const legend = element('div');
    legend.className = 'season-legend';
    for (const [kind,label] of [['unplayed','Not played'],['played','Played'],['active','In progress'],['perfect','Perfect']]) {
      const item = element('span', label);
      item.className = 'legend-' + kind;
      legend.append(item);
    }
    options.append(legend);
  }
  view('menu');
  window.scrollTo({top:0, behavior:'instant'});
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
      const prompt = element('h3');
      prompt.className = 'feed-question';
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
      card.append(label, prompt, teams, edit, cancel);
      feedCards.push({card, label, prompt, buttons, stage, edit, cancel});
      stage.list.append(card);
    });
    matchFeed.replaceChildren(...nodes);
    matchFeed.scrollLeft = 0;
  }
  const active = feedCards[editingStep ?? data.step];
  data.matches.forEach((match, index) => {
    const {card, label, prompt, buttons, stage, edit, cancel} = feedCards[index];
    const current = index === (editingStep ?? data.step);
    const played = index < data.step;
    const editable = played && stage === feedCards[data.step].stage && !current;
    edit.hidden = !editable;
    cancel.hidden = !(current && editingStep !== null);
    card.dataset.editable = String(editable);
    card.dataset.state = current ? 'current' : played ? 'played' : 'upcoming';
    if (current) card.setAttribute('aria-current', 'step');
    else card.removeAttribute('aria-current');
    label.textContent = current ? (editingStep === null ? 'Your turn' : 'Change your pick')
      : editable ? 'Edit ›' : played ? '' : 'Upcoming';
    prompt.hidden = !current;
    prompt.textContent = index === data.maximum - 1 ? 'Who won the tournament?' : 'Which team advanced?';
    buttons.forEach((button, slot) => {
      const team = match.teams[slot];
      const initials = (team ?? '').split(/\s+/).slice(0,3).map(word => word[0] ?? '').join('').toUpperCase();
      const emblem = element('span', initials);
      emblem.className = 'team-initials';
      emblem.setAttribute('aria-hidden', 'true');
      const name = element('span', team ?? 'TBD');
      name.className = 'team-name';
      const arrow = element('span', '›');
      arrow.className = 'team-arrow';
      arrow.setAttribute('aria-hidden','true');
      button.replaceChildren(emblem, name, arrow);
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
    byId('results-title').textContent = `${run.title} · ${run.season}`;
    const perfect = run.points === run.maximum;
    if (catalog) {
      const newlyPerfect = run.saved_best === run.maximum && run.old_best !== run.maximum ? 1 : 0;
      byId('metrics').textContent = `${Math.min(catalog.editions.length, catalog.perfect + newlyPerfect)} / ${catalog.editions.length} perfect editions completed`;
    }
    byId('result-hero').classList.toggle('perfect-result', perfect);
    byId('result-art').replaceChildren(sticker(perfect ? 'trophy' : sport.id));
    byId('result-trophy').textContent = perfect ? 'Perfect play-off' : 'Tournament complete';
    byId('result-score').textContent = `${run.points}/${run.maximum}`;
    byId('result-percent').textContent = `${Math.round(100 * run.points / run.maximum)}% correct${perfect ? ' · ★' : ''}`;
    byId('result-progress').max = run.maximum;
    byId('result-progress').value = run.points;
    const values = [
      ['Previous personal best', run.old_best == null ? 'Not played' : `${run.old_best}/${run.maximum}`],
      ['Personal best', `${run.saved_best}/${run.maximum}`]
    ];
    byId('result-stats').replaceChildren(...values.flatMap(([label, value]) => [element('dt', label), element('dd', value)]));
    view('results');
    byId('results-title').focus();
    return;
  }
  const match = run.matches[run.step];
  if (!match?.teams.every(team => typeof team === 'string' && team)) throw new Error('Invalid match');
  byId('edition').textContent = `${run.title} · ${run.season}`;
  byId('stage').textContent = match.stage;
  byId('pick-count').textContent = `${run.step}/${run.maximum} picks`;
  byId('progress').max = run.maximum;
  byId('progress').value = run.step;
  view('round');
  setRoundTab(false);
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
  if (!run || run.finished) return;
  treeObserver?.disconnect();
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
    if (index === snapshot.step) card.setAttribute('aria-current', 'step');
    const slots = match.teams.map(team => {
      const line = element('p', team ?? 'TBD');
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
  scroller.scrollTo(0,0);
  layout();
  treeObserver = new ResizeObserver(layout);
  treeObserver.observe(canvas);
  endpoints[snapshot.step].card.scrollIntoView({block:'nearest',inline:'nearest'});
}
function setRoundTab(showBracket) {
  byId('pick-tab').setAttribute('aria-pressed', String(!showBracket));
  byId('tree-tab').setAttribute('aria-pressed', String(showBracket));
  matchFeed.hidden = showBracket;
  tree.hidden = !showBracket;
  if (showBracket) showTree();
  else treeObserver?.disconnect();
}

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
byId('tree-tab').addEventListener('click', () => setRoundTab(true));
byId('pick-tab').addEventListener('click', () => setRoundTab(false));
byId('back-seasons').addEventListener('click', () => {
  const edition = catalog.editions.find(e => e.id === run?.edition);
  if (edition) void act(() => loadMenu(edition.tournament));
});
byId('back-tournaments').addEventListener('click', () => {
  if (busy) return;
  if (!byId('results').hidden) void act(() => loadMenu());
  else showMenu();
});
byId('again').addEventListener('click', () => start(run.edition));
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
    token = await guestChallenge(challenge, byId('guest-turnstile-widget'));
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

if (sport && location.origin === 'https://www.disco.games') void act(connect);
else byId('status').textContent = 'Live play will be available on Disco Games after launch.';
