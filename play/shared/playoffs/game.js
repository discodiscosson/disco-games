import { sport, tournamentStyle } from './sports.js?v=design2';
import { createPlayoffApi } from './api.js?v=shared1';
import { guestChallenge } from '../../flag-quiz/turnstile.js?v=guestfix2';
import { countryFlag, nationalTournament, teamPalette, stageLabel, sortedEditions, editionStatus, resultNavigation, assessments, historicalDetails } from './presentation.js?v=review2';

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
  byId('back-tournaments').hidden = !seasonMenu;
  byId('back-games').hidden = seasonMenu || id === 'round' || id === 'results';
  byId('back-seasons').hidden = id !== 'round' && id !== 'results';
  document.querySelector('.playoff').dataset.view = seasonMenu ? 'seasons' : id;
  byId('guest-preview').hidden = id !== 'gate' || byId('guest').hidden;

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
    heading.append(eyebrow, element('h1', items[0].title));
    const summary = element('div');
    summary.className = 'season-summary';
    const count = perfectCount(items);
    const randomPool = items.filter(e => !isActive(e) && e.best !== e.maximum);
    const choices = randomPool.length ? randomPool : items.filter(e => !isActive(e));
    const random = optionsButton('⇄ Random', () => start(choices[Math.floor(Math.random() * choices.length)].id));
    random.disabled = !choices.length;
    summary.append(element('strong', `${count} / ${items.length} perfect`),
      meter(count, items.length, 'Perfect editions'), random);
    heading.append(summary);
    intro.append(heading);
    const near = sortedEditions(items).find(e=>editionStatus(e)==='near');
    if (near) {
      const fix = optionsButton('',()=>start(near.id));
      fix.className='near-card';
      const count = element('span','1'); count.className='near-count';
      const copy=element('span');
      copy.append(element('strong',near.season+' is one pick from perfect.'),element('small','Try the full edition for your next point.'));
      fix.append(count,copy,element('b','Try →')); intro.append(fix);
    }
    const legend = element('div'); legend.className='season-legend';
    for (const [kind,label] of [['perfect','★ Perfect'],['near','1 away'],['played','Played'],['unplayed','Not played'],['active','In progress']]) {
      const item=element('span',label); item.className='legend-'+kind; legend.append(item);
    }
    intro.append(legend);
    const decades = new Map();
    for (const edition of sortedEditions(items)) {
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
        const status=editionStatus(e);
        tile.className = 'season-tile is-' + status + (active ? ' has-active' : '');
        const gap=e.maximum-e.best;
        const text = e.best != null ? `${e.best}/${e.maximum} · ${full?'perfect':gap===1?'1 away':gap+' off'}`
          : e.maximum === 1 ? 'Final only' : `${e.maximum} picks`;
        tile.append(element('strong', e.season + (full ? ' ★' : '')), element('small', text));
        if (active) tile.append(element('small', `${e.active_step}/${e.maximum} picks · ${full ? 'Continue replay' : 'Continue'}`));
        grid.append(tile);
      }
      section.append(grid);
      options.append(section);
    }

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

