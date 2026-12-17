function shuffled(items) {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[other]] = [copy[other], copy[index]];
  }
  return copy;
}

// A missed or skipped item goes to the back of the pile.
export function createRoundPool(items, { shuffle = true } = {}) {
  const pending = shuffle ? shuffled(items) : [...items].reverse();
  return {
    next: () => pending.pop(),
    peek: () => pending.at(-1),
    retry(item) { pending.unshift(item); }
  };
}

// A server-backed deck for games with client-side catalog filters.
// The server stores only card IDs and chooses the next eligible card.
export function createServerRoundPool(items, { choose, isEligible }) {
  const byId = new Map(items.map(item => [String(item.id), item]));
  let previous = null;
  let following;
  return {
    async next() {
      const ids = [...byId].filter(([, item]) => isEligible(item)).map(([id]) => id);
      if (!ids.length) { following = undefined; return undefined; }
      const result = await choose(ids, previous);
      if (!result || (result.id !== null && (typeof result.id !== 'string' || !byId.has(result.id) || !ids.includes(result.id)))) {
        throw new Error('Invalid deck response');
      }
      if (result.id === null) { following = undefined; return undefined; }
      previous = result.id;
      following = typeof result.next_id === 'string' && ids.includes(result.next_id) ? byId.get(result.next_id) : undefined;
      return byId.get(result.id);
    },
    peek() { return following && isEligible(following) ? following : undefined; },
    // The card was already removed from this cycle by the server.
    retry() {}
  };
}
