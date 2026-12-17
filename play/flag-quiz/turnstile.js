const siteKey = '0x4AAAAAAFTRxTJSaZjCXcow';
let scriptReady;

// A named DOM element (id="turnstile") can also appear on window.
function turnstileApi() {
  const api = window.turnstile;
  return api && typeof api.render === 'function' &&
    typeof api.remove === 'function' ? api : null;
}

function loadTurnstile() {
  const api = turnstileApi();
  if (api) return Promise.resolve(api);
  scriptReady ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const timeout = setTimeout(fail, 12000);
    function fail() {
      clearTimeout(timeout);
      script.remove();
      reject(Object.assign(new Error('Turnstile could not load'), { diagnostic: 'turnstile-script-load' }));
    }
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.onload = () => {
      clearTimeout(timeout);
      const api = turnstileApi();
      if (api) resolve(api);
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
  const api = await loadTurnstile();
  dialog.showModal();
  return new Promise((resolve, reject) => {
    let widget;
    let finished = false;
    const timeout = setTimeout(() => finish(null, 'turnstile-timeout'), 120000);
    const cancel = () => finish(null, 'turnstile-cancelled');
    dialog.addEventListener('close', cancel, { once: true });
    function finish(token, diagnostic = 'turnstile-failed') {
      if (finished) return;
      finished = true;
      clearTimeout(timeout);
      dialog.removeEventListener('close', cancel);
      try { if (widget != null) api.remove(widget); } catch {}
      if (dialog.open) dialog.close();
      if (token) resolve(token);
      else reject(Object.assign(new Error('Guest verification did not finish'), { diagnostic }));
    }

    try {
      widget = api.render(container, {
        sitekey: siteKey,
        execution: 'render',
        callback: token => finish(token),
        'error-callback': code => finish(null, /^\d{3,8}$/.test(String(code)) ? 'turnstile-' + code : 'turnstile-error'),
        'expired-callback': () => finish(null, 'turnstile-expired'),
        'timeout-callback': () => finish(null, 'turnstile-timeout'),
        'unsupported-callback': () => finish(null, 'turnstile-unsupported')
      });
    } catch {
      finish(null, 'turnstile-render');
    }
  });
}
