import { wrongAnswer, shouldShowAnswers } from '../shared/quiz-settings.js?v=5';
import { createDiscoKeyboard } from '../shared/keyboard.js?v=scrollall1';
import { guestChallenge } from '../flag-quiz/turnstile.js?v=guestfix2';
import { createBallparkApi } from './live-api.js?v=parks3';
const $ = (id) => document.getElementById(id);
const preview = location.hostname.endsWith('.vercel.app') || location.hostname === 'localhost';
const api = preview ? (await import('./preview.js?v=1')).preview : createBallparkApi();
if (preview) $('question').textContent = 'Preview · Which park?';
const normal = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/ı/g, 'i')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]/g, '');
let names = [],
  current = null,
  busy = false;
const total = 30;
function suggest(value) {
  const q = normal(value);
  return q ? names.filter((e) => e.search.some((n) => n.includes(q))).map((e) => e.label) : [];
}
const keyboard = createDiscoKeyboard($('keyboard'), {
  suggest,
  onSubmit: (value) => finish(value),
  onSkip: () => finish(null),
  submitOnSuggestion: true,
  suggestionLimit: 3,
  scrollAllSuggestions: true,
  hideEmptySuggestions: true,
  suggestionMount: $('suggestion-mount'),
  placeholder: 'Ballpark or team…',
});
const field = $('keyboard').querySelector('.disco-answer');
field.tabIndex = -1;
const skip = document.createElement('button');
skip.type = 'button';
skip.className = 'stadium-skip';
skip.textContent = 'Skip';
skip.onclick = () => finish(null);
field.append(skip);
function lock(value) {
  busy = value;
  keyboard.setEnabled(!busy && !!current);
  skip.disabled = busy || !current;
  $('open-filters').disabled = busy;
}
function metrics(data) {
  if (
    !['current_streak', 'completed', 'best_streak'].every(
      (k) => Number.isSafeInteger(data[k]) && data[k] >= 0,
    ) ||
    data.total !== total || data.completed > total ||
    data.current_streak > data.best_streak
  )
    throw Error('Invalid progress');
  $('metrics').textContent = data.completed + ' / ' + total + ' found';
  $('stadium-progress').max = total;
  $('stadium-progress').value = data.completed;
  $('stadium-streak').hidden = false;
  $('stadium-streak-text').textContent = data.current_streak + ' in a row';
}
function gate(title, message, { guest = false, retry = true, profile = true } = {}) {
  current = null;
  keyboard.reset();
  $('park').hidden = true;
  $('gate').hidden = false;
  $('gate-title').textContent = title;
  $('gate-text').textContent = message;
  $('guest').hidden = !guest;
  $('retry').hidden = !retry;
  $('profile-link').hidden = !profile;
}
function fail() {
  gate(
    'Could not connect',
    'Check your connection and try again. Your saved progress stays on your account.',
  );
}
const hints = { city: '+ City', opened: '+ Opened' };
for (const [key, label] of Object.entries(hints)) {
  const button = $(key);
  button.onclick = async () => {
    if (!current || busy || button.disabled) return;
    field.focus({ preventScroll: true });
    const round = current;
    button.disabled = true;
    try {
      const value = await api.hint(round, key);
      if (round !== current || busy) return;
      button.textContent = value;
      button.classList.add('revealed');
    } catch {
      if (round !== current) return;
      button.disabled = false;
      button.textContent = label;
    }
  };
}
async function begin() {
  lock(true);
  current = null;
  try {
    const data = await api.start();
    metrics(data);
    if (data.done) {
      gate('All ballparks found!', '30 / 30 found', { retry: false, profile: false });
      return;
    }
    const diagram = $('diagram');
    diagram.src = data.image;
    diagram.alt = 'Field distances from left to right in feet: ' + data.distances.map(d => d.ft).join(', ') +
      '. Center field: ' + data.center + ' ft.';
    await diagram.decode();
    // Position the labels independently so they stay readable on short screens.
    $('distances').replaceChildren(...data.distances.map(({ ft, x, y, center }) => {
      const label = document.createElement('span');
      label.textContent = ft + ' ft';
      label.classList.toggle('center', center === true);
      label.style.setProperty('--x', (x - 125) / 2.5);
      label.style.setProperty('--y', (y - 125) / 2.5);
      return label;
    }));
    $('league').textContent = data.league;
    for (const [key, label] of Object.entries(hints)) {
      $(key).classList.remove('revealed');
      $(key).disabled = false;
      $(key).textContent = label;
    }
    $('park').hidden = false;
    $('gate').hidden = true;
    current = data.round_id;
    keyboard.reset();
    field.focus({ preventScroll: true });
  } catch {
    fail();
  } finally {
    lock(false);
  }
}
const sheet = $('stadium-result');
sheet.addEventListener('cancel', (e) => e.preventDefault());
$('stadium-next').onclick = () => sheet.close();
function result(data, value) {
  const correct = data.status !== 'wrong';
  const answer = correct ? data.answer : wrongAnswer(data);
  if (!answer) throw Error('Missing ballpark');
  sheet.dataset.result = correct ? 'correct' : 'wrong';
  $('mark').textContent = correct ? '✓' : '×';
  $('points').textContent = data.status === 'correct' ? '+1' : '+0';
  $('stadium-result-title').textContent = correct ? 'Correct' : 'Incorrect';
  $('stadium-result-streak').textContent =
    (correct ? data.current_streak + ' in a row' : 'Streak reset') +
    ' · ' +
    data.completed +
    ' / ' +
    total +
    ' found';
  $('stadium-result-guess').hidden = correct;
  $('stadium-result-guess').textContent = correct ? '' : 'You guessed ' + value;
  $('stadium-result-answer').textContent = answer;
  $('team').textContent = data.team;
  $('facts').replaceChildren(
    ...[data.city, 'Capacity ' + data.capacity_label, 'Opened ' + data.opened].filter(Boolean).map((text) => {
      const chip = document.createElement('span');
      chip.textContent = text;
      return chip;
    }),
  );
  return new Promise((resolve) => {
    sheet.addEventListener('close', resolve, { once: true });
    sheet.showModal();
    sheet.scrollTop = 0;
  });
}
async function finish(value) {
  if (busy || !current || filters.open) return;
  lock(true);
  try {
    const data = await api.guess(current, value);
    metrics(data);
    if (!['correct', 'already_completed', 'wrong', 'skip'].includes(data.status))
      throw Error('Invalid result');
    if (data.status === 'wrong' && !shouldShowAnswers()) {
      $('feedback').textContent = 'Incorrect';
      await new Promise((resolve) => setTimeout(resolve, 500));
      $('feedback').textContent = '';
    } else if (data.status !== 'skip') await result(data, value);
    await begin();
  } catch {
    fail();
    lock(false);
  }
}
const filters = $('filters');
$('open-filters').onclick = () => filters.showModal();
filters.addEventListener('close', () => {
  if (current && !busy) field.focus({ preventScroll: true });
});
async function connect() {
  if (busy) return;
  lock(true);
  try {
    const user = await api.account();
    if (!user) {
      gate('MLB Ballparks', 'Sign in or play as a guest.', { guest: true, retry: false });
      return;
    }
    // The shared guest link polls for new cookies. Reserve its row before the first pitch.
    if (user.is_anonymous) {
      const link = document.querySelector('.game-header .disco-guest-google');
      if (link) {
        link.hidden = false;
        link.parentElement.classList.add('has-guest-google');
      }
    }
    const data = await api.names();
    if (!Array.isArray(data) || data.length !== total * 2 ||
        !data.every(n => typeof n.label === 'string' && typeof n.search === 'string'))
      throw Error('Ballpark catalog unavailable');
    names = data
      .map((n) => ({ ...n, search: [n.label, n.search].map(normal) }))
      .sort((a, b) => a.label.localeCompare(b.label, 'en', { sensitivity: 'base' }));
    await begin();
  } catch {
    fail();
  } finally {
    lock(false);
  }
}
$('retry').addEventListener('click', connect);
$('guest').addEventListener('click', async () => {
  if (busy) return;
  $('guest').disabled = true;
  try {
    const token = await guestChallenge($('guest-check'), $('guest-turnstile-widget'));
    if (!token) return;
    await api.createGuest(token);
    await connect();
  } catch {
    fail();
  } finally {
    $('guest').disabled = false;
  }
});
$('cancel-guest').addEventListener('click', () => $('guest-check').close());
void connect();
