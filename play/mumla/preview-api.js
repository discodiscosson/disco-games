// Preview fixtures only. Each browser stores its own sample results.
const sample = { word: 'äpple', gloss_en: 'apple', word_class: 'n-ett', forklaring_sv: 'En rund frukt med tunt skal och fast fruktkött.', forms: ['äpple', 'äpplet', 'äpplen', 'äpplena'], example: 'Jag äter ett äpple.' };
const profiles = [
  { id: 'flora', username: 'Flora', streak: 5, best: 7, wins: 9, played: 11, dist: [0, 1, 2, 3, 2, 1] },
  { id: 'leo', username: 'Leo', streak: 5, best: 6, wins: 8, played: 10, dist: [0, 0, 3, 2, 2, 1] },
  { id: 'siri', username: 'Siri', streak: 2, best: 4, wins: 6, played: 9, dist: [0, 1, 0, 2, 2, 1] }
];
const key = 'disco-mumla-preview-sample-v1';
const empty = () => ({ guesses: [], results: [], done: false, won: false });

function fetchPlay() {
  try {
    const play = JSON.parse(localStorage.getItem(key));
    if (Array.isArray(play?.guesses) && play.guesses.length <= 6 &&
        Array.isArray(play.results) && play.results.length === play.guesses.length) return play;
  } catch { /* Storage is optional in private windows. */ }
  return empty();
}

let play = fetchPlay();
let allowed;
async function loadAllowed() {
  const response = await fetch(new URL('./allowed.txt', import.meta.url));
  if (!response.ok) throw new Error('Ordlistan kunde inte laddas');
  return new Set((await response.text()).split(/\s+/));
}
function score(guess, word) {
  const rest = [];
  const colors = [...guess].map((letter, i) => {
    if (letter === word[i]) return 'hit';
    rest.push(word[i]);
    return 'miss';
  });
  return colors.map((color, i) => {
    if (color === 'hit') return color;
    const match = rest.indexOf(guess[i]);
    if (match < 0) return color;
    rest.splice(match, 1);
    return 'near';
  });
}

export const api = {
  async puzzle() { allowed ??= await loadAllowed(); return { label: 'Preview · exempelrunda' }; },
  async myPlay() { return play; },
  async guess(guess) {
    if (play.done || !/^[a-zåäö]{5}$/.test(guess)) throw new Error('Ogiltig gissning');
    if (!allowed.has(guess)) throw new Error('Finns inte i ordlistan.');
    const result = score(guess, sample.word);
    play.guesses.push(guess);
    play.results.push(result);
    play.won = result.every(color => color === 'hit');
    play.done = play.won || play.guesses.length === 6;
    try { localStorage.setItem(key, JSON.stringify(play)); } catch {}
    return { result, solved: play.won, done: play.done };
  },
  async wordDetails() { if (play.done) return sample; },
  async myStats() {
    return { played: Number(play.done), wins: Number(play.won), best: Number(play.won),
      streak: Number(play.won), dist: Array.from({ length: 6 }, (_, index) =>
        Number(play.won && play.guesses.length === index + 1)) };
  },
  async leaderboard() {
    const ordered = [...profiles].sort((a,b) => b.streak-a.streak);
    return ordered.map(profile => ({ ...profile, rank: ordered.findIndex(row => row.streak === profile.streak)+1 }));
  },
  async playerStats(id) { return profiles.find(profile => profile.id === id); }
};
