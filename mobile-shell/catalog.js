const categories = [
  {
    id: 'sport', name: 'Sport', art: 'sport', description: 'Quizzes and challenges for sports fans.',
    subcategories: [
      { id: 'football', name: 'Football' },
      { id: 'ice-hockey', name: 'Ice hockey' },
      { id: 'basketball', name: 'Basketball' },
      { id: 'american-football', name: 'American football' },
      { id: 'baseball', name: 'Baseball' },
      { id: 'tennis', name: 'Tennis' },
      { id: 'motorsport', name: 'Motorsport' },
      { id: 'rugby', name: 'Rugby', inMore: true }
    ]
  },
  {
    id: 'words', name: 'Words', art: 'words', description: 'Daily word puzzles and vocabulary challenges in English and Swedish.',
    subcategories: [
      { id: 'daily', name: 'Daily' },
      { id: 'crosswords', name: 'Crosswords' },
      { id: 'word-puzzles', name: 'Word puzzles' },
      { id: 'anagrams', name: 'Anagrams' },
      { id: 'spelling', name: 'Spelling', inMore: true }
    ]
  },
  {
    id: 'geography', name: 'Geography', art: 'geo', description: 'Explore countries, capitals, flags, US states and airports.',
    subcategories: [
      { id: 'flags', name: 'Flags' },
      { id: 'car-plates', name: 'Car Plates' },
      { id: 'countries', name: 'Countries' },
      { id: 'capitals', name: 'Capitals' },
      { id: 'cities', name: 'Cities' },
      { id: 'maps', name: 'Maps' },
      { id: 'aviation', name: 'Aviation' },
      { id: 'world-regions', name: 'World regions', inMore: true }
    ]
  },
  {
    id: 'logic', name: 'Logic', art: 'logic', description: 'Solve daily and weekly puzzles and brain teasers.',
    subcategories: [
      { id: 'sudoku', name: 'Sudoku' },
      { id: 'numbers', name: 'Numbers' },
      { id: 'patterns', name: 'Patterns' },
      { id: 'deduction', name: 'Deduction', inMore: true }
    ]
  },
  {
    id: 'history', name: 'History', art: 'history', description: 'Explore the people and events that shaped our world.',
    subcategories: [{ id: 'wars', name: 'Wars' }, { id: 'politics', name: 'Politics' }]
  },
  {
    id: 'science', name: 'Science', art: 'science', description: 'Explore chemistry, biology, physics and astronomy.',
    subcategories: [{ id: 'chemistry', name: 'Chemistry' }, { id: 'biology', name: 'Biology' }, { id: 'physics', name: 'Physics' }, { id: 'astronomy', name: 'Astronomy' }]
  }
];

categories.push({ id: 'entertainment', name: 'Entertainment', art: 'movie', description: 'Movies, music and popular culture.', subcategories: [{ id: 'movies', name: 'Movies' }, { id: 'music', name: 'Music' }] });

