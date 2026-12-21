import { wrongAnswer, shouldShowAnswers } from '../shared/quiz-settings.js?v=5';
import { createDiscoKeyboard } from '../shared/keyboard.js?v=scrollall1';
import { guestChallenge } from '../flag-quiz/turnstile.js?v=guestfix2';
import { createKitsApi } from './live-api.js?v=kits2';
const $ = (id) => document.getElementById(id);
const live = location.origin === 'https://www.disco.games';
const api = live ? createKitsApi() : (await import('./preview.js?v=1')).preview;
if (!live) $('question').textContent = 'Preview · Which club?';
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
  busy = false,
  league = null,
  club = null;
const labels = { home: 'Home', away: 'Away', third: 'Third' };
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
  placeholder: 'Club name…',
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
    data.completed > names.length ||
    data.current_streak > data.best_streak
  )
    throw Error('Invalid progress');
  $('metrics').textContent = data.completed + ' / ' + names.length;
  $('stadium-progress').max = names.length;
  $('stadium-progress').value = data.completed;
  $('stadium-streak').hidden = false;
  $('stadium-streak-text').textContent = data.current_streak + ' in a row';
}
function gate(title, message, { guest = false, retry = true, profile = true } = {}) {
  current = null;
  keyboard.reset();
  $('kits').hidden = true;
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
function missing(kind) {
  const f = document.createElement('figure'),
    note = document.createElement('span'),
    caption = document.createElement('figcaption');
  note.textContent = 'Not available';
  caption.textContent = labels[kind];
  f.append(note, caption);
  return f;
}
// The current 300 × 405 exports include a separator across rows 174–176.
// Match its grey edges before replacing those rows in the display copy only.
function renderSource(im) {
  if (im.naturalWidth !== 300 || im.naturalHeight !== 405 || !im.src.startsWith('data:image/webp;')) return;
  const canvas = document.createElement('canvas');
  canvas.width = 300;
  canvas.height = 405;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.drawImage(im, 0, 0);
  const strip = ctx.getImageData(0, 174, 300, 3).data;
  if (
    ![0, 299, 300, 599, 600, 899].every((i) => {
      const [r, g, b] = strip.subarray(i * 4, i * 4 + 3);
      return r > 175 && r < 249 && Math.abs(r - g) < 6 && Math.abs(r - b) < 6;
    })
  )
    return;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(im, 0, 173, 300, 1, 0, 174, 300, 2);
  ctx.drawImage(im, 0, 177, 300, 1, 0, 176, 300, 1);
  im.src = canvas.toDataURL();
}
async function prepareKit(k) {
  const f = document.createElement('figure'),
    im = new Image(),
    caption = document.createElement('figcaption');
  im.alt = labels[k.kind] + ' kit';
  caption.textContent = labels[k.kind];
  im.src = k.src;
  await im.decode();
  renderSource(im);
  await im.decode();
  f.append(im, caption);
  return f;
}
async function begin() {
  lock(true);
  try {
    const data = await api.start(league, club);
    metrics(data);
    if (data.done) {
      gate(
        !live ? 'Preview complete!' : club || league ? 'Selection complete!' : 'All clubs found!',
        club || league ? 'Choose another filter in Settings.' : '',
        { retry: false, profile: false },
      );
      return;
    }
    const nodes = await Promise.all(
      Object.keys(labels).map((kind) => {
        const image = data.kits.find((k) => k.kind === kind);
        return image ? prepareKit(image) : missing(kind);
      }),
    );
    $('kits').replaceChildren(...nodes);
    $('kits').hidden = false;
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
  if (!answer) throw Error('Missing club');
  sheet.dataset.result = correct ? 'correct' : 'wrong';
  $('mark').textContent = correct ? '✓' : '×';
  $('points').hidden = data.status !== 'correct';
  $('stadium-result-title').textContent = correct ? 'Correct!' : 'Not quite.';
  $('stadium-result-streak').textContent =
    (correct ? data.current_streak + ' in a row' : 'Streak reset') +
    ' · ' +
    data.completed +
    ' / ' +
    names.length +
    ' clubs';
  $('stadium-result-guess').hidden = correct;
  $('stadium-result-guess').textContent = correct ? '' : 'You guessed ' + value;
  $('stadium-result-answer').textContent = answer;
  $('result-kits').replaceChildren(...Array.from($('kits').children, (n) => n.cloneNode(true)));
  $('facts').replaceChildren(
    ...[data.league, data.country].filter(Boolean).map((text) => {
      const chip = document.createElement('span');
      chip.textContent = text;
      return chip;
    }),
  );
  $('venue').textContent = data.stadium || '';
  $('ground').hidden = !data.stadium;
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
      $('feedback').textContent = 'Not quite.';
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
function clubs(selected) {
  const items = names.filter((n) => !selected || n.league === selected);
  $('clubs').replaceChildren(new Option('All clubs', ''), ...items.map((n) => new Option(n.label, n.label)));
  if (items.some((n) => n.label === club)) $('clubs').value = club;
}
$('open-filters').onclick = () => {
  const list = $('leagues');
  list.querySelectorAll('label').forEach((n) => n.remove());
  for (const name of ['', ...Array.from(new Set(names.map((n) => n.league).filter(Boolean))).sort()]) {
    const label = document.createElement('label'),
      radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'league';
    radio.value = name;
    radio.checked = name === (league || '');
    radio.onchange = () => clubs(name);
    label.append(radio, name || 'All leagues');
    list.append(label);
  }
  clubs(league);
  filters.showModal();
};
$('reset-filters').onclick = () => {
  $('leagues').querySelector('input').checked = true;
  clubs(null);
  $('clubs').value = '';
};
$('apply-filters').onclick = () => {
  league = $('leagues').querySelector('input:checked').value || null;
  club = $('clubs').value || null;
  filters.close();
  if (names.length) void begin();
};
filters.addEventListener('close', () => {
  if (current && !busy) field.focus({ preventScroll: true });
});
async function connect() {
  if (busy) return;
  lock(true);
  try {
    const user = await api.account();
    if (!user) {
      gate('Football Kits', 'Sign in or play as a guest.', { guest: true, retry: false });
      return;
    }
    const data = await api.names();
    if (!Array.isArray(data) || !data.length) throw Error('Club catalog unavailable');
    names = data
      .map((n) => ({ ...n, search: [n.label, ...n.aliases].map(normal) }))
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
