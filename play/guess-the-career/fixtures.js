export const leagues = [
  ['Premier League', ['Arsenal', 'Liverpool']],
  ['La Liga', ['Real Sociedad', 'Valencia']],
  ['Serie A', ['Atalanta', 'Bologna']],
  ['Bundesliga', ['Freiburg', 'Werder Bremen']],
  ['Ligue 1', ['Lille', 'Rennes']],
  ['Allsvenskan', ['Malmö FF', 'IFK Göteborg']]
];

const clubs = leagues.flatMap(([, teams]) => teams);

export const players = [
  ['Álex Ahlström', 1], ['Álex Bergqvist', 3], ['Alex Calderón', 6], ['Alex Dávila', 12], ['Alex Eström', 20],
  ['Alex Farah', 3], ['Alex Gutiérrez', 6], ['Alex Holm', 12], ['Alex Jørgensen', 1],
  ['Leon Núñez', 3], ['Sami Söderberg', 6], ['Mikaël Åström', 20]
].map(([name, count], index) => {
  const age = Math.max(count, 7);
  const rows = Array.from({ length: count }, (_, row) => {
    const year = 2025 - age + row;
    const team = row === count - 1 ? clubs[index] : clubs[(index + row + 1) % clubs.length];
    const apps = 14 + (row * 11 + index * 3) % 66;
    const goals = (row * 5 + index) % 19;
    return { years: `${year}–${year + 1}`, team, apps, goals };
  });
  return { name, rows, club: clubs[index], easy: index % 3 !== 2 };
});
