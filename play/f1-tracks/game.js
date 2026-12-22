import { wrongAnswer, shouldShowAnswers } from '../shared/quiz-settings.js?v=5';
import { createDiscoKeyboard } from '../shared/keyboard.js?v=scrollall1';
import { guestChallenge } from '../flag-quiz/turnstile.js?v=guestfix2';
import { createTrackApi } from './live-api.js?v=tracks2';
const $ = (id) => document.getElementById(id);
const preview = location.hostname.endsWith('.vercel.app') || location.hostname === 'localhost';
const api = preview ? (await import('./preview.js?v=2')).preview : createTrackApi();
if (preview) $('question').textContent = 'Preview · Which circuit?';
const norm=x=>String(x).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[’']/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const total = 51;
let names = [], accountId, current = null, busy = false;

function suggest(value) {
  const prefix = norm(value);
  if (!prefix) return [];
  const words = prefix.split(' ');
  return names.filter(n => n.normalized.startsWith(prefix) ||
    words.every(w => n.terms.some(t => t.startsWith(w)))).map(n => n.display);
}

async function refresh() {
  if (!api.needsRefresh?.()) return;
  const user = await api.account();
  if (user?.id !== accountId) throw Error('Account changed');
  if (current && (await api.start()).round_id !== current) throw Error('Round changed');
}

function chip(text) {
  const el = document.createElement('span');
  el.className = 'revealed';
  el.textContent = text;
  return el;
}
const keyboard = createDiscoKeyboard($('keyboard'), {
  suggest,
  onSubmit: value => finish(names.find(n => n.display === value)?.label ?? value),
  onSkip: () => finish(null),
  submitOnSuggestion: true,
  suggestionLimit: 3,
  scrollAllSuggestions: true,
  hideEmptySuggestions: true,
  suggestionMount: $('suggestion-mount'),
  placeholder: 'Circuit name…',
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
async function begin() {
  lock(true);
  current = null;
  try {
    await refresh();
    const data = await api.start();
    metrics(data);
    if (data.done) {
      gate('All circuits found!', '51 / 51 found', { retry: false, profile: false });
      return;
    }
    const diagram = $('diagram');
    diagram.src = data.image;
    await diagram.decode();
    $('hints').replaceChildren(
      chip(data.is_current ? 'Current F1' : 'Historical'),
      chip((data.metres / 1000).toFixed(3) + ' km'),
      chip(data.corners + ' corners'),
      chip('First GP ' + data.first_gp),
    );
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
  if (!answer) throw Error('Missing circuit');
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
  $('result-track').src = $('diagram').src;
  $('facts').replaceChildren(
    chip(data.country),
    ...Array.from($('hints').children, el => el.cloneNode(true)),
    chip('F1 at this venue · ' + data.years),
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
    await refresh();
    const data = await api.guess(current, value);
    metrics(data);
    if (!['correct', 'wrong', 'skip'].includes(data.status))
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
      gate('F1 Tracks', 'Sign in or play as a guest.', { guest: true, retry: false });
      return;
    }
    // The shared guest link polls for new cookies. Reserve its row before the first question.
    if (user.is_anonymous) {
      const link = document.querySelector('.game-header .disco-guest-google');
      if (link) {
        link.hidden = false;
        link.parentElement.classList.add('has-guest-google');
      }
    }
    accountId = user.id;
    const data = await api.names();
    if (!Array.isArray(data) || data.length !== total ||
        !data.every(n => typeof n.label === 'string' && typeof n.search === 'string'))
      throw Error('Track catalog unavailable');
    names = data
      .map((n) => ({ ...n, normalized: norm(n.label), terms: norm(n.search).split(" "), display: n.label + " · " + n.country }))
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
