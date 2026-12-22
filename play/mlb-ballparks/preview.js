// Synthetic layout preview only. No Supabase requests, real answers or saved scores.
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 250 250">
  <path fill="#29864a" stroke="#17131f" stroke-width="2" d="M20 105Q44 32 125 15Q206 32 230 105L125 230Z"/>
  <path fill="none" stroke="#fff" d="M20 105L125 230L230 105M85 182L125 142L165 182"/>
  <circle cx="125" cy="184" r="5" fill="#ca8b50"/>
</svg>`;
const distances = [[355,28,97],[368,62,51],[400,125,14],[368,188,51],[353,222,97]]
  .map(([ft,x,y],i) => ({ft,x,y,center:i===2}));
const samples = Array.from({length:30}, (_,i) => ({
  answer: 'Demo Park ' + (i + 1), team: 'Demo Team ' + (i + 1),
  city: 'Demo City', opened: 2001, capacity_label: '40,000',
}));
let current, streak = 0, best = 0;
const normalized = text => (text || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const progress = () => ({
  completed: 30 - samples.length, total: 30, current_streak: streak, best_streak: best,
});
export const preview = {
  account: () => true,
  names: () => samples.flatMap(({answer,team}) => [answer,team].map(label => ({label,search:label}))),
  start() {
    current = samples[0];
    return { ...progress(), done: !current, round_id: 'preview', league: 'NL', distances,
      center: 400, opened: current?.opened, capacity_label: current?.capacity_label, image: 'data:image/svg+xml;base64,' + btoa(svg) };
  },
  hint: (_, key) => String(current[key]),
  guess(_, value) {
    const correct = [current.answer,current.team].some(name => normalized(name) === normalized(value));
    streak = correct ? streak + 1 : 0;
    best = Math.max(best, streak);
    samples.shift();
    if (!correct) samples.push(current);
    return { ...progress(), ...current, status: correct ? 'correct' : value ? 'wrong' : 'skip' };
  },
};
