import { createDiscoKeyboard } from '../shared/keyboard.js';
import { createRoundTimer } from '../shared/timer.js';
import { createRoundPool } from '../shared/rounds.js';
import { createSuggestions, normaliseAnswer } from '../shared/suggestions.js';

// Synthetic fixtures for layout only. No imported war titles, answers, or
// question-to-answer mapping from the production dataset are used here.
const party = (name, flag = null, sub = false, note = '') => ({ name, flag, sub, note });
const france = party('France', 'flag-of-france.svg');
const britain = party('United Kingdom', 'flag-of-the-united-kingdom.svg');
const sweden = party('Sweden', 'flag-of-sweden.svg');
const norway = party('Norway', 'flag-of-norway.svg');
const finland = party('Finland', 'flag-of-finland.svg');
const germany = party('Germany', 'flag-of-germany.svg');
const italy = party('Italy', 'flag-of-italy.svg');
const spain = party('Spain', 'flag-of-spain.svg');
const portugal = party('Portugal', 'flag-of-portugal-official.svg');
const poland = party('Poland', 'flag-of-poland.svg');
const fixtures = [
  { title: 'Sample Conflict Alpha', sides: [
    [france, britain, party('Northern alliance', null, false, 'Supported by'), sweden, norway,
      finland, party('Regional volunteers with a longer name', null, true), party('Other local forces', null, true)],
    [germany, italy, spain, portugal, poland, party('Regional forces', null, true, 'Other participants'),
      party('Local volunteers', null, true)]
  ] },
  { title: 'Sample Conflict Beta', sides: [[sweden, norway], [spain, portugal]] },
  { title: 'Sample Conflict Gamma', sides: [[finland, poland], [france, italy], [britain, germany]] },
  { title: 'Sample Conflict Delta', sides: [[spain], [norway, sweden], [portugal], [italy, party('Other forces', null, true)]] }
];
const byId = id => document.getElementById(id);
const stage = byId('belligerents');
const completed = new Set();
const firstCount = 5;
let pool, current, active = false, advance, streak = 0;
const suggest = createSuggestions(fixtures.map(item => item.title));
const timer = createRoundTimer(byId('timer'), byId('seconds'), () => {
  if (active) finish('timeout', 'Time’s up', true);
});
const keyboard = createDiscoKeyboard(byId('answer-keyboard'), {
  placeholder: 'War name…',
  suggestionMount: byId('war-suggestions'),
  suggestionLimit: 50,
  hideEmptySuggestions: true,
  submitOnSuggestion: true,
  suggest,
  onSubmit(guess) {
    if (!active) return;
    if (timer.expired()) { finish('timeout', 'Time’s up', true); return; }
    const correct = normaliseAnswer(guess) === normaliseAnswer(current.title);
    if (correct) {
      completed.add(current.title);
      streak++;
    }
    finish(correct ? 'correct' : 'wrong', correct ? 'Correct' : 'Incorrect', !correct);
  },
  onSkip() {
    if (!active) return;
    if (timer.expired()) { finish('timeout', 'Time’s up', true); return; }
    streak = 0;
    pool.retry(current);
    startNext();
  }
});
const field = byId('answer-keyboard').querySelector('.disco-answer');
const result = document.createElement('span');
result.className = 'disco-answer-result';
result.setAttribute('role', 'status');
field.append(result);

function renderSides(sides) {
  stage.replaceChildren();
  stage.scrollLeft = 0;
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

    function draw() {
      list.replaceChildren();
      for (const entry of (expanded ? side : side.slice(0, firstCount))) {
        if (entry.note) {
          const note = document.createElement('li');
          note.className = 'war-note';
          note.textContent = entry.note;
          list.append(note);
        }
        const item = document.createElement('li');
        item.className = 'war-party' + (entry.sub ? ' sub' : '');
        if (entry.flag && !/[\\/]/.test(entry.flag) && /\.(svg|png|gif|jpe?g|webp)$/i.test(entry.flag)) {
          const image = document.createElement('img');
          image.className = 'war-flag';
          image.alt = '';
          image.src = '/play/guess-the-war/flags/' + encodeURIComponent(entry.flag);
          image.addEventListener('error', () => image.remove(), { once: true });
          item.append(image);
        }
        const name = document.createElement('span');
        name.className = 'war-party-name';
        name.textContent = entry.name;
        item.append(name);
        list.append(item);
      }
      more.hidden = side.length <= firstCount;
      more.textContent = expanded ? 'See less' : 'See more (+' + (side.length - firstCount) + ')';
      more.setAttribute('aria-expanded', String(expanded));
      list.scrollTop = 0;
    }

    more.addEventListener('click', event => {
      expanded = !expanded;
      draw();
      if (event.detail > 0) more.blur();
    });
    column.append(list, more);
    stage.append(column);
    draw();
  });
}

function updateMetrics() {
  byId('metrics').textContent = 'Streak ' + streak + ' · ' + completed.size + ' / ' + fixtures.length + ' samples';
}
function stop() {
  active = false;
  clearTimeout(advance);
  timer.stop();
  keyboard.setEnabled(false);
}
function startNext() {
  stop();
  current = pool.next();
  keyboard.reset();
  field.removeAttribute('data-result');
  result.textContent = '';
  byId('round-answer').textContent = '';
  updateMetrics();
  stage.hidden = !current;
  byId('empty').hidden = Boolean(current);
  renderSides(current ? current.sides : []);
  if (!current) { timer.reset(); return; }
  active = true;
  keyboard.setEnabled(true);
  timer.start(20);
}
function finish(status, label, retry) {
  stop();
  if (retry) {
    streak = 0;
    pool.retry(current);
  }
  if (status === 'timeout') timer.reset();
  field.dataset.result = status;
  result.textContent = label;
  byId('round-answer').textContent = current.title;
  updateMetrics();
  advance = setTimeout(startNext, 500);
}
function restart() {
  completed.clear();
  streak = 0;
  pool = createRoundPool(fixtures, { shuffle: false });
  startNext();
}
byId('restart').addEventListener('click', restart);
restart();