// Confirmed titles and destinations come from the repository's root index.html.
const games = [
  { id: 'cities', name: 'Cities', category: 'geography', tags: ['cities'], art: 'cities', description: 'Identify the country from its city name and population.', url: '/play/cities' },
  { id: 'car-plates', name: 'Car Plates', category: 'geography', tags: ['car-plates'], art: 'car-plates', description: 'Identify countries from their license plates.', url: '/play/car-plates' },
  { id: 'nonogram', name: 'Nonogram', category: 'logic', tags: ['patterns', 'deduction'], art: 'nonogram', description: 'Reveal a hidden picture with row and column clues. Two new 15×15 and 25×25 puzzles every Monday.', url: '/play/nonogram' },
  { id: 'kakuro', name: 'Kakuro', category: 'logic', tags: ['numbers', 'deduction'], art: 'kakuro', description: 'Fill digits to match across and down sums in weekly 7×7 and 10×10 puzzles.', url: '/play/kakuro' },
  { id: 'discodoku', name: 'Discodoku', category: 'logic', tags: ['numbers', 'deduction'], art: 'discodoku', description: 'Fill rows, columns and arithmetic cages in weekly 6×6 and 9×9 puzzles.', url: '/play/discodoku' },
  { id: 'battleships', name: 'Battleships', category: 'logic', tags: ['patterns', 'deduction'], art: 'battleships', description: 'Find the hidden fleet of disco balls in weekly 8×8 and 10×10 puzzles.', url: '/play/battleships' },
  { id: 'slitherlink', name: 'Slitherlink', category: 'logic', tags: ['patterns', 'deduction'], art: 'slitherlink', description: 'Draw a single closed loop in weekly 7×7 and 10×10 puzzles.', url: '/play/slitherlink' },
  { id: 'killer-sudoku', name: 'Killer Sudoku', category: 'logic', tags: ['sudoku', 'numbers', 'deduction'], art: 'killer-sudoku', description: 'Fill the grid using the sums in each cage.', url: '/play/killer-sudoku' },
  { id: 'killer-sudoku-daily', name: 'Killer Sudoku Daily', category: 'logic', tags: ['daily', 'sudoku', 'numbers', 'deduction'], art: 'killer-sudoku-daily', description: 'Two new Killer Sudoku puzzles every day.', url: '/play/killer-sudoku-daily' },
  { id: 'sudoku-daily', name: 'Sudoku Daily', category: 'logic', tags: ['daily', 'sudoku', 'numbers', 'deduction'], art: 'sudoku-daily', description: 'Two new classic Sudoku puzzles every day.', url: '/play/sudoku-daily' },
  { id: 'queens-star-battle', name: 'Queens Star Battle', category: 'logic', tags: ['daily', 'patterns', 'deduction'], art: 'queens-star-battle', description: 'Place disco balls on daily 7×7 and 9×9 grids.', url: '/play/queens-star-battle' },
  { id: 'hashi', name: 'Hashi', category: 'logic', tags: ['daily', 'numbers', 'deduction'], art: 'hashi', description: 'Connect numbered islands with bridges in daily 7×7 and 10×10 puzzles.', url: '/play/hashi' },
  { id: 'skyscrapers', name: 'Skyscrapers', category: 'logic', tags: ['daily', 'numbers', 'deduction'], art: 'skyscrapers', description: 'Place building heights using visibility clues in daily 4×4 and 6×6 puzzles.', url: '/play/skyscrapers' },
  { id: 'akari', name: 'Akari', category: 'logic', tags: ['daily', 'patterns', 'deduction'], art: 'akari', description: 'Light every open cell with disco balls in daily 7×7 and 10×10 puzzles.', url: '/play/akari' },
  { id: 'minesweeper', name: 'Minesweeper', category: 'logic', tags: ['daily', 'numbers', 'deduction'], art: 'minesweeper', description: 'Reveal safe cells and flag hidden mines in daily 8×8 and 12×12 puzzles. No guessing required.', url: '/play/minesweeper' },
  { id: 'zip', name: 'Zip', category: 'logic', tags: ['daily', 'path', 'deduction'], art: 'zip', description: 'Trace one continuous path through every cell and visit the numbers in order. New daily 6×6 and 8×8 puzzles.', url: '/play/zip' },
  { id: 'tango', name: 'Tango', category: 'logic', tags: ['daily', 'patterns', 'deduction'], art: 'tango', description: 'Balance stars and disco balls in a daily 6×6 or 8×8 puzzle.', url: '/play/tango' },
  { id: 'sudoku', name: 'Sudoku', category: 'logic', tags: ['sudoku', 'numbers', 'deduction'], art: 'sudoku', description: 'Solve a new classic 9 × 9 puzzle each Monday.', url: '/play/sudoku' },
  { id: 'basketball-play-offs', name: 'Basketball Play-offs', category: 'sport', tags: ['basketball'], art: 'basketball-play-offs', description: 'Pick the teams that advanced through historic basketball play-offs.', url: '/play/basketball-play-offs' },
  { id: 'hockey-play-offs', name: 'Hockey Play-offs', category: 'sport', tags: ['ice-hockey'], art: 'hockey-play-offs', description: 'Pick the teams that advanced through historic hockey play-offs.', url: '/play/hockey-play-offs' },
  { id: 'football-play-offs', name: 'Football Play-offs', category: 'sport', tags: ['football'], art: 'football-play-offs', description: 'Pick the teams that advanced through historic knockout rounds.', url: '/play/football-play-offs' },
  { id: 'football-stadiums', name: 'Football Stadiums', category: 'sport', tags: ['football'], art: 'football-stadiums', description: 'Match football clubs with the stadiums they call home.', url: '/play/football-stadiums' },
  { id: 'football-kits', name: 'Football Kits', category: 'sport', tags: ['football'], art: 'football-kits', description: 'Guess the club from its match kits.', url: '/play/football-kits' },
  { id: 'artist', name: 'Guess the Artist', category: 'entertainment', tags: ['music'], art: 'artist', description: 'Guess the artist from their albums.', url: '/play/guess-the-artist' },
  { id: 'movie', name: 'Guess the Movie', category: 'entertainment', tags: ['movies'], art: 'movie', description: 'Guess the movie from its cast.', url: '/play/guess-the-movie' },
  { id: 'what', name: 'What?', category: 'words', tags: ['word-puzzles'], art: 'what', description: 'Match uncommon English words to their meanings.', url: '/play/what' },
  { id: 'va', name: 'Va?', category: 'words', tags: ['word-puzzles'], art: 'va', description: 'Hitta betydelsen av kluriga svenska ord.', url: '/play/va' },
  { id: 'mumla', name: 'Mumla', category: 'words', tags: ['daily', 'word-puzzles'], art: 'mumla', description: 'Guess the daily Swedish and English words. Five letters, six tries each.', url: '/play/mumla' },
  { id: 'career', name: 'Careers', category: 'sport', tags: ['football'], art: 'sport', description: 'Guess the footballer from their club history.', url: '/play/careers' },
  { id: 'flag', name: 'Flags', category: 'geography', tags: ['flags'], art: 'flag', description: 'Recognize flags from around the world.', url: '/play/flags' },
  { id: 'daily-flags', name: 'Daily Flags', category: 'geography', tags: ['daily', 'flags', 'countries'], art: 'daily-flags', description: 'Identify ten country flags. One point for a perfect daily round.', url: '/play/daily-flags' },
  { id: 'capitals', name: 'Capitals', category: 'geography', tags: ['capitals'], art: 'capitals', description: 'Match countries and their capitals in both directions.', url: '/play/capitals' },
  { id: 'airport', name: 'Airports', category: 'geography', tags: ['aviation'], art: 'airport', description: 'Identify the airport from its runway layout.', url: '/play/airports' },
  { id: 'war', name: 'Guess the War', category: 'history', tags: ['wars'], art: 'war', description: 'Identify historical wars from their opposing sides.', url: '/play/guess-the-war' },
  { id: 'elections', name: 'US Elections', category: 'history', tags: ['politics'], art: 'elections', description: 'Identify historical US presidential elections from their electoral maps.', url: '/play/us-elections' },
  { id: 'f1', name: 'F1 Tracks', category: 'sport', tags: ['motorsport'], art: 'f1', description: 'Identify Formula 1 circuits from their track layouts.', url: '/play/f1-tracks' },
  { id: 'countries', name: 'Countries', category: 'geography', tags: ['maps', 'countries'], art: 'countries', description: 'Identify 197 countries from the highlighted areas on a map.', url: '/play/countries' },
  { id: 'us-states', name: 'US States', category: 'geography', tags: ['maps'], art: 'us-states', description: 'Identify the 50 US states from their location on a map.', url: '/play/us-states' },
  { id: 'team-colors', name: 'Team Colors', category: 'sport', tags: ['basketball', 'american-football', 'ice-hockey', 'baseball'], art: 'team-colors', description: 'Identify 124 NBA, NFL, NHL and MLB teams from their colors.', url: '/play/team-colors' },
  { id: 'elements', name: 'Elements', category: 'science', tags: ['chemistry'], art: 'elements', description: 'Identify chemical elements and complete your periodic table.', url: '/play/elements' },
  { id: 'mlb-ballparks', name: 'MLB Ballparks', category: 'sport', tags: ['baseball'], art: 'mlb-ballparks', description: 'Identify MLB ballparks from their field dimensions.', url: '/play/mlb-ballparks' }
];

