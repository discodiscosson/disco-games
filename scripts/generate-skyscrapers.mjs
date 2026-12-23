// Offline Skyscrapers puzzle generator. No runtime dependencies.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
export function visible(row) {
  let tallest=0,count=0;
  for(const height of row) if(height>tallest){tallest=height;count++;}
  return count;
}
const permutationCache=new Map();
function permutations(n) {
  if(permutationCache.has(n))return permutationCache.get(n);
  const out=[];
  function walk(row,mask){
    if(row.length===n){out.push(row);return;}
    for(let i=1;i<=n;i++)if(!(mask&(1<<i)))walk([...row,i],mask|(1<<i));
  }
  walk([],0);permutationCache.set(n,out);return out;
}
export function cluesFor(grid) {
  const n=grid.length,cols=Array.from({length:n},(_,c)=>grid.map(row=>row[c]));
  return {top:cols.map(visible),bottom:cols.map(c=>visible([...c].reverse())),
    left:grid.map(visible),right:grid.map(r=>visible([...r].reverse()))};
}
export function solve(n, clues, limit=2) {
  if(![4,6].includes(n)||!Number.isInteger(limit)||limit<1||
    !['top','bottom','left','right'].every(k=>Array.isArray(clues[k])&&clues[k].length===n&&clues[k].every(x=>Number.isInteger(x)&&x>=0&&x<=n)))throw Error('Invalid puzzle');
  const perms=permutations(n).map(p=>({p,a:visible(p),b:visible([...p].reverse())}));
  const fits=(p,a,b)=>(!a||p.a===a)&&(!b||p.b===b);
  const rows=clues.left.map((a,i)=>perms.filter(p=>fits(p,a,clues.right[i])).map(x=>x.p));
  const cols=clues.top.map((a,i)=>perms.filter(p=>fits(p,a,clues.bottom[i])).map(x=>x.p));
  const solutions=[];
  function visit(grid,options){
    if(solutions.length>=limit)return;
    const r=grid.length;
    if(r===n){solutions.push(grid);return;}
    for(const row of rows[r]){
      const next=options.map((opts,c)=>opts.filter(p=>p[r]===row[c]));
      if(next.every(opts=>opts.length))visit([...grid,row],next);
      if(solutions.length>=limit)return;
    }
  }
  visit([],cols);return solutions;
}
function rng(seed) {
  let s=seed>>>0;
  return ()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};
}
function shuffle(a,random){a=[...a];for(let i=a.length-1;i>0;i--){let j=Math.floor(random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
// Random Latin squares, not just row/column permutations of a cyclic square.
function randomLatin(n,random) {
  const perms=permutations(n);
  function visit(grid,masks){
    if(grid.length===n)return grid;
    for(const row of shuffle(perms.filter(row=>row.every((v,c)=>!(masks[c]&(1<<v)))),random)){
      const answer=visit([...grid,row],masks.map((v,c)=>v|(1<<row[c])));
      if(answer)return answer;
    }
  }
  return visit([],Array(n).fill(0));
}
// Exhaustive 4x4 enumeration provides an independent uniqueness oracle.
export function normalPool(){
  const groups=new Map();
  function walk(grid,masks){
    if(grid.length===4){
      const clues=cluesFor(grid),key=JSON.stringify(clues);
      if(groups.has(key))groups.set(key,null);
      else groups.set(key,{size:4,clues,solution:grid.flat().join('')});
      return;
    }
    for(const row of permutations(4)){
      if(row.some((v,c)=>masks[c]&(1<<v)))continue;
      walk([...grid,row],masks.map((v,c)=>v|(1<<row[c])));
    }
  }
  walk([],Array(4).fill(0));
  return [...groups.values()].filter(Boolean);
}
export function generate(n,seed) {
  if(![4,6].includes(n))throw Error('Unsupported size');
  const random=rng(seed);
  for(let attempt=0;attempt<500;attempt++){
    const grid=randomLatin(n,random),clues=cluesFor(grid),solutions=solve(n,clues);
    if(solutions.length!==1||solutions[0].flat().join('')!==grid.flat().join(''))continue;
    return {size:n,clues,solution:grid.flat().join('')};
  }
  throw Error('Could not generate unique puzzle');
}
export function bank(n,count,seed){
  if(![4,6].includes(n)||!Number.isInteger(count)||count<1||count>1000)throw Error('Invalid bank size');
  const random=rng(seed),out=[],seen=new Set(),answers=new Set();
  if(n===4){
    const pool=shuffle(normalPool(),random);
    if(count>pool.length)throw Error('Only '+pool.length+' unique fully-clued Normal grids exist');
    out.push(...pool.slice(0,count));
  }else{
    for(let i=0;i<count*100&&out.length<count;i++){
      const p=generate(n,Math.floor(random()*4294967296)),key=JSON.stringify(p.clues);
      if(!seen.has(key)&&!answers.has(p.solution)){seen.add(key);answers.add(p.solution);out.push(p);}
    }
  }
  if(out.length!==count)throw Error('Not enough distinct puzzles');
  seen.clear();answers.clear();
  for(const p of out){
    const key=JSON.stringify(p.clues),solutions=solve(n,p.clues);
    if(seen.has(key)||answers.has(p.solution)||solutions.length!==1||solutions[0].flat().join('')!==p.solution)throw Error('Bank verification failed');
    seen.add(key);answers.add(p.solution);
  }
  return out;
}
export function selfTest(){
  assert.equal(visible([2,1,4,3]),2);
  assert.equal(visible([4,3,2,1]),1);
  assert.equal(visible([1,2,3,4]),4);
  assert.equal(solve(4,{top:[0,0,0,0],bottom:[0,0,0,0],left:[0,0,0,0],right:[0,0,0,0]}).length,2);
  assert.equal(solve(4,{top:[1,1,1,1],bottom:[0,0,0,0],left:[0,0,0,0],right:[0,0,0,0]}).length,0);
  for(const n of [4,6])for(let i=0;i<30;i++){
    const p=generate(n,20261223+i*7919+n);
    const s=solve(n,p.clues);
    assert.equal(s.length,1);assert.equal(s[0].flat().join(''),p.solution);
  }
  assert.equal(normalPool().length,372);
  console.log('Skyscrapers: 60 generated puzzles passed uniqueness checks; 372 distinct uniquely solvable Normal grids.');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  if(process.argv[2]==='--test')selfTest();
  else {
    const n=Number(process.argv[2]||4),count=Number(process.argv[3]||1),seed=Number(process.argv[4]||20261223);
    if(!Number.isInteger(count)||count<1||count>1000)throw Error('Invalid count');
    if(!process.argv[4])throw Error('Supply an explicit seed for offline testing. Never publish the production seed or bank.');
    console.log(JSON.stringify(bank(n,count,seed),null,2));
  }
}
