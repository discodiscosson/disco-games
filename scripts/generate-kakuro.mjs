// Kakuro: -1=open, nonnegative=right sum*100+down sum. Never commit production banks/seeds.
const FULL=1022;
const bits=m=>Array.from({length:9},(_,i)=>i+1).filter(d=>m&(1<<d));
export function runs(clues,n){
 if(![7,10].includes(n)||!Array.isArray(clues)||clues.length!==n*n||clues.some(x=>!Number.isInteger(x)||x< -1||x>4545))throw Error('Invalid clues');
 const open=[],out=[],membership=Array.from({length:n*n},()=>[]);
 for(let i=0;i<clues.length;i++){
  if(clues[i]===-1){open.push(i);continue;}
  for(const [step,sum] of [[1,Math.floor(clues[i]/100)],[n,clues[i]%100]]){
   const cells=[];
   for(let j=i+step;j<n*n&&(step!==1||Math.floor(j/n)===Math.floor(i/n))&&clues[j]===-1;j+=step)cells.push(j);
   if(!cells.length){if(sum)throw Error('Orphan clue');continue;}
   if(cells.length<2||cells.length>9||sum<cells.length*(cells.length+1)/2||sum>cells.length*(19-cells.length)/2)throw Error('Invalid run');
   const idx=out.length;out.push({cells,sum});for(const j of cells)membership[j].push(idx);
  }
 }
 if(!open.length||open.some(i=>membership[i].length!==2))throw Error('Unclued cell');
 return {open,runs:out,membership};
}
const cache=new Map();
function permutations(k,sum){
 const key=k+':'+sum;if(cache.has(key))return cache.get(key);
 const out=[];
 function walk(a,mask,left){if(a.length===k){if(!left)out.push(a);return;}
  if(left<k-a.length||left>9*(k-a.length))return;
  for(let d=1;d<=9;d++)if(!(mask&(1<<d))&&d<=left)walk([...a,d],mask|(1<<d),left-d);
 }
 walk([],0,sum);cache.set(key,out);return out;
}
export function solve(clues,n,limit=2,nodeLimit=20000){
 const g=runs(clues,n),poss=g.runs.map(r=>permutations(r.cells.length,r.sum)),answers=[];let nodes=0;
 function visit(dom,options){
  if(answers.length>=limit)return;
  if(++nodes>nodeLimit)throw Error('Search budget exceeded');
  let changed=true;
  while(changed){changed=false;
   for(let k=0;k<g.runs.length;k++){
    const cells=g.runs[k].cells,viable=options[k].filter(p=>p.every((d,i)=>dom[cells[i]]&(1<<d)));
    if(!viable.length)return;options[k]=viable;
    const support=cells.map(()=>0);
    for(const p of viable)for(let i=0;i<p.length;i++)support[i]|=1<<p[i];
    for(let i=0;i<cells.length;i++){const j=cells[i],next=dom[j]&support[i];if(!next)return;if(next!==dom[j]){dom[j]=next;changed=true;}}
   }
  }
  let best=-1,size=10;
  for(const i of g.open){const k=bits(dom[i]).length;if(k>1&&k<size){best=i;size=k;}}
  if(best<0){answers.push(clues.map((x,i)=>x===-1?bits(dom[i])[0]:0).join(''));return;}
  for(const d of bits(dom[best])){const next=dom.slice();next[best]=1<<d;visit(next,options.slice());if(answers.length>=limit)return;}
 }
 visit(clues.map(x=>x===-1?FULL:0),poss);return answers;
}
export function valid(clues,n,solution){
 const g=runs(clues,n);return typeof solution==='string'&&solution.length===n*n&&/^[0-9]+$/.test(solution)&&clues.every((x,i)=>x===-1?solution[i]!=='0':solution[i]==='0')&&g.runs.every(r=>{const a=r.cells.map(i=>Number(solution[i]));return new Set(a).size===a.length&&a.reduce((s,d)=>s+d,0)===r.sum;});
}
function rng(seed){let x=seed>>>0;return ()=>{x=(x+0x6D2B79F5)>>>0;let t=x;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;};}
function shape(n,r,variant){
 const open=Array(n*n).fill(false),flip=r()<.5;
 const add=(y,x)=>{for(const yy of [y,y+1])for(const xx of [x,x+1])open[yy*n+(flip?n-xx:xx)]=true;};
 for(let j=1;j<n-1;j++)add(j,j);
 // Add one or two off-diagonal 2x2 blocks to vary connected layouts.
 for(let k=0;k<variant;k++){
  const y=1+Math.floor(r()*(n-2)),x=y+(r()<.5?-1:1);
  if(x>=1&&x<n-1)add(y,x);
 }
 // Reject long runs; the fallback diagonal remains connected.
 for(let i=0;i<open.length;i++)if(open[i])for(const step of [1,n]){
  let count=0;for(let j=i;j<open.length&&open[j]&&(step!==1||Math.floor(j/n)===Math.floor(i/n));j+=step)count++;
  if(count>4)return null;
 }
 return open;
}
function cluesFor(a,n){return a.map((v,i)=>{if(v)return -1;let r=0,d=0;
 for(let j=i+1;j<a.length&&Math.floor(j/n)===Math.floor(i/n)&&a[j];j++)r+=a[j];
 for(let j=i+n;j<a.length&&a[j];j+=n)d+=a[j];
 return r*100+d;});}
export function generate(n,seed){
 if(![7,10].includes(n))throw Error('Invalid size');const r=rng(seed);
 for(let shapeTry=0;shapeTry<24;shapeTry++){
  const open=shape(n,r,shapeTry<4?1+Math.floor(r()*2):0);if(!open)continue;
  const ids=open.map((v,i)=>v?i:-1).filter(i=>i>=0);
  for(let attempt=0;attempt<(shapeTry<4?100:800);attempt++){
   const a=Array(n*n).fill(0),low=r()<.85,complement=r()<.5;
   for(const i of ids){
    const used=new Set();
    for(const step of [1,n])for(let j=i-step;j>=0&&open[j]&&(step!==1||Math.floor(j/n)===Math.floor(i/n));j-=step)if(a[j])used.add(a[j]);
    const choices=bits(FULL).filter(v=>!used.has(v));if(complement)choices.reverse();
    a[i]=choices[Math.floor(r()*Math.min(choices.length,low?3:9))];
   }
   const clues=cluesFor(a,n),solution=a.join('');
   try{const s=solve(clues,n);if(s.length===1&&s[0]===solution&&valid(clues,n,solution))return {clues,solution};}catch(e){if(e.message!=='Search budget exceeded')throw e;}
  }
 }
 throw Error('Could not generate Kakuro '+n);
}
export function bank(n,count,seeds){const out=[],seen=new Set();for(const seed of seeds){if(out.length===count)break;const p=generate(n,seed),key=p.clues.join(',');if(seen.has(key))continue;seen.add(key);out.push(p);}if(out.length!==count)throw Error('Insufficient unique puzzles');for(const p of out){const a=solve(p.clues,n);if(a.length!==1||a[0]!==p.solution||!valid(p.clues,n,p.solution))throw Error('Bank verification failed');}return out;}