// Shared search for Home and Games. Short queries only match title word prefixes;
// longer queries may also match meaningful words in the catalogue metadata.
function gameSearchTerms(value) {
  return String(value ?? '').toLocaleLowerCase('en').normalize('NFD')
    .replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(/\s+/).filter(Boolean);
}

function gameSearchRank(game, words) {
  if (!words.length) return 0;
  const titleWords = gameSearchTerms(game.name);
  const title = titleWords.join(' ');
  const query = words.join(' ');
  const category = categories.find(item => item.id === game.category);
  const tags = category?.subcategories.filter(item => game.tags.includes(item.id)).map(item => item.name) || [];
  const language = game.id === 'mumla' ? 'Swedish svenska English engelska Swe Eng' : game.id === 'va' ? 'Swedish svenska' : game.id === 'what' ? 'English engelska' : '';
  const competition = ({
    'hockey-play-offs': 'NHL SHL World Juniors Olympics',
    'basketball-play-offs': 'NBA BAA Olympics',
    'mlb-ballparks': 'MLB baseball'
  })[game.id] || '';
  const metadata = gameSearchTerms([category?.name, ...game.tags, ...tags, language, competition].join(' '));
  const descriptions = gameSearchTerms([game.description, homeDescription(game)].join(' '));
  const prefix = (tokens, word) => tokens.some(token => token.startsWith(word));
  const ranks = words.map(word => {
    if (prefix(titleWords, word)) return 0;
    if (word.length < 3) return Infinity;
    if (prefix(metadata, word)) return 1;
    if (prefix(descriptions, word)) return 2;
    return Infinity;
  });
  if (ranks.includes(Infinity)) return Infinity;
  if (title === query) return 0;
  if (title.startsWith(query)) return 1;
  if (ranks.every(rank => rank === 0)) return 2;
  return 3 + Math.max(...ranks);
}

