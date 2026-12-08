// Only translate recognized guess rejections; leave network, auth and server errors alone.
function normalized(value) {
  return typeof value === 'string'
    ? value.trim().toLowerCase().replace(/[_.-]+/g, ' ').replace(/\s+/g, ' ').trim()
    : '';
}

export function guessErrorCode(payload) {
  for (const raw of [payload?.status, payload?.code, payload?.message, payload?.error]) {
    const value = normalized(raw);
    if (/^(invalid word|invalid guess|unknown word|unrecognized word|word not in list|word not in allowed list|guess not allowed|guess not in word list|word not allowed|word not found|not in (the )?(word ?list|dictionary)|word (is )?not in (the )?(word ?list|dictionary|allowed guesses)|finns inte i ordlistan|ordet finns inte i ordlistan|ordet finns inte med i ordlistan|ordet är inte giltigt|ogiltigt ord)$/.test(value)) {
      return 'invalid_word';
    }
    if (/^(day changed|puzzle changed|new puzzle available)$/.test(value)) return 'day_changed';
  }
  return null;
}

function rejection(code) {
  return Object.assign(new Error('Guess rejected'), { code });
}

export function checkGuessResult(data) {
  const code = guessErrorCode(data);
  if (code) throw rejection(code);
  if (data?.status !== 'closed' && !Array.isArray(data?.result)) {
    throw new Error('Mumla request failed');
  }
  return data;
}

// A guess rejection may contain only a generic PostgreSQL exception.
// Use the game's bundled public list only to clarify a rejected guess, never
// to block a guess before the server has had a chance to accept it.
const dictionaries = new Map();
async function missingFromList(guess, dictionaryUrl) {
  const key = String(dictionaryUrl);
  try {
    let pending = dictionaries.get(key);
    if (!pending) {
      pending = fetch(dictionaryUrl, { signal: AbortSignal.timeout(3000) }).then(async response => {
        if (!response.ok) throw new Error('Dictionary unavailable');
        const words = new Set((await response.text()).trim().split(/\s+/));
        if (words.size < 1000) throw new Error('Dictionary unavailable');
        return words;
      });
      dictionaries.set(key, pending);
    }
    return !(await pending).has(guess);
  } catch {
    dictionaries.delete(key);
    return false;
  }
}

export async function throwGuessRequestError(response, guess, dictionaryUrl) {
  if (response.status === 400 || response.status === 422) {
    const payload = await response.json().catch(() => null);
    const code = guessErrorCode(payload);
    if (code) throw rejection(code);
    // Don't relabel explicit session, permission, puzzle, or persistence errors.
    const message = normalized(payload?.message);
    if (payload?.code === 'P0001' &&
        !/\b(auth|session|token|permission|account|rate limit|quota|expired|closed|finished|already|puzzle|day|save|storage|database|försök|behörighet|inloggning)\b/.test(message) &&
        await missingFromList(guess, dictionaryUrl)) {
      throw rejection('invalid_word');
    }
  }
  throw new Error('Mumla request failed');
}
