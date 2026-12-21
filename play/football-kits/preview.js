// The supplied design example only. No account, scheduled data or production writes.
const kits = ['home', 'away', 'third'].map((kind, i) => {
  const color = ['#2071cd', '#fff', '#2b2932'][i],
    trim = ['#fff', '#2071cd', '#ff78ae'][i];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 135"><g fill="${color}" stroke="#17131f" stroke-width="3" stroke-linejoin="round"><path d="M5 19 39 3h22l34 16-9 20-10-4v44H24V35L14 39Z"/><path d="M39 4q11 8 22 0" fill="none" stroke="${trim}"/><path d="M24 82h52l2 20H54l-4-7-4 7H22Z"/><rect x="28" y="107" width="13" height="24" rx="2"/><rect x="59" y="107" width="13" height="24" rx="2"/></g></svg>`;
  return { kind, src: 'data:image/svg+xml,' + encodeURIComponent(svg) };
});
const label = 'Everton',
  league = 'Premier League';
let completed = 0;
const progress = () => ({ completed, current_streak: completed, best_streak: completed });
export const preview = {
  account: () => true,
  names: () => [{ label, league, aliases: ['Everton F.C.'] }],
  start: () => ({ ...progress(), kits, done: !!completed, round_id: 'preview' }),
  guess: (_, value) => {
    const correct = /^everton( f\.c\.)?$/i.test(value);
    if (correct) completed = 1;
    return {
      ...progress(),
      status: !value ? 'skip' : correct ? 'correct' : 'wrong',
      answer: label,
      league,
      country: 'England',
      stadium: 'Hill Dickinson Stadium',
    };
  },
};
