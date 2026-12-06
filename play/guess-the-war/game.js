import { createDiscoKeyboard } from '../shared/keyboard.js';
import { createRoundTimer } from '../shared/timer.js';
import { createSuggestions } from '../shared/suggestions.js';
import { guestChallenge } from '../flag-quiz/turnstile.js';
import { createWarApi, production, preview } from './live-api.js';

const byId = id => document.getElementById(id);
const stage = byId('belligerents');
const api = createWarApi();
let current = null, active = false, busy = false, advance;
let suggest = () => [];
let accountId = null;
const workspace = document.querySelector('.war-workspace');
const suggestionMount = byId('war-suggestions');
let sideLayouts = [];
let layoutFrame = 0;
function layoutSides() {
  const available = parseFloat(getComputedStyle(workspace).gridTemplateRows);
  const header = document.querySelector('.war-stage-header');
  if (!Number.isFinite(available) || !header) return;
  const budget = Math.max(0, available - header.getBoundingClientRect().height - 2);
  for (const layout of sideLayouts) layout(budget);
}
function scheduleLayout() {
  cancelAnimationFrame(layoutFrame);
  layoutFrame = requestAnimationFrame(layoutSides);
}
const resizeObserver = new ResizeObserver(scheduleLayout);
resizeObserver.observe(workspace);
resizeObserver.observe(suggestionMount);

const timer = createRoundTimer(byId('timer'), byId('seconds'), () => {
  if (active && current?.untimed !== true) void submit(null);
});
const keyboard = createDiscoKeyboard(byId('answer-keyboard'), {
  placeholder: 'War name…',
  suggestionMount: byId('war-suggestions'),
  suggestionLimit: 50,
  hideEmptySuggestions: true,
  submitOnSuggestion: true,
  suggest: text => suggest(text),
  onSubmit: guess => { if (active) void submit(guess); },
  onSkip: () => { if (active) void submit(null); }
});
const field = byId('answer-keyboard').querySelector('.disco-answer');
const result = document.createElement('span');
result.className = 'disco-answer-result';
result.setAttribute('role', 'status');
field.append(result);
function renderSides(sides) {
  sideLayouts = [];
  stage.replaceChildren();
  byId('side-hint').textContent = sides.length > 2
    ? sides.length + ' sides · swipe to see all' : '';
  sides.forEach((side, index) => {
    const column = document.createElement('section');
    column.className = 'war-side';
    column.setAttribute('aria-label', 'Side ' + (index + 1));
    const list = document.createElement('ul');
    list.className = 'war-parties';
    list.id = 'war-side-' + index;
    list.tabIndex = 0;
    const more = document.createElement('button');
    more.type = 'button';
    more.className = 'war-more';
    more.setAttribute('aria-controls', list.id);
    let expanded = false;
    let lastBudget = 0;

    const entries = side.map(entry => {
      const group = document.createElement('li');
      group.className = 'war-entry';
      if (entry.note) {
        const note = document.createElement('div');
        note.className = 'war-note';
        note.textContent = entry.note;
        group.append(note);
      }
      const item = document.createElement('div');
      item.className = 'war-party' + (entry.sub ? ' sub' : '');
      if (entry.flag && !/[\\/]/.test(entry.flag) && /\.(svg|png|gif|jpe?g|webp)$/i.test(entry.flag)) {
        const image = document.createElement('img');
        image.className = 'war-flag';
        image.alt = '';
        image.src = '/play/guess-the-war/flags/' + encodeURIComponent(entry.flag);
        image.addEventListener('error', () => { image.remove(); scheduleLayout(); }, { once: true });
        item.append(image);
      }
      const name = document.createElement('span');
      name.className = 'war-party-name';
      name.textContent = entry.name;
      item.append(name);
      group.append(item);
      return group;
    });
    list.append(...entries);

    function fit(budget) {
      lastBudget = budget;
      const scroll = list.scrollTop;
      for (const entry of entries) entry.hidden = false;
      more.hidden = false;
      const style = getComputedStyle(list);
      const padding = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
      const heights = entries.map(entry => entry.getBoundingClientRect().height);
      const total = heights.reduce((sum, height) => sum + height, padding);
      const needsMore = total > budget + 0.5;
      if (!needsMore) expanded = false;
      more.hidden = !needsMore;
      let visible = entries.length;
      if (needsMore && !expanded) {
        const buttonStyle = getComputedStyle(more);
        const buttonHeight = more.getBoundingClientRect().height +
          parseFloat(buttonStyle.marginTop) + parseFloat(buttonStyle.marginBottom);
        let used = padding;
        visible = 0;
        for (const height of heights) {
          if (used + height > budget - buttonHeight) break;
          used += height;
          visible++;
        }
        // Keep at least one entry accessible on exceptionally short viewports.
        visible = Math.max(1, visible);
        for (let i = visible; i < entries.length; i++) entries[i].hidden = true;
      }
      more.textContent = expanded ? 'See less' : 'See more (+' + (entries.length - visible) + ')';
      more.setAttribute('aria-expanded', String(expanded));
      list.scrollTop = expanded ? scroll : 0;
    }

    more.addEventListener('click', event => {
      expanded = !expanded;
      list.scrollTop = 0;
      fit(lastBudget);
      if (event.detail > 0) more.blur();
    });
    column.append(list, more);
    stage.append(column);
    sideLayouts.push(fit);
  });
  stage.scrollLeft = 0;
  layoutSides();
  scheduleLayout();
}


