// One public Mumla route. Keep the two existing game engines and RPC namespaces.
const legacyEnglish = /^\/play\/mumla-eng(?:\/index(?:\.html)?)?\/?$/.test(location.pathname);
const english = legacyEnglish || new URLSearchParams(location.search).get('lang') === 'eng';
const route = english ? '/play/mumla?lang=eng' : '/play/mumla';
const byId = id => document.getElementById(id);
const flip = byId('flip');

if (legacyEnglish) history.replaceState(history.state, '', route);

// The old English URL is a compatibility entry point, with the same game DOM.
// On the canonical Swedish HTML, localize the static controls before loading
// the English engine. Neither engine is imported or initialized twice.
if (english && document.documentElement.lang !== 'en') {
  document.documentElement.lang = 'en';
  const attribute = (selector, name, value) => document.querySelector(selector).setAttribute(name, value);
  const label = (selector, value) => { document.querySelector(selector).textContent = value; };
  attribute('.game-header','aria-label','Game menu');
  attribute('.game-header .back','aria-label','Games');
  attribute('#open-settings','aria-label','Settings');
  attribute('#open-settings','title','Settings');
  attribute('#board','aria-label','Six guesses');
  attribute('#keyboard','aria-label','English keyboard');
  attribute('.actions','aria-label','Game results');
  label('#word-details','Learn the word');
  label('#settings-title','Settings');
  label('#mumla-settings .quiz-setting-row strong','Dark mode');
  label('#mumla-settings .quiz-setting-row small','Use the dark appearance across Disco Games.');
  label('#cancel-settings','Cancel');
  label('#close-settings','Apply');
  label('#welcome-title','Welcome to Mumla!');
  label('.welcome-description','Five letters. Six tries. A new word every day.');
  label('.welcome-note','A daily word game from Disco Games');
  attribute('.welcome-google','href','/?mumla-eng-sign-in=1#profile');
  label('.welcome-google span','Sign in with Google');
  label('.welcome-divider','or');
  label('#welcome-guest','Play as guest');
  label('#guest-title','Verify guest play');
  label('#cancel-guest','Cancel');
  label('#close-panel','Close');
}
flip.setAttribute('aria-pressed',String(english));
flip.setAttribute('aria-label',english ? 'English mode' : 'Engelskt läge');
flip.setAttribute('aria-description',english ? 'Switch between Swedish and English' : 'Växla mellan svenska och engelska');
flip.addEventListener('click', () => {
  if (flip.disabled) return;
  flip.disabled = true;
  location.assign(english ? '/play/mumla' : '/play/mumla?lang=eng');
});

try {
  if (english) await import('../mumla-eng/game.js?v=mumlaone1');
  else await import('./game.js?v=mumlaone1');
} catch {
  byId('feedback').textContent = english ? 'Could not open Mumla. Reload and try again.' : 'Kunde inte öppna Mumla. Ladda om och försök igen.';
} finally {
  flip.disabled = false;
}