function tournamentFor(data) {
  return catalog?.editions.find(e=>e.id===data.edition)?.tournament;
}
function emblemFor(team, match, slot, data) {
  const emblem=element('span');
  emblem.className='team-emblem';
  emblem.setAttribute('aria-hidden','true');
  if (nationalTournament(sport,tournamentFor(data))) {
    const flag=countryFlag(team);
    if (flag) { emblem.classList.add('country-emblem'); emblem.textContent=flag; return emblem; }
  }
  const colors=teamPalette(match,slot);
  emblem.classList.add('club-emblem');
  if (colors.length) emblem.style.background=colors.length===1 ? colors[0] : 'linear-gradient(90deg, '+colors[0]+' 50%, '+colors[1]+' 50%)';
  else emblem.classList.add('neutral-emblem');
  return emblem;
}
function paintStages(data) {
  const stages=[];
  for (const m of data.matches) {
    const last=stages.at(-1);
    if (last?.name===m.stage) last.count++;
    else stages.push({name:m.stage,count:1});
  }
  let offset=0;
  byId('stage-progress').replaceChildren(...stages.map(stage=>{
    const cell=element('div');
    cell.className='stage-segment'; cell.style.flexGrow=String(stage.count);
    const completed=Math.max(0,Math.min(stage.count,data.step-offset));
    const active=data.step>=offset&&data.step<offset+stage.count;
    const bar=meter(completed,stage.count,stage.name+' picks');
    cell.dataset.state=active?'current':completed===stage.count?'played':'upcoming';
    const label=element('span',stageLabel(stage.name));
    cell.append(bar,label); offset+=stage.count; return cell;
  }));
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
    const stageEntries=feedCards.filter(entry=>entry.stage===stage);
    const number=stageEntries.indexOf(feedCards[index])+1;
    label.textContent = current ? (editingStep === null ? 'Match '+number+' of '+stageEntries.length : 'Change your pick')
      : editable ? 'Edit ›' : played ? '' : '';
    prompt.hidden = !current;
    prompt.textContent = index === data.maximum - 1 ? 'Who won the tournament?' : 'Who went through?';
    buttons.forEach((button, slot) => {
      const team = match.teams[slot];
      const emblem = emblemFor(team,match,slot,data);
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
    stage.column.hidden = stage !== active.stage;
    stage.column.inert = stage !== active.stage;
  }
  const behavior = fresh || stageChanged || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
  if (moveFocus) teamButtons[0].focus({preventScroll: true});
  // Only the active round is laid out. No horizontal scroll offset survives a stage change.
  matchFeed.scrollLeft=0;
  for (const heading of matchFeed.querySelectorAll('.feed-up-next')) heading.remove();
  const upcoming=feedCards.slice(data.step+1).filter(entry=>entry.stage===active.stage);
  if (upcoming.length) {
    const heading=element('div'); heading.className='feed-up-next';
    heading.append(element('strong','Up next'),element('span',upcoming.length+' '+(upcoming.length===1?'match':'matches')));
    active.stage.list.insertBefore(heading,upcoming[0].card);
  }
  scrollFeedCard(active, behavior);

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
  matchFeed.scrollLeft=0;
  scrollFeedCard(active, 'instant');
});
feedResize.observe(matchFeed);

