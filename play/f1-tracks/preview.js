// Synthetic layout preview only. No Supabase requests, real answers or saved scores.
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 310 235">
  <path fill="none" stroke-linejoin="round" id="loop"
    d="M37 213H245Q292 213 292 160V132Q292 118 270 112L207 88Q190 83 200 65L219 35Q224 23 207 18L181 12Q161 7 151 25L122 67Q114 80 96 73L65 59Q43 50 38 68L19 110Q11 127 26 135L66 154Q80 161 67 179Z"/>
  <use href="#loop" stroke="#17131f" stroke-width="14"/>
  <use href="#loop" stroke="#787583" stroke-width="9"/>
  <path fill="white" stroke="#17131f" d="M118 204h9v18h-9z"/>
  <path fill="#17131f" d="M118 204h4v6h-4zM122 210h5v6h-5zM118 216h4v6h-4z"/>
  <path stroke="#ff55ac" fill="none" stroke-width="4" d="M145 229h34l-8 -7m8 7l-8 5"/>
</svg>`;
const samples = Array.from({length:51}, (_,i) => ({
  answer: 'Demo Circuit ' + (i + 1), country: 'Demo Land', years: '2001–2010',
}));
let current, streak = 0, best = 0;
const normalized = text => (text || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const progress = () => ({
  completed: 51 - samples.length, total: 51, current_streak: streak, best_streak: best,
});
export const preview = {
  account: () => true,
  names: () => samples.map(({answer:label,country}) => ({label,country,search:label})),
  start() {
    current = samples[0];
    return { ...progress(), done: !current, round_id: 'preview', is_current:false,
      metres: 4210, corners: 7, first_gp: 2001, image: 'data:image/svg+xml;base64,' + btoa(svg) };
  },
  guess(_, value) {
    const correct = normalized(current.answer) === normalized(value);
    streak = correct ? streak + 1 : 0;
    best = Math.max(best, streak);
    samples.shift();
    if (!correct) samples.push(current);
    return { ...progress(), ...current, status: correct ? 'correct' : value ? 'wrong' : 'skip' };
  },
};
