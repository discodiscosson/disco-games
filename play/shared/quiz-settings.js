// Per-game preference. Only a submitted, wrong answer may reveal the server's facit.
const key = 'disco.quiz.showAnswers.' + location.pathname.replace(/\/$/, '').split('/').pop();
let showAnswers = false;
try { showAnswers = localStorage.getItem(key) === 'true'; } catch {}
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
  toggle.checked = showAnswers;
  toggle.addEventListener('change', () => {
    showAnswers = toggle.checked;
    try { localStorage.setItem(key, String(showAnswers)); } catch {}
  });
  const dialog = document.getElementById('quiz-settings');
  if (dialog) {
    document.getElementById('open-settings').addEventListener('click', () => dialog.showModal());
    document.getElementById('close-settings').addEventListener('click', () => dialog.close());
  } else {
    // Existing filters retain their handlers. Applying only the answer preference
    // should not discard the current question or rebuild the filtered deck.
    const filters = document.getElementById('filters');
    const trigger = document.getElementById('open-filters');
    const apply = document.getElementById('apply-filters');
    if (!filters || !trigger || !apply) return;
    const selection = () => JSON.stringify([...filters.querySelectorAll('input:not(#quiz-show-answers), select')]
      .map(input => [input.type, input.value, input.checked]));
    const disclosure = document.getElementById('quiz-filter-disclosure');
    let before = null;
    document.addEventListener('click', event => {
      if (trigger.contains(event.target) && filters.open) {
        if (disclosure) disclosure.open = false;
        before = selection();
      }
    });
    apply.addEventListener('click', event => {
      if (before !== null && before === selection()) {
        event.stopImmediatePropagation();
        filters.close();
      }
    }, true);
    filters.addEventListener('close', () => {
      if (disclosure) disclosure.open = false;
      before = null;
    });
  }
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initSettings, {once:true});
else initSettings();
