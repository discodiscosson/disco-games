'use strict';

// The game supplies suggestions and receives the submitted text.
function createDiscoKeyboard(container, { suggest, onSubmit, onSkip, submitOnSuggestion = false, suggestionLimit = 2, hideEmptySuggestions = false, suggestionMount, numbers = false, placeholder = 'Type your answer' }) {
  const rows = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];
  container.classList.add('disco-keyboard');
  container.innerHTML = `
    <div class="disco-answer" role="group" aria-label="Your answer">
      <span class="disco-answer-value"></span>
    </div>
    <div class="disco-suggestions" role="group" aria-label="Answer suggestions">
      ${Array.from({ length: suggestionLimit }, (_, index) =>
        `<button type="button" data-suggestion="${index}" disabled aria-hidden="true"></button>`).join('')}
    </div>
    <div class="disco-keys" role="group" aria-label="On-screen keyboard">
      ${numbers ? '<div class="disco-key-row disco-number-row" hidden>'+Array.from('1234567890', digit => '<button type="button" data-key="'+digit+'">'+digit+'</button>').join('')+'</div>' : ''}
      ${rows.map((row, index) => `<div class="disco-key-row">
        ${Array.from(row, letter => `<button type="button" data-key="${letter}">${letter}</button>`).join('')}
        ${index === 2 ? '<button type="button" class="disco-action" data-key="Backspace" aria-label="Backspace">⌫</button>' : ''}
      </div>`).join('')}
      <div class="disco-key-row disco-controls">
        ${numbers ? '<button type="button" class="disco-number-toggle" data-number-toggle aria-label="Show numbers" aria-expanded="false">123</button>' : ''}
        <button type="button" data-key="-" aria-label="Hyphen">-</button>
        <button type="button" data-key="'" aria-label="Apostrophe">'</button>
        <button type="button" class="disco-space" data-key=" " aria-label="Space">SPACE</button>
        <button type="button" class="disco-enter" data-key="Enter">ENTER</button>
      </div>
    </div>`;

  const answer = container.querySelector('.disco-answer-value');
  const suggestionList = container.querySelector('.disco-suggestions');
  const suggestions = [...suggestionList.querySelectorAll('[data-suggestion]')];
  if (suggestionMount) suggestionMount.append(suggestionList);
  const keys = [...container.querySelectorAll('[data-key]')];
  const numberRow = container.querySelector('.disco-number-row');
  const numberToggle = container.querySelector('[data-number-toggle]');
  const pressEffects = new WeakMap();
  const enter = keys.find(button => button.dataset.key === 'Enter');
  const backspace = keys.find(button => button.dataset.key === 'Backspace');
  const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  let value = '';
  let enabled = false;
  let selected = -1;
  let matches = [];

  function render() {
    answer.textContent = value || placeholder;
    answer.classList.toggle('is-placeholder', !value);
    answer.parentElement.setAttribute('aria-label', value ? `Your answer: ${value}` : 'Your answer: empty');
    answer.parentElement.scrollLeft = answer.parentElement.scrollWidth;
    for (const key of keys) key.disabled = !enabled;
    if (numberToggle) numberToggle.disabled = !enabled;
    enter.disabled = !enabled || (!value.trim() && !onSkip);
    backspace.disabled = !enabled || !value;

    suggestionList.hidden = hideEmptySuggestions && !matches.length;
    suggestions.forEach((option, index) => {
      const match = matches[index];
      option.textContent = match ?? '';
      option.disabled = !enabled || !match;
      option.hidden = hideEmptySuggestions && !match;
      option.setAttribute('aria-hidden', String(!match));
      option.classList.toggle('is-selected', index === selected);
    });
  }

  function update(next) {
    value = next;
    selected = -1;
    matches = enabled && value.trim() ? suggest(value).slice(0, suggestionLimit) : [];
    render();
  }

  function choose(index) {
    if (matches[index] === undefined) return;
    const choice = matches[index];
    value = choice;
    if (submitOnSuggestion) {
      selected = -1;
      onSubmit(choice);
      return;
    }
    matches = [];
    selected = -1;
    render();
  }

  function press(key) {
    if (!enabled) return;
    if (key === 'Enter') {
      if (selected !== -1) choose(selected);
      else if (value.trim()) onSubmit(value.trim());
      else onSkip?.();
    } else if (key === 'Backspace') {
      const characters = Array.from(segmenter.segment(value));
      update(value.slice(0, characters.at(-1)?.index ?? 0));
    } else {
      update(value + key);
    }
  }

  function clickKey(event) {
    const button = event.target.closest('button');
    if (!enabled || !button || !(container.contains(button) || suggestionList.contains(button))) return;
    if (event.detail > 0) button.blur();
    if (button === numberToggle && numberRow) {
      numberRow.hidden = !numberRow.hidden;
      numberToggle.setAttribute('aria-expanded', String(!numberRow.hidden));
      numberToggle.setAttribute('aria-label', numberRow.hidden ? 'Show numbers' : 'Hide numbers');
      numberToggle.textContent = numberRow.hidden ? '123' : 'ABC';
    } else if (button.hasAttribute('data-suggestion')) choose(Number(button.dataset.suggestion));
    else if (button.hasAttribute('data-key')) {
      const key = button.dataset.key;
      press(key.length === 1 ? key.toLocaleLowerCase('en') : key);
    }
  }
  container.addEventListener('click', clickKey);
  if (suggestionMount) suggestionList.addEventListener('click', clickKey);

  function keydown(event) {
    if (!enabled || event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
    const target = event.target;
    if (target.isContentEditable || target.closest('input, textarea, select, dialog')) return;
    const key = event.key;
    if (key === 'Enter' && event.repeat && container.contains(target)) {
      event.preventDefault();
      return;
    }
    // Let focused controls keep native keyboard activation.
    if ((key === 'Enter' || key === ' ') && target.closest('button, a')) return;
    if ((key === 'ArrowDown' || key === 'ArrowUp') && matches.length) {
      event.preventDefault();
      const step = key === 'ArrowDown' ? 1 : -1;
      selected = Math.max(0, Math.min(matches.length - 1, selected + step));
      render();
      const option = suggestions[selected];
      const list = option.parentElement;
      const optionBounds = option.getBoundingClientRect();
      const listBounds = list.getBoundingClientRect();
      if (optionBounds.bottom > listBounds.bottom) list.scrollTop += optionBounds.bottom - listBounds.bottom;
      else if (optionBounds.top < listBounds.top) list.scrollTop += optionBounds.top - listBounds.top;
    } else if (key === 'Escape' && matches.length) {
      event.preventDefault();
      matches = [];
      selected = -1;
      render();
    } else if (key === 'Enter' || key === 'Backspace' || /^[\p{L}\p{M} '\-’]$/u.test(key) || (numbers && /^[0-9]$/.test(key))) {
      event.preventDefault();
      if (key === 'Enter' && event.repeat) return;
      const button = keys.find(candidate => candidate.dataset.key === (key.length === 1 ? key.toUpperCase() : key));
      if (button && !button.disabled) {
        clearTimeout(pressEffects.get(button));
        button.classList.add('is-pressed');
        pressEffects.set(button, setTimeout(() => button.classList.remove('is-pressed'), 110));
      }
      press(key.length === 1 ? key.toLocaleLowerCase('en') : key);
    }
  }

  document.addEventListener('keydown', keydown);
  render();
  return {
    reset() { update(''); },
    setAnswer(value) { update(value); },
    setEnabled(next, { preserveSuggestions = false } = {}) {
      enabled = next;
      if (preserveSuggestions) render();
      else update(value);
    },
    destroy() {
      document.removeEventListener('keydown', keydown);
      container.removeEventListener('click', clickKey);
      if (suggestionMount) suggestionList.remove();
      container.replaceChildren();
    }
  };
}

export { createDiscoKeyboard };
