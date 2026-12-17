const transliteration = { ß: 'ss', ı: 'i', ø: 'o', ł: 'l', đ: 'd', ð: 'd', þ: 'th', æ: 'ae', œ: 'oe' };

export function normalizeAnswer(value) {
  return value.toLowerCase().replace(/[ßıøłđðþæœ]/gu, letter => transliteration[letter])
    .normalize('NFKD').replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');
}

export function nameSuggestions(entries) {
  const index = entries.map(({ name, aliases }) => ({
    name, keys: [...new Set([name, ...aliases].map(normalizeAnswer))].filter(Boolean)
  }));
  return input => {
    const query = normalizeAnswer(input);
    if (!query) return [];
    return index.map(({ name, keys }) => ({
      name, rank: keys.includes(query) ? 0 : keys.some(key => key.startsWith(query)) ? 1
        : keys.some(key => key.includes(query)) ? 2 : 3
    })).filter(entry => entry.rank < 3)
      .sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name, 'en')).map(entry => entry.name);
  };
}
