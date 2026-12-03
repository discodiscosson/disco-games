const siteKey = '0x4AAAAAAFTRxTJSaZjCXcow';
let scriptReady;

function loadTurnstile() {
  if (window.turnstile) return Promise.resolve();
  scriptReady ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const timeout = setTimeout(fail, 12000);
    function fail() {
      clearTimeout(timeout);
      script.remove();
      reject(new Error('Turnstile could not load'));
    }
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.onload = () => {
      clearTimeout(timeout);
      if (window.turnstile) resolve();
      else fail();
    };
    script.onerror = fail;
    document.head.append(script);
  }).catch(error => {
    scriptReady = null;
    throw error;
  });
  return scriptReady;
}

export async function guestChallenge(dialog, container) {
  await loadTurnstile();
  dialog.showModal();
  return new Promise((resolve, reject) => {
    let widget;
    let finished = false;
    const timeout = setTimeout(() => finish(), 120000);
    const cancel = () => finish();
    dialog.addEventListener('close', cancel, { once: true });
    function finish(token) {
      if (finished) return;
      finished = true;
      clearTimeout(timeout);
      dialog.removeEventListener('close', cancel);
      if (widget != null) window.turnstile.remove(widget);
      if (dialog.open) dialog.close();
      if (token) resolve(token);
      else reject(new Error('Guest verification did not finish'));
    }

    try {
      widget = window.turnstile.render(container, {
        sitekey: siteKey,
        execution: 'execute',
        callback: finish,
        'error-callback': () => finish(),
        'expired-callback': () => finish(),
        'timeout-callback': () => finish()
      });
      window.turnstile.execute(widget);
    } catch {
      finish();
    }
  });
}
