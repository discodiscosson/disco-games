import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const catalog = [...read('mobile-shell/catalog.js').matchAll(/id: '([^']+)'.*?url: '\/play\/([a-z0-9-]+)'/g)];
const rankings = read('mobile-shell/rankings.js');
let count = 0;
for (const [, id, dir] of catalog) {
  if (id === 'mumla') continue; // Swedish Mumla is deliberately excluded.
  const path = /^(football|hockey|basketball)-play-offs$/.test(dir)
    ? 'play/shared/playoffs/pages/' + dir.replace('-play-offs', '') + '.html'
    : 'play/' + dir + '/index.html';
  const page = read(path);
  const header = page.match(/<(header|nav)\b[^>]*class="(?:game-header|top)"[^>]*>[\s\S]*?<\/\1>/)?.[0];
  const link = header?.match(/<a\b[^>]*\bgame-leaderboard\b[^>]*>Leaderboard<\/a>/g);
  if (!header || link?.length !== 1 || !link[0].includes('href="/#rankings/' + id + '"') ||
      !header.match(/<a\b[^>]*\bgame-leaderboard\b[^>]*>Leaderboard<\/a>\s*<\/(header|nav)>$/)) {
    throw Error('Leaderboard must be last in the game header: ' + path);
  }
  if (!header.includes('/#games') || !page.includes('/play/shared/game-frame.css?v=1') ||
      !page.match(/class="metrics"/)) throw Error('Missing standard game frame: ' + path);
  if (!rankings.includes(id + ': { rpc:') && !rankings.includes("'" + id + "': { rpc:")) {
    throw Error('Missing ranking source: ' + id);
  }
  count++;
}
if (!count || count !== catalog.length - 1) throw Error('Game frame coverage mismatch');
const scripts = [
  'capitals/game.js','countries/game.js','elements/game.js','f1-tracks/game.js',
  'flag-quiz/game.js','football-kits/game.js','football-stadiums/game.js',
  'guess-the-airport/game.js','guess-the-airport/live-game.js','guess-the-airport/read-preview.js',
  'guess-the-artist/game.js','guess-the-career/game.js','guess-the-movie/game.js',
  'guess-the-war/game.js','mlb-ballparks/game.js','mumla-eng/game.js',
  'team-colors-shared/game.js','us-elections/game.js','us-states/game.js','shared/playoffs/game.js'
];
for (const script of scripts) {
  const result = spawnSync(process.execPath, ['--input-type=module','--check'], {input:read('play/' + script),encoding:'utf8'});
  if (result.status !== 0) throw Error('Invalid game script: ' + script + '\n' + result.stderr);
}
console.log('Verified shared game frame for ' + count + ' games and syntax for ' + scripts.length + ' scripts.');
