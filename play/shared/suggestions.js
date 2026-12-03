export function normaliseAnswer(text) {
  return text.toLocaleLowerCase('en').normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/[’']/g, '').trim();
}

export function createSuggestions(names) {
  const indexed = [...new Set(names)].sort((a, b) => a.localeCompare(b, 'en')).map(name => ({
    name, normalized: normaliseAnswer(name)
  }));
  return query => {
    const prefix = normaliseAnswer(query);
    if (!prefix) return [];
    const words = prefix.split(/[\s-]+/).filter(Boolean);
    return indexed.filter(({ normalized }) => normalized.startsWith(prefix)
      || (words.length && words.every(word => normalized.split(/[\s-]+/).some(part => part.startsWith(word)))))
      .map(({ name }) => name);
  };
}
