const mobile = matchMedia('(pointer: coarse), (max-width: 520px)');
const career = document.querySelector('.career-stage');
const suggestions = document.querySelector('.disco-suggestions');

function syncGestureMode() {
  career.toggleAttribute('data-suggestions-open', !suggestions.hidden);
}

syncGestureMode();
new MutationObserver(syncGestureMode).observe(suggestions, { attributes: true, attributeFilter: ['hidden'] });

let previousY;
let scroller;
let manualCareerScroll;

document.addEventListener('touchstart', event => {
  previousY = event.touches.length === 1 ? event.touches[0].clientY : undefined;
  scroller = event.target.closest('.career-stage, .disco-suggestions, #filters .filter-content');
  manualCareerScroll = scroller === career && !suggestions.hidden;
}, { passive: true });

document.addEventListener('touchmove', event => {
  if (!mobile.matches || event.touches.length !== 1 || previousY === undefined) return;
  const y = event.touches[0].clientY;
  const delta = y - previousY;
  previousY = y;
  if (!delta) return;
  if (manualCareerScroll) {
    // When the list overlaps the table, keep the gesture on the table it started on.
    if (event.cancelable) event.preventDefault();
    career.scrollTop -= delta;
    return;
  }
  if (!event.cancelable) return;

  // Older iOS Safari can chain a touch gesture even with overscroll containment.
  if (!scroller || scroller.scrollHeight <= scroller.clientHeight ||
      (delta > 0 && scroller.scrollTop <= 0) ||
      (delta < 0 && scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1)) {
    event.preventDefault();
  }
}, { passive: false });