function updateMetrics(data) {
  if (!data || !['completed','total','current_streak','best_streak'].every(k => Number.isSafeInteger(data[k]) && data[k] >= 0)) throw new Error('Invalid progress');
  byId('metrics').textContent = 'Streak ' + data.current_streak + ' · ' + data.completed + ' / ' + data.total + ' wars · Best ' + data.best_streak;
}
function stop() {
  active = false;
  clearTimeout(advance);
  timer.stop();
  keyboard.setEnabled(false);
}
function gate(message, {profile = false, guest = false, retry = false} = {}) {
  stop();
  current = null;
  timer.reset();
  byId('timer').hidden = byId('seconds').hidden = true;
  keyboard.reset();
  field.removeAttribute('data-result');
  result.textContent = '';
  byId('round-answer').textContent = '';
  byId('metrics').textContent = '';
  byId('war-notice').textContent = '';
  renderSides([]);
  stage.hidden = true;
  byId('empty').hidden = false;
  byId('war-message').textContent = message;
  byId('war-profile').hidden = !profile;
  byId('war-guest').hidden = !guest;
  byId('restart').hidden = !retry;
}
function fail(error) {
  if (error?.closed) gate('Guess the War is not open yet.', {retry:true});
  else gate('Could not connect or your session changed. Try again.', {profile:true,retry:true});
}
async function startNext() {
  stop();
  current = null;
  keyboard.reset();
  field.removeAttribute('data-result');
  result.textContent = '';
  byId('round-answer').textContent = '';
  if (api.needsRefresh()) {
    const user = await api.account();
    if (!user || user.id !== accountId) throw new Error('Account changed');
  }
  const data = await api.start();
  if (data.done === true) {
    gate('All wars completed!');
    updateMetrics(await api.progress());
    return;
  }
  const untimed = data.untimed === true;
  const remaining = untimed ? null : (Date.parse(data.deadline) - Date.parse(data.server_now)) / 1000;
  if ((!untimed && (!Number.isFinite(remaining) || remaining < 0 || remaining > 20.1)) ||
      data.sides.length < 2 || data.sides.length > 4 ||
      !data.sides.every(side => Array.isArray(side) && side.every(entry => entry && typeof entry.name === 'string'))) throw new Error('Invalid round');
  current = data;
  byId('timer').hidden = byId('seconds').hidden = untimed;
  stage.hidden = false;
  byId('empty').hidden = true;
  byId('war-notice').textContent = '';
  byId('restart').hidden = true;
  renderSides(data.sides);
  active = true;
  keyboard.setEnabled(true);
  // Retain compatibility with the timed backend until the migration is applied.
  if (!untimed) {
    if (remaining > 0) timer.start(remaining);
    else void submit(null);
  }
}
async function submit(guess) {
  if (!active || !current) return;
  const round = current.round_id;
  const untimed = current.untimed === true;
  const timedOut = !untimed && timer.expired();
  stop();
  try {
    // An untimed question may remain open longer than the access token.
    if (untimed && api.needsRefresh()) {
      const user = await api.account();
      if (!user || user.id !== accountId) throw new Error('Account changed');
      const resumed = await api.start();
      if (resumed.round_id !== round || resumed.untimed !== true) throw new Error('Round changed');
    }
    const data = await api.guess(round, timedOut ? null : guess);
    if (!['correct','wrong','skip','timeout'].includes(data?.status)) throw new Error('Invalid response');
    updateMetrics(data.progress);
    const labels = {correct:'Correct',wrong:'Incorrect',skip:'',timeout:'Time’s up'};
    field.dataset.result = data.status;
    result.textContent = labels[data.status];
    byId('round-answer').textContent = typeof data.title === 'string' ? data.title : '';
    if (data.status === 'timeout') timer.reset();
    advance = setTimeout(() => { startNext().catch(fail); }, data.status === 'skip' ? 0 : 500);
  } catch (error) {
    // Never replay a possibly committed guess. A retry reloads server progress.
    fail(error);
  }
}
async function enter() {
  if (busy) return;
  busy = true;
  gate('Connecting…');
  try {
    if (!production && !preview) {
      gate('Open the Guess the War branch preview to play.');
      return;
    }
    const user = await api.account();
    if (!user) {
      gate(preview ? 'Sign in with Google in Profile to test the game.' : 'Sign in or play as guest.', {profile:true,guest:production});
      return;
    }
    accountId = user.id;
    const [names, progress] = await Promise.all([api.names(),api.progress()]);
    if (!Array.isArray(names) || !names.every(name => typeof name === 'string')) throw new Error('Invalid names');
    suggest = createSuggestions(names);
    updateMetrics(progress);
    await startNext();
  } catch (error) { fail(error); }
  finally { busy = false; }
}
byId('restart').addEventListener('click', enter);
byId('cancel-guest').addEventListener('click', () => byId('guest-check').close());
byId('war-guest').addEventListener('click', async () => {
  if (!production || busy) return;
  busy = true;
  byId('war-guest').disabled = true;
  try {
    const token = await guestChallenge(byId('guest-check'), byId('war-turnstile'));
    await api.createGuest(token);
  } catch {
    gate('Guest verification did not finish. Try again.', {profile:true,guest:true});
    return;
  } finally { busy = false; byId('war-guest').disabled = false; }
  void enter();
});
byId('war-mode').textContent = production ? 'Online' : 'Preview';
addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
void enter();
