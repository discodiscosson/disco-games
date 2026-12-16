// Gates an asynchronous change of direction and synchronizes its pressed state.
export function createFlip(button, onFlip) {
  let available = false;
  let pending = false;
  function render() { button.disabled = pending || !available; }
  button.addEventListener('click', async () => {
    if (!available || pending) return;
    if (document.activeElement === button) button.blur();
    pending = true;
    render();
    try { await onFlip(); }
    finally { pending = false; render(); }
  });
  return {
    setEnabled(enabled) { available = enabled; render(); },
    setReversed(reverse) { button.setAttribute('aria-pressed', String(reverse)); }
  };
}
