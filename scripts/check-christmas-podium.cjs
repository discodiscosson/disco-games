const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
function checkHats(source, css, svg) {
  const section = (start,end) => source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
  let now = Date.parse('2026-12-24T09:32:00Z');
  const clock={now:()=>now,parse:Date.parse};
  const api = new Function('Date','escapeRankingText','leaderboardSources','completionGameNames','boardName','rankingOverallAward','rankingIdentity',
    section('// Christmas 2026:','function boardTopEntries')+'\nreturn {boardAvatar,boardChristmasHat,boardPodium};'
  )(clock,s=>s,{overall:{unit:'points'},sudoku:{unit:'points'}},{},e=>e.name,()=>'',e=>e.name);
  const carl={profileId:'cccccccccccccccccccccccccccccccc',name:'Carl Larsson',initials:'CL',pos:3,score:'731'};
  const boogie={profileId:'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',name:'Boogie',initials:'B',pos:2,score:'826'};
  const first={profileId:'a'.repeat(32),name:'David',initials:'DL',pos:1,score:'1,209'};
  const count = html => (html.match(/data-christmas-hat/g)||[]).length;
  const podium=()=>api.boardPodium([first,boogie,carl],true);
  assert.equal(count(podium()),3);
  assert.match(podium(),/data-christmas-hat>DL<\/span>/);
  assert.match(podium(),/boards-crown/);
  assert.match(podium(),/data-christmas-hat>CL<\/span>/);
  assert.match(podium(),/data-christmas-hat>B<\/span>/);
  assert.equal(count(api.boardAvatar(carl)),0);
  assert.equal(count(api.boardPodium([first,boogie,carl],false,'sudoku')),3);
  assert.equal(count(api.boardPodium([first],false)),1);
  assert.equal(count(api.boardPodium([first,{...boogie,pos:1},carl],false)),3);
  assert.equal(count(api.boardPodium([first,boogie,carl,{name:'Fourth',initials:'F',pos:4,score:'1'}],false)),3);
  assert.equal(count(api.boardPodium([first,{...boogie,profileId:null}],false)),2);
  assert.equal(api.boardChristmasHat(Date.parse('2026-12-23T22:59:59Z')),false);
  assert.equal(api.boardChristmasHat(Date.parse('2026-12-23T23:00:00Z')),true);
  assert.equal(api.boardChristmasHat(Date.parse('2026-12-26T22:59:59Z')),true);
  now=Date.parse('2026-12-26T23:00:00Z');assert.equal(count(podium()),0);
  now=Date.parse('2027-12-24T12:00:00Z');assert.equal(count(podium()),0);
  assert.match(css,/\.boards-podium \.boards-avatar\[data-christmas-hat\]::after/);
  assert.ok(css.includes('url("/mobile-shell/santa-hat.svg")'));
  assert.ok(svg.startsWith('<svg')&&svg.includes('</svg>'));
  return 'Christmas podium PASS: all visible podium avatars including tied leaders and individual game boards, crown retained, non-podium avatars unchanged, Stockholm date boundaries';
}
const root=path.join(__dirname,'..');
console.log(checkHats(...['mobile-shell/rankings.js','mobile-shell/shell.css','mobile-shell/santa-hat.svg'].map(p=>fs.readFileSync(path.join(root,p),'utf8'))));
