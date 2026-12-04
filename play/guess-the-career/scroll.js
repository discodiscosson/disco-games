const mobile = matchMedia('(pointer: coarse), (max-width: 520px)');
let previousY;
let scroller;

document.addEventListener('touchstart', event => {
  previousY = event.touches.length === 1 ? event.touches[0].clientY : undefined;
  scroller = event.target.closest('.career-stage, .disco-suggestions, #filters .filter-content');
}, { passive: true });

document.addEventListener('touchmove', event => {
  if (!mobile.matches || event.touches.length !== 1 || previousY === undefined) return;
  const y = event.touches[0].clientY;
  const delta = y - previousY;
  previousY = y;
  if (!delta || !event.cancelable) return;

  // Older iOS Safari can chain a touch gesture even with overscroll containment.
  if (!scroller || scroller.scrollHeight <= scroller.clientHeight ||
      (delta > 0 && scroller.scrollTop <= 0) ||
      (delta < 0 && scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1)) {
    event.preventDefault();
  }
}, { passive: false });
