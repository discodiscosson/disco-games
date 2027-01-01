// Game-only fixtures model returning players who declined analytics.
// New visitors, consent, expiry and withdrawal are tested in seo-browser/analytics.mjs.
module.exports = context => context.addInitScript(() => {
  if (location.protocol === 'https:' && window === top) {
    localStorage.setItem('disco-analytics-choice-v1', JSON.stringify({
      value: 'no', games: false, expires: Date.now() + 86400000
    }));
  }
});
