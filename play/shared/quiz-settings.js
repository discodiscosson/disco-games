// Per-game preference. Only a submitted, wrong answer may reveal the server's facit.
const inverted = Boolean(document.querySelector?.('[data-hide-answers-setting="true"]'));
const key = (inverted ? 'disco.quiz.hideAnswers.' : 'disco.quiz.showAnswers.') + (({ '/play/airports': 'guess-the-airport', '/play/flags': 'flag-quiz', '/play/careers': 'guess-the-career' })[location.pathname] ?? location.pathname.replace(/\/$/, '').split('/').pop());
let showAnswers = inverted || Boolean(document.querySelector?.('[data-show-answers-default="true"]'));
try { const stored = localStorage.getItem(key); if (stored != null) showAnswers = inverted ? stored !== 'true' : stored === 'true'; } catch {}
export function revealedAnswer(status, ...names) {
  if (status !== 'wrong' || !showAnswers) return '';
  return names.find(name => typeof name === 'string' && name.trim())?.trim() || '';
}
export function wrongAnswer(response) {
  if (!response) return '';
  return revealedAnswer(response.status, response.correct_name, response.display_name, response.correct_answer, response.answer, response.title);
}
function initSettings() {
  const toggle = document.getElementById('quiz-show-answers');
  if (!toggle) return;
  const filters = document.getElementById('filters');
  const dialog = filters || document.getElementById('quiz-settings');
  const trigger = document.getElementById(filters ? 'open-filters' : 'open-settings');
  const apply = document.getElementById(filters ? 'apply-filters' : 'close-settings');
  const cancel = document.getElementById('cancel-settings');
  const disclosure = document.getElementById('quiz-filter-disclosure');
  const note = document.getElementById('filter-note');
  if (!dialog || !trigger || !apply || !cancel) return;
  toggle.checked = inverted ? !showAnswers : showAnswers;
  let before = null;
  const selection = () => [...dialog.querySelectorAll('input:not(#quiz-show-answers), select')]
    .map(input => ({ input, value: input.value, checked: input.checked, indeterminate: input.indeterminate }));
  const signature = items => JSON.stringify(items.map(({value,checked,indeterminate}) => [value,checked,indeterminate]));
  function begin() {
    toggle.checked = inverted ? !showAnswers : showAnswers;
    if (disclosure) disclosure.open = false;
    before = { items: selection(), note: note?.textContent };
  }
  function discard() {
    if (before) {
      for (const {input,value,checked,indeterminate} of before.items) {
        input.value = value;
        if (typeof checked === 'boolean') input.checked = checked;
        if (typeof indeterminate === 'boolean') input.indeterminate = indeterminate;
      }
      if (note) note.textContent = before.note;
    }
    toggle.checked = inverted ? !showAnswers : showAnswers;
    if (disclosure) disclosure.open = false;
    before = null;
  }
  function cancelChanges() {
    discard();
    dialog.close();
  }
  if (!filters) trigger.addEventListener('click', () => dialog.showModal());
  // Run after the game's own handler has populated its filter inputs.
  document.addEventListener('click', event => {
    if (trigger.contains(event.target) && dialog.open) begin();
  });
  cancel.addEventListener('click', cancelChanges);
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    cancelChanges();
  });
  apply.addEventListener('click', event => {
    const changed = before === null || signature(before.items) !== signature(selection());
    showAnswers = inverted ? !toggle.checked : toggle.checked;
    try { localStorage.setItem(key, String(toggle.checked)); } catch {}
    before = null;
    // Keep existing game Apply handlers for changed filters only.
    if (!filters || !changed) {
      event.stopImmediatePropagation();
      dialog.close();
    }
  }, true);
  dialog.addEventListener('close', () => {
    if (!dialog.open) discard();
  });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initSettings, {once:true});
else initSettings();

export function shouldShowAnswers() { return showAnswers; }