// Server snapshots retain the original game keys for history and scoring.
const teamLimits = { NBA: 30, NFL: 32, NHL: 32, MLB: 30 };
const teamKeys = Object.keys(teamLimits).map(key => key.toLowerCase() + '-team-colors');

function extraTeamGames(rows) {
  return Math.max(0, rows.filter(r => teamKeys.includes(r?.game) && (r.tried || r.score > 0)).length - 1);
}

function teamRows(rows, key = 'game_id') {
  const score = key === 'game' ? 'score' : 'completed';
  const parts = rows.filter(r => teamKeys.includes(r?.[key]));
  if (!parts.length) return rows;
  const unified = rows.find(r => r?.[key] === 'team-colors');
  const valid = teamKeys.every((id, i) => {
    const matches = parts.filter(r => r[key] === id);
    const n = matches[0]?.[score];
    return matches.length === 1 && Number.isSafeInteger(n) && n >= 0 && n <= Object.values(teamLimits)[i];
  });
  const result = rows.filter(r => !teamKeys.includes(r?.[key]));
  if (!unified) result.splice(rows.indexOf(parts[0]), 0, {
    [key]: 'team-colors', total: 124,
    [score]: valid ? parts.reduce((sum, r) => sum + r[score], 0) : null,
    best_streak: Math.max(...parts.map(r => Number.isSafeInteger(r.best_streak) ? r.best_streak : 0)),
    tried: parts.some(r => r.tried || r[score] > 0),
    history_complete: valid && parts.every(r => r.history_complete)
  });
  return result;
}

// Public catalogue consolidation only. Keep both backend IDs and sum only
// verified per-language scores, never substitute a missing language with zero.
const mumlaIds = ['mumla','mumla-eng'];
function displayRows(rows, key = 'game_id') {
  const combined = teamRows(rows, key);
  const parts = combined.filter(row => mumlaIds.includes(row?.[key]));
  if (!parts.length) return combined;
  const score = key === 'game' ? 'score' : 'completed';
  const complete = mumlaIds.every(id => parts.filter(row=>row[key]===id).length===1) &&
    parts.every(row=>Number.isSafeInteger(row[score]) && row[score]>=0);
  const total = complete ? parts.reduce((sum,row)=>sum+row[score],0) : null;
  const best = parts.map(row=>row.best_streak).filter(n=>Number.isSafeInteger(n)&&n>=0);
  const known = parts.length===2 && parts.every(row=>row.history_complete===true);
  const tried = parts.some(row=>row.tried===true || row[score]>0 || row.active_run===true);
  const result = combined.filter(row=>!mumlaIds.includes(row?.[key]));
  result.splice(combined.indexOf(parts[0]),0,{
    [key]:'mumla', [score]:Number.isSafeInteger(total)?total:null,
    best_streak:best.length?Math.max(...best):null, rank:null,
    total:null, tried:tried?true:known&&total===0?false:null,
    history_complete:known, active_run:parts.some(row=>row.active_run===true)
  });
  return result;
}
function mumlaAttemptDuplicates(rows) {
  const parts = mumlaIds.map(id=>rows.find(row=>row?.game===id));
  if (!parts.every(row=>typeof row?.counted_attempt==='boolean')) return null;
  return Number(parts.every(row=>row.counted_attempt));
}

function teamMeter(n) {
  return `<span class="team-meter">${n} / 124${n === 124 ? ' · Completed' : ''}
    <progress max="124" value="${n}" aria-label="Teams identified"></progress></span>`;
}
