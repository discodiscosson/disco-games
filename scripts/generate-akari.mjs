// Akari generator and exact bounded solution counter. Never commit production banks/seeds.
export function graph(clues,n){
 if(![7,10].includes(n)||clues.length!==n*n||!/^[.X0-4]+$/.test(clues))throw Error('Invalid clues');
 const white=[],segments=[],around=[],sight=Array.from({length:n*n},()=>[]);
 const adjacent=i=>[i-n,i+n,i%n?i-1:-1,i%n<n-1?i+1:-1].filter(j=>j>=0&&j<n*n);
 for(let i=0;i<n*n;i++){
  if(clues[i]!=='.'){if(clues[i]!=='X')around.push({i,cells:adjacent(i).filter(j=>clues[j]==='.'),count:Number(clues[i])});continue;}
  white.push(i);sight[i].push(i);
  for(const [dr,dc] of [[-1,0],[1,0],[0,-1],[0,1]]){
   for(let r=Math.floor(i/n)+dr,c=i%n+dc;r>=0&&r<n&&c>=0&&c<n&&clues[r*n+c]==='.';r+=dr,c+=dc)sight[i].push(r*n+c);
  }
  for(const step of [1,n]){
   if(step===1?i%n!==0&&clues[i-1]==='.':i>=n&&clues[i-n]==='.')continue;
   const a=[];for(let j=i;j<n*n&&clues[j]==='.'&&(step!==1||Math.floor(j/n)===Math.floor(i/n));j+=step)a.push(j);
   segments.push(a);
  }
 }
 return {white,segments,around,sight};
}
export function solve(clues,n,limit=2,nodeLimit=200000){
 const g=graph(clues,n),constraints=[...g.segments.map(a=>[a,0,1]),...g.white.map(i=>[g.sight[i],1,g.sight[i].length]),...g.around.map(x=>[x.cells,x.count,x.count])],answers=[];
 let nodes=0;
 function visit(a){
  if(answers.length>=limit)return;
  if(++nodes>nodeLimit)throw Error('Search budget exceeded');
  let change=true;
  while(change){
   change=false;
   for(const [cells,min,max] of constraints){
    let on=0;const free=[];
    for(const i of cells){if(a[i]===1)on++;else if(a[i]===-1)free.push(i);}
    if(on>max||on+free.length<min)return;
    const value=on===max?0:on+free.length===min?1:-1;
    if(value!==-1&&free.length){for(const i of free)a[i]=value;change=true;}
   }
  }
  let best=null,small=Infinity;
  for(const [cells,min] of constraints){
   if(min===0)continue;
   let on=0;const free=[];
   for(const i of cells){if(a[i]===1)on++;else if(a[i]===-1)free.push(i);}
   if(on<min&&free.length<small){best=free;small=free.length;}
  }
  const i=best?.[0]??g.white.find(i=>a[i]===-1);
  if(i===undefined){answers.push(Array.from(a,v=>v===1?'1':'0').join(''));return;}
  for(const v of [1,0]){const next=a.slice();next[i]=v;visit(next);if(answers.length>=limit)return;}
 }
 const a=new Int8Array(n*n);for(const i of g.white)a[i]=-1;visit(a);return answers;
}
export function valid(clues,n,solution){
 const g=graph(clues,n);if(solution.length!==n*n||!/^[01]+$/.test(solution))return false;
 if(Array.from(solution).some((v,i)=>v==='1'&&clues[i]!=='.'))return false;
 const count=a=>a.reduce((s,i)=>s+Number(solution[i]),0);
 return g.segments.every(a=>count(a)<=1)&&g.white.every(i=>count(g.sight[i])>0)&&g.around.every(x=>count(x.cells)===x.count);
}
function rng(seed){let x=seed>>>0;return ()=>{x=(x+0x6D2B79F5)>>>0;let t=x;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;};}
function shuffle(a,r){a=[...a];for(let i=a.length-1;i>0;i--){let j=Math.floor(r()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
export function generate(n,seed){
 const r=rng(seed);
 for(let attempt=0;attempt<400;attempt++){
  const cells=Array.from({length:n*n},()=>r()<(n===7?.24:.27)?'X':'.');
  const g=graph(cells.join(''),n);
  if(g.white.length<n*n*.58||g.white.length>n*n*.82)continue;
  const bulbs=new Set(),lit=new Set();
  for(const i of shuffle(g.white,r)){if(!lit.has(i)){bulbs.add(i);for(const j of g.sight[i])lit.add(j);}}
  const solution=cells.map((_,i)=>bulbs.has(i)?'1':'0').join('');
  for(let i=0;i<cells.length;i++)if(cells[i]==='X'){
   const adjacent=[i-n,i+n,i%n?i-1:-1,i%n<n-1?i+1:-1];
   cells[i]=String(adjacent.filter(j=>bulbs.has(j)).length);
  }
  let clues=cells.join('');
  try{
   let answers=solve(clues,n);
   if(answers.length!==1||answers[0]!==solution)continue;
   // Remove some wall numbers while retaining exactly one solution.
   const walls=shuffle(cells.map((v,i)=>v==='.'?-1:i).filter(i=>i>=0),r);
   for(const i of walls.slice(0,Math.floor(walls.length*.55))){
    const old=cells[i];cells[i]='X';const next=cells.join('');
    if(solve(next,n).length!==1)cells[i]=old;
   }
   clues=cells.join('');answers=solve(clues,n);
   if(answers.length===1&&answers[0]===solution&&valid(clues,n,solution))return {clues,solution};
  }catch(e){if(e.message!=='Search budget exceeded')throw e;}
 }
 throw Error('Could not generate unique Akari puzzle');
}
export function bank(n,count,seeds){
 const out=[],seen=new Set();
 for(const seed of seeds){if(out.length===count)break;const p=generate(n,seed);if(seen.has(p.clues))continue;seen.add(p.clues);out.push(p);}
 if(out.length!==count)throw Error('Insufficient unique puzzles');
 for(const p of out){const a=solve(p.clues,n);if(a.length!==1||a[0]!==p.solution||!valid(p.clues,n,p.solution))throw Error('Verification failed');}
 return out;
}
