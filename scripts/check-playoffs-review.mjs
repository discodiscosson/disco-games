import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const source=readFileSync(new URL('../play/shared/playoffs/presentation.js',import.meta.url),'utf8');
const {countryFlag,editionStatus,resultNavigation,assessments,teamPalette,stageLabel,historicalDetails}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
assert.equal(countryFlag('Switzerland'),'🇨🇭');
assert.equal(countryFlag('Poland'),'🇵🇱');
assert.equal(countryFlag('Republic of Ireland'),'🇮🇪');
assert.equal(countryFlag('Cleveland Cavaliers'),'');
assert.equal(editionStatus({best:14,maximum:15}),'near');
assert.equal(editionStatus({best:7,maximum:7}),'perfect');
assert.equal(editionStatus({best:null,maximum:7}),'unplayed');
assert.equal(editionStatus({best:4,maximum:7}),'played');
assert.equal(stageLabel('Round of 16'),'R16');
assert.equal(stageLabel('Quarter-finals'),'QF');
assert.deepEqual(teamPalette({team_colors:[['#123abc','#ffffff']]},0),['#123abc','#ffffff']);
assert.deepEqual(teamPalette({team_colors:[['url(invalid)']]},0),[]);
const editions=[{id:'a',tournament:'euro',season:'2020',best:15,maximum:15},{id:'b',tournament:'euro',season:'2016',best:14,maximum:15},{id:'c',tournament:'euro',season:'2012',best:null,maximum:7},{id:'d',tournament:'wc',season:'2014'}];
assert.equal(resultNavigation(editions,'b').next.id,'c');
assert.deepEqual(resultNavigation(editions,'b').random.map(e=>e.id),['c']);
assert.equal(resultNavigation(editions,'c').next,null);
// Mirrors the actual database snapshot: winner, historical_teams, score, legs, note.
const matches=[
  {choice:'Switzerland',winner:'Poland',historical_teams:['Switzerland','Poland'],score:'1–1 (5–4 pens)',note:'Penalty shootout'},
  {choice:'Portugal',winner:'Portugal',historical_teams:['Croatia','Portugal'],score:'0–1'},
  // A wrong feeder pick can make the historical winner absent from the predicted matchup.
  {choice:'Switzerland',winner:'Portugal',teams:['Switzerland','Wales'],historical_teams:['Poland','Portugal'],score:'1–1'}
];
const finished={finished:true,maximum:3,points:1,matches};
assert.deepEqual(assessments(finished),[{winner:'Poland',correct:false},{winner:'Portugal',correct:true},{winner:'Portugal',correct:false}]);
assert.deepEqual(historicalDetails(finished,0),{teams:['Switzerland','Poland'],score:'1–1 (5–4 pens)',note:'Penalty shootout'});
assert.equal(historicalDetails({...finished,finished:false},0),null);
assert.equal(assessments({...finished,finished:false}),null);
assert.equal(assessments({...finished,points:2}),null);
assert.equal(assessments({finished:true,maximum:1,points:1,matches:[{choice:'a'}]}),null);
assert.deepEqual(assessments({finished:true,maximum:1,points:1,matches:[{choice:'a',winner:'a'}]}),[{winner:'a',correct:true}]);
assert.deepEqual(assessments({finished:true,maximum:1,points:0,matches:[{choice:'a',winner:'b'}]}),[{winner:'b',correct:false}]);
console.log('Play-offs presentation helpers passed.');
