import { createDiscoKeyboard } from '../shared/keyboard.js?layout=airport-read-v2';
import { createRoundTimer } from '../shared/timer.js';
import { createRoundPool } from '../shared/rounds.js';
import { normaliseAnswer } from '../shared/suggestions.js';
import { airports, continents } from './fixtures.js?layout=airport-read-v2';
import { startReadPreview } from './read-preview.js?layout=airport-runways-v3';

const preview = location.protocol === 'https:' &&
  location.hostname === 'disco-games-git-disco-20-disco8.vercel.app' &&
  location.pathname === '/play/guess-the-airport';
const production = location.origin === 'https://www.disco.games' && location.pathname === '/play/guess-the-airport';
const mode = new URLSearchParams(location.search).get('mode');

if (preview && mode === 'read') {
  startReadPreview();
} else if (production || (preview && mode !== 'simulation')) {
  import('./live-game.js?layout=airport-release-v5').then(({ startLiveGame }) => startLiveGame());
} else {
  startSimulation();
}

function startSimulation() {
  const byId = id => document.getElementById(id);
  byId('airport-mode').textContent = 'Simulated';
  const filters = byId('filters');
  const image = byId('runways');
  const completed = new Set();
  const badges = [[3, 'Ball'], [5, 'Flame'], [7, 'Star'], [10, 'Crown']];
  const inputs = new Map();
  let pool;
  let current;
  let active = false;
  let advance;
  let resultPending = false;
  let streak = 0;
  let bestStreak = 0;
  const normalize = text => normaliseAnswer(text).replace(/þ/g, 'th').replace(/ð/g, 'd').replace(/æ/g, 'ae');
  const words = text => text.split(/[\s\-()]+/).filter(Boolean);
  const names = airports.map(airport => ({ airport, aliases: airport.aliases.map(normalize) }));
  const sketches = new Map(airports.map(airport => [airport.id, drawRunways(airport.layout)]));

  const timer = createRoundTimer(byId('timer'), byId('seconds'), () => {
    if (active) finish('timeout', 'Time’s up', true);
  });
  const keyboardRoot = byId('answer-keyboard');
  const keyboard = createDiscoKeyboard(keyboardRoot, {
    placeholder: 'Airport, city or code…',
    suggestionMount: byId('airport-suggestions'),
    suggestionLimit: 50,
    hideEmptySuggestions: true,
    submitOnSuggestion: true,
    suggest(text) {
      const query = normalize(text);
      const tokens = words(query);
      if (!tokens.length) return [];
      return names.filter(({ aliases }) => aliases.some(alias => alias.startsWith(query) ||
        tokens.every(token => words(alias).some(word => word.startsWith(token)))))
        .map(({ airport }) => airport.name);
    },
    onSubmit(guess) {
      if (!active) return;
      if (timer.expired()) { finish('timeout', 'Time’s up', true); return; }
      if (current.aliases.some(alias => normalize(alias) === normalize(guess))) {
        completed.add(current.id);
        streak++;
        bestStreak = Math.max(bestStreak, streak);
        finish('correct', 'Correct');
      } else finish('wrong', 'Incorrect', true);
    },
    onSkip() {
      if (!active) return;
      if (timer.expired()) { finish('timeout', 'Time’s up', true); return; }
      streak = 0;
      pool.retry(current);
      startNext();
    }
  });
  const field = keyboardRoot.querySelector('.disco-answer');
  const result = document.createElement('span');
  result.className = 'disco-answer-result';
  result.setAttribute('role', 'status');
  field.append(result);

  function drawRunways([width, height, runways]) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#e6f0f3';
    ctx.fillRect(0, 0, width, height);
    const unit = Math.min(width, height);

    for (const [x, y, length, angle, start, end] of runways) {
      ctx.save();
      ctx.translate(x * width, y * height);
      ctx.rotate(angle * Math.PI / 180);
      const span = length * (height > width && Math.abs(angle) > 65 ? height : width);
      ctx.lineWidth = Math.max(10, unit * .048);
      ctx.strokeStyle = '#4f6170';
      ctx.beginPath();
      ctx.moveTo(-span / 2, 0);
      ctx.lineTo(span / 2, 0);
      ctx.stroke();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#fff';
      ctx.setLineDash([6, 5]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = `700 ${Math.max(14, unit * .06)}px system-ui`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = '#e6f0f3';
      ctx.lineWidth = 3;
      ctx.fillStyle = '#172831';
      for (const [position, label] of [[-span / 2, start], [span / 2, end]]) {
        ctx.save();
        ctx.translate(position, 0);
        ctx.rotate(-angle * Math.PI / 180);
        ctx.strokeText(label, 0, 0);
        ctx.fillText(label, 0, 0);
        ctx.restore();
      }
      ctx.restore();
    }
    return canvas;
  }

  function renderProgress() {
    byId('metrics').textContent = `Streak ${streak} · ${completed.size} airports found`;
    byId('progress-details').textContent = `${completed.size} / ${airports.length} airports · Best streak ${bestStreak}`;
    const earned = badges.filter(([goal]) => bestStreak >= goal).map(([, name]) => name);
    const next = badges.find(([goal]) => bestStreak < goal);
    byId('streak-badge').textContent = [
      earned.length ? `Badges: ${earned.join(', ')}` : '',
      next ? `${next[0]} in a row unlocks the ${next[1]} badge` : ''
    ].filter(Boolean).join(' · ');
    for (const [code, { count }] of inputs) {
      const group = airports.filter(airport => airport.continent === code);
      count.textContent = `${group.filter(airport => completed.has(airport.id)).length}/${group.length}`;
    }
  }

  function stop() {
    active = false;
    timer.stop();
    keyboard.setEnabled(false);
    clearTimeout(advance);
    resultPending = false;
  }

  function startNext() {
    stop();
    current = pool.next();
    image.hidden = !current;
    byId('airport-empty').hidden = Boolean(current);
    keyboard.reset();
    field.removeAttribute('data-result');
    result.textContent = '';
    renderProgress();
    if (!current) { timer.reset(); return; }
    const sketch = sketches.get(current.id);
    image.width = sketch.width;
    image.height = sketch.height;
    image.getContext('2d').drawImage(sketch, 0, 0);
    active = true;
    keyboard.setEnabled(true);
    timer.start(20);
  }

  function queueNext() {
    if (!resultPending || filters.open) return;
    clearTimeout(advance);
    advance = setTimeout(startNext, 500);
  }

  function finish(status, label, retry = false) {
    stop();
    if (retry) {
      streak = 0;
      pool.retry(current);
    }
    if (status === 'timeout') timer.reset();
    field.dataset.result = status;
    result.textContent = label;
    renderProgress();
    resultPending = true;
    queueNext();
  }

  function rebuild() {
    const selected = [...inputs].filter(([, { input }]) => input.checked).map(([code]) => code);
    pool = createRoundPool(airports.filter(a => !completed.has(a.id) && (!selected.length || selected.includes(a.continent))), { shuffle: false });
    streak = 0;
    startNext();
  }

  for (const [code, name] of continents) {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    const count = document.createElement('small');
    label.append(input, document.createTextNode(name + ' '), count);
    byId('continents').append(label);
    inputs.set(code, { input, count });
  }

  byId('open-filters').addEventListener('click', () => filters.showModal());
  byId('reset-filters').addEventListener('click', () => {
    for (const { input } of inputs.values()) input.checked = false;
  });
  byId('apply-filters').addEventListener('click', () => { filters.close(); rebuild(); });
  filters.addEventListener('close', queueNext);
  rebuild();
}
