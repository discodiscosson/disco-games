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
  }
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initSettings, {once:true});
else initSettings();
