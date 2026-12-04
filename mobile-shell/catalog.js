const categories = [
  {
    id: 'sport', name: 'Sport', art: 'sport', description: 'Quizzes and challenges for sports fans.',
    subcategories: [
      { id: 'football', name: 'Football' },
      { id: 'ice-hockey', name: 'Ice hockey' },
      { id: 'basketball', name: 'Basketball' },
      { id: 'tennis', name: 'Tennis' },
      { id: 'motorsport', name: 'Motorsport' },
      { id: 'rugby', name: 'Rugby', inMore: true }
    ]
  },
  {
    id: 'words', name: 'Words', art: 'words', description: 'Swedish word games with a fresh challenge every day.',
    subcategories: [
      { id: 'daily', name: 'Daily' },
      { id: 'crosswords', name: 'Crosswords' },
      { id: 'word-puzzles', name: 'Word puzzles' },
      { id: 'anagrams', name: 'Anagrams' },
      { id: 'spelling', name: 'Spelling', inMore: true }
    ]
  },
  {
    id: 'geography', name: 'Geography', art: 'geo', description: 'Explore the world through flags and airports.',
    subcategories: [
      { id: 'flags', name: 'Flags' },
      { id: 'countries', name: 'Countries' },
      { id: 'capitals', name: 'Capitals' },
      { id: 'maps', name: 'Maps' },
      { id: 'aviation', name: 'Aviation' },
      { id: 'world-regions', name: 'World regions', inMore: true }
    ]
  },
  {
    id: 'logic', name: 'Logic', art: 'logic', description: 'A home for future puzzles and brain teasers.',
    subcategories: [
      { id: 'sudoku', name: 'Sudoku' },
      { id: 'numbers', name: 'Numbers' },
      { id: 'patterns', name: 'Patterns' },
      { id: 'deduction', name: 'Deduction', inMore: true }
    ]
  }
];

// Confirmed titles and destinations come from the repository's root index.html.
const games = [
  { id: 'mumla', name: 'Mumla', category: 'words', tags: ['daily', 'word-puzzles'], art: 'words', description: 'Guess today’s Swedish word. Five letters, six tries.', url: location.hostname === 'disco-games-git-disco-20-disco8.vercel.app' ? '/play/mumla' : 'https://mumla.disco.games/' },
  { id: 'career', name: 'Guess the Career', category: 'sport', tags: ['football'], art: 'sport', description: 'Guess the footballer from their club history.', url: location.hostname === 'disco-games-git-disco-20-disco8.vercel.app' ? '/play/guess-the-career?mode=play' : 'https://guessthecareer.disco.games/' },
  { id: 'flag', name: 'Flag Quiz', category: 'geography', tags: ['flags'], art: 'flag', description: 'Recognize flags from around the world.', url: location.hostname === 'disco-games-git-disco-20-disco8.vercel.app' ? '/play/flag-quiz?mode=play' : 'https://flagquiz.disco.games/' },
  { id: 'airport', name: 'Guess the Airport', category: 'geography', tags: ['aviation'], art: 'airport', description: 'Identify the airport from its runway layout.', url: location.hostname === 'disco-games-git-disco-20-disco8.vercel.app' ? '/play/guess-the-airport' : 'https://airports.disco.games/' }
];
