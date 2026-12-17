const transliteration = { ß: 'ss', ı: 'i', ø: 'o', ł: 'l', đ: 'd', ð: 'd', þ: 'th', æ: 'ae', œ: 'oe' };

export function normalizeCountry(value) {
  return value.toLowerCase().replace(/[ßıøłđðþæœ]/gu, letter => transliteration[letter])
    .normalize('NFKD').replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');
}

export function countrySuggestions(names) {
  const index = names.map(({ label, aliases }) => ({
    label, keys: [...new Set([label, ...aliases].map(normalizeCountry))].filter(Boolean)
  })).sort((a, b) => a.label.localeCompare(b.label, 'en'));
  return value => {
    const key = normalizeCountry(value);
    if (!key) return [];
    const exact = [], partial = [];
    for (const { label, keys } of index) {
      if (keys.includes(key)) exact.push(label);
      else if (keys.some(alias => alias.startsWith(key))) partial.push(label);
    }
    return exact.concat(partial);
  };
}