function showResults(data) {
  const perfect=data.points===data.maximum;
  const gap=data.maximum-data.points;
  const edition=catalog?.editions.find(e=>e.id===data.edition);
  if (edition && Number.isInteger(data.saved_best)) {
    edition.best=data.saved_best; edition.active_step=null;
    catalog.perfect=perfectCount(catalog.editions);
  }
  byId('results-title').textContent=data.season+' · Complete';
  byId('result-hero').classList.toggle('perfect-result',perfect);
  byId('result-score').textContent=data.points+'/'+data.maximum;
  byId('result-best').textContent='Personal best: '+data.saved_best+'/'+data.maximum;
  byId('result-point-title').textContent=perfect?'Perfect ★':gap===1?'1 away':gap+' away';
  const alreadyPerfect=data.old_best===data.maximum;
  byId('result-point-copy').textContent=perfect?(data.increase===1?'+1 point earned.':alreadyPerfect?'Point already earned.':'Perfect edition complete.'):
    alreadyPerfect?'Point already earned.':'Perfect = 1 pt. No point yet.';
  const verdicts=assessments(data);
  const note=byId('result-legend');
  note.textContent=verdicts?'✓ right · × wrong':'Your selected winners';
  const board=byId('result-bracket');
  const cols=element('div'); cols.className='result-columns';
  const positions=bracketPositions(data.matches);
  const maxPosition=Math.max(...positions.values());
  const stages=new Map();
  data.matches.forEach((match,i)=>{
    if(!stages.has(match.stage)){
      const column=element('section'),body=element('div');
      column.className='result-column'; body.className='result-column-body';
      const label=element('h3',i===data.maximum-1?'Champion':stageLabel(match.stage));
      column.append(label,body); cols.append(column); stages.set(match.stage,body);
    }
    const choice=match.choice;
    const cell=element('div');
    cell.className='result-pick';
    const verdict=verdicts?.[i];
    cell.dataset.verdict=verdict ? (verdict.correct?'right':'wrong') : 'unknown';
    cell.style.top=(positions.get(i)*64)+'px';
    cell.title=String(choice??'No pick');
    cell.setAttribute('aria-label',(choice??'No pick')+(verdict?(verdict.correct?', correct':', incorrect'):''));
    const name=element('span',choice??'—'); name.className='result-team-name';
    const mark=element('b',verdict?(verdict.correct?'✓':'×'):''); mark.className='result-mark';
    cell.append(emblemFor(choice,match,match.teams.indexOf(choice),data),name,mark);
    stages.get(match.stage).append(cell);
  });
  for (const body of stages.values()) body.style.height=(maxPosition*64+62)+'px';
  board.replaceChildren(cols);
  const mistakes=byId('result-mistakes');
  mistakes.replaceChildren();
  if (verdicts) {
    verdicts.forEach((verdict,i)=>{
      if(verdict.correct) return;
      const match=data.matches[i];
      const row=element('div'); row.className='result-mistake';
      const mark=element('span','×');mark.className='mistake-mark';mark.setAttribute('aria-hidden','true');
      const copy=element('div');
      const picked=element('strong',match.choice??'No pick');
      const line=element('p');line.append('You picked ',picked,'.');
      line.append(' ',element('strong',verdict.winner),' went through.');
      copy.append(line);
      const historical=historicalDetails(data,i);
      if (historical?.teams.length || historical?.score) {
        const fixture=[historical.teams.join(' – '),historical.score].filter(Boolean).join(' · ');
        const detail=element('p',fixture); detail.className='historical-fixture'; copy.append(detail);
      }
      if (historical?.note) {
        const note=element('p',historical.note);note.className='historical-note';copy.append(note);
      }
      copy.append(element('small',match.stage+' · Match '+(i+1)));
      row.append(mark,copy); mistakes.append(row);
    });
  } else {
    const note=element('p','Match-by-match details could not be verified. Your total score is saved.');
    note.className='result-note'; mistakes.append(note);
  }
  byId('again').textContent=perfect?'Play '+data.season+' again': 'Try '+data.season+' again · go for perfect';
  const nav=resultNavigation(catalog?.editions??[],data.edition);
  const next=byId('next-edition'),random=byId('random-edition');
  next.hidden=!nav.next; next.disabled=!nav.next;
  next.textContent=nav.next?'Next: '+nav.next.season+' →':'Next edition';
  next.onclick=()=>{if(nav.next&&!busy) start(nav.next.id)};
  random.hidden=!nav.random.length;random.disabled=!nav.random.length;
  random.onclick=()=>{if(nav.random.length&&!busy) start(nav.random[Math.floor(Math.random()*nav.random.length)].id)};
  view('results'); window.scrollTo({top:0,behavior:'instant'}); byId('results-title').focus({preventScroll:true});
}

function showRound(data) {
  if (!data || !Array.isArray(data.matches) || data.matches.length !== data.maximum) throw new Error('Invalid run');
  run = data;
  editingStep = null;
  if (run.finished) {
    showResults(run);
    return;
  }
  const match = run.matches[run.step];
  if (!match?.teams.every(team => typeof team === 'string' && team)) throw new Error('Invalid match');
  byId('edition').textContent = `${run.title} · ${run.season}`;
  byId('stage').textContent = match.stage;
  byId('pick-count').textContent = `${run.step}/${run.maximum} picks`;
  byId('progress').max = run.maximum;
  byId('progress').value = run.step;
  paintStages(run);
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
      const line = element('p');
      line.className = 'bracket-slot';
      line.append(emblemFor(team,match,match.teams.indexOf(team),snapshot),element('span',team??'TBD'));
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
  byId('guest-preview').hidden = true;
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
  const preview=byId('guest-preview');
  preview.replaceChildren(element('h2','Explore the tournaments'),...sport.groups.map(([label,ids])=>{
    const section=element('section');section.className='guest-tournament-group';
    section.append(element('h3',label));
    const grid=element('div');grid.className='guest-tournament-grid';
    for(const id of ids) {
      const [color,icon]=tournamentStyle(id);
      const tile=element('div');tile.className='guest-tournament-tile accent-'+color;
      const title=({nba:'NBA',nhl:'NHL',shl:'SHL','world-juniors':'World Juniors'})[id]??id.split('-').map(x=>x[0].toUpperCase()+x.slice(1)).join(' ');
      tile.append(sticker(icon),element('strong',title));grid.append(tile);
    }
    section.append(grid);return section;
  }));
  preview.hidden=false;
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
  if(busy) return;
  const edition = catalog?.editions.find(e => e.id === run?.edition);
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
