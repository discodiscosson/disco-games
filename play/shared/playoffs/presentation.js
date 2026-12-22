// Display-only helpers. The server remains the sole authority on scores.
const regions = new Intl.DisplayNames(['en'], {type:'region'});
const countries = new Map();
for (const code of 'AD AE AF AL AM AO AR AT AU AZ BA BB BD BE BF BG BH BI BJ BN BO BR BS BT BW BY CA CD CF CG CH CI CL CM CN CO CR CU CV CY CZ DE DJ DK DO DZ EC EE EG ER ES ET FI FJ FR GA GB GE GH GM GN GQ GR GT GW GY HK HN HR HT HU ID IE IL IN IQ IR IS IT JM JO JP KE KG KH KM KP KR KW KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MG MK ML MM MN MR MT MU MV MX MY MZ NA NE NG NI NL NO NP NZ OM PA PE PH PK PL PS PT PY QA RO RS RU RW SA SD SE SG SI SK SL SN SO SR SS SV SY TD TG TH TJ TL TN TR TT TW TZ UA UG US UY UZ VE VN XK YE ZA ZM ZW'.split(' ')) {
  countries.set(regions.of(code).toLowerCase(), code);
}
for (const [name, code] of Object.entries({
  'usa':'US','united states of america':'US','great britain':'GB','uk':'GB','rep. of ireland':'IE',
  'republic of ireland':'IE','czech republic':'CZ','ivory coast':'CI','côte d’ivoire':'CI','cape verde':'CV',
  'south korea':'KR','korea republic':'KR','north korea':'KP','korea dpr':'KP','iran':'IR',
  'dr congo':'CD','d.r. congo':'CD','congo dr':'CD','congo':'CG','china pr':'CN','turkey':'TR',
  'north macedonia':'MK','macedonia':'MK','swaziland':'SZ','eswatini':'SZ','burma':'MM',
  'chinese taipei':'TW','palestine':'PS','vietnam':'VN','russia':'RU','uae':'AE'
})) countries.set(name, code);
const subdivisions = {'england':'gbeng','scotland':'gbsct','wales':'gbwls'};
export function countryFlag(team) {
  const name = String(team ?? '').trim().toLowerCase();
  if (Object.hasOwn(subdivisions,name)) return String.fromCodePoint(0x1f3f4,...[...subdivisions[name]].map(c=>0xe0000+c.charCodeAt(0)),0xe007f);
  // Northern Ireland has no Unicode national flag; use a neutral marker rather than the wrong flag.
  const code = countries.get(name);
  return code ? String.fromCodePoint(...[...code].map(c=>0x1f1e6+c.charCodeAt(0)-65)) : '';
}
export function nationalTournament(sport, tournament) {
  return sport.groups.some(([label, ids]) => label === 'National teams' && ids.includes(tournament));
}
// Optional server-provided, public team colors. Never infer a club's colors from its initials.
export function teamPalette(match,slot) {
  const colors = match?.team_colors?.[slot];
  return Array.isArray(colors) && colors.length > 0 && colors.length <= 8 && colors.every(c=>typeof c==='string' && /^#[0-9a-f]{6}$/i.test(c)) ? colors.slice(0,2) : [];
}
export function stageLabel(stage) {
  const s = String(stage);
  if (/round of (\d+)/i.test(s)) return 'R'+s.match(/round of (\d+)/i)[1];
  if (/quarter.?final/i.test(s)) return 'QF';
  if (/semi.?final/i.test(s)) return 'SF';
  if (/^(grand |nba |stanley cup )?finals?$/i.test(s)) return 'F';
  if (/first round|round 1/i.test(s)) return 'R1';
  if (/second round|round 2/i.test(s)) return 'R2';
  return s;
}
export function sortedEditions(items) {
  return [...items].sort((a,b)=>b.season.localeCompare(a.season,'en',{numeric:true}));
}
export function editionStatus(e) {
  if (e.best === e.maximum) return 'perfect';
  if (Number.isInteger(e.best) && e.maximum-e.best===1) return 'near';
  if (Number.isInteger(e.best)) return 'played';
  return 'unplayed';
}
export function resultNavigation(editions,currentId) {
  const current = editions.find(e=>e.id===currentId);
  if (!current) return {next:null,random:[]};
  const items = sortedEditions(editions.filter(e=>e.tournament===current.tournament));
  const next = items[items.findIndex(e=>e.id===currentId)+1] ?? null;
  const others = items.filter(e=>e.id!==currentId);
  const remaining = others.filter(e=>e.best!==e.maximum);
  return {next,random:remaining.length?remaining:others};
}
// The audited football_playoffs.snapshot returns the same winner string used by
// sport_choose/sport_revise to score a pick, and only returns it after completion.
// Historical opponents are not necessarily the user's predicted opponents.
export function assessments(data) {
  if (data?.finished !== true || !Array.isArray(data.matches) ||
      !Number.isInteger(data.maximum) || data.maximum < 1 ||
      data.matches.length !== data.maximum || !Number.isInteger(data.points) ||
      data.points < 0 || data.points > data.maximum) return null;
  if (data.matches.some(m=>typeof m?.winner!=='string' || !m.winner.trim() ||
      typeof m.choice!=='string' || !m.choice.trim())) return null;
  const rows=data.matches.map(m=>({winner:m.winner,correct:m.choice===m.winner}));
  return rows.filter(r=>r.correct).length===data.points ? rows : null;
}
// These are existing finished-snapshot fields, not fabricated match metadata.
export function historicalDetails(data, index) {
  if (data?.finished !== true) return null;
  const m=data.matches?.[index];
  if (!m) return null;
  const text=value=>typeof value==='string'?value.trim():'';
  const teams=Array.isArray(m.historical_teams)&&m.historical_teams.length===2 &&
    m.historical_teams.every(t=>typeof t==='string'&&t.trim())?m.historical_teams.map(text):[];
  return {teams,score:text(m.score),note:text(m.note)};
}
