export function createRoundTimer(progress, label, onExpired) {
  let interval;
  let deadline = 0;

  function stop() {
    clearInterval(interval);
  }

  function tick() {
    const remaining = Math.max(0, (deadline - performance.now()) / 1000);
    progress.value = remaining;
    label.textContent = Math.ceil(remaining) + 's';
    if (remaining === 0) {
      stop();
      onExpired();
    }
  }

  return {
    start(seconds) {
      stop();
      progress.max = seconds;
      deadline = performance.now() + seconds * 1000;
      tick();
      interval = setInterval(tick, 100);
    },
    reset() {
      stop();
      deadline = 0;
      progress.value = 0;
      label.textContent = '0s';
    },
    expired: () => performance.now() >= deadline,
    stop
  };
}
