function shuffled(items) {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[other]] = [copy[other], copy[index]];
  }
  return copy;
}

// A missed or skipped item goes to the back of the pile.
export function createRoundPool(items) {
  const pending = shuffled(items);
  return {
    next: () => pending.pop(),
    peek: () => pending.at(-1),
    retry(item) { pending.unshift(item); }
  };
}
