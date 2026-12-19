(() => {
  const key = 'disco-games-theme';
  const root = document.documentElement;
  const apply = theme => {
    root.dataset.theme = theme === 'dark' ? 'dark' : 'light';
    const control = document.getElementById('settings-dark-mode');
    if (control) control.checked = root.dataset.theme === 'dark';
  };

  // Run in the document head, before styles and before the first paint.
  try { apply(localStorage.getItem(key)); } catch { apply('light'); }
  window.setDiscoTheme = theme => {
    apply(theme);
    try { localStorage.setItem(key, root.dataset.theme); } catch { /* Keep the current document usable. */ }
  };
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) apply(event.newValue);
  });
  window.addEventListener('pageshow', event => {
    if (!event.persisted) return;
    try { apply(localStorage.getItem(key)); } catch { /* Retain the current document theme. */ }
  });
})();
