// Cage encoding: [target, operation, ...row-major cells], op 0=single,1=+,2=*,3=-,4=/.
// Production seeds and dated banks stay private.
const range=n=>Array.from({length:n},(_,i)=>i);
function rng(seed){let x=seed>>>0;return ()=>{x=(x+0x6D2B79F5)>>>0;let t=x;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;};}
function shuffle(a,r){a=[...a];for(let i=a.length-1;i>0;i--){let j=Math.floor(r()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
const neighbors=(i,n)=>[i>=n?i-n:-1,i+n<n*n?i+n:-1,i%n?i-1:-1,i%n<n-1?i+1:-1].filter(j=>j>=0);
export function matches(a,t,o){return o===0?a.length===1&&a[0]===t:o===1?a.reduce((s,v)=>s+v,0)===t:o===2?a.reduce((s,v)=>s*v,1)===t:o===3?a.length===2&&Math.abs(a[0]-a[1])===t:o===4?a.length===2&&Math.max(...a)===t*Math.min(...a):false;}
function check(clues,n){
 if(![6,9].includes(n)||!Array.isArray(clues))throw Error('Invalid size or clues');
 const seen=new Set();
 for(const [t,o,...c] of clues){
  if(!Number.isInteger(t)||t<1||!Number.isInteger(o)||o<0||o>4||c.length<1||c.length>3||(o===0)!==(c.length===1)||(o>=3&&c.length!==2))throw Error('Invalid cage');
  const connected=new Set([c[0]]);for(const i of connected)for(const j of neighbors(i,n))if(c.includes(j))connected.add(j);
  if(connected.size!==c.length)throw Error('Disconnected cage');
  for(const i of c){if(!Number.isInteger(i)||i<0||i>=n*n||seen.has(i))throw Error('Invalid cell');seen.add(i);}
 }
 if(seen.size!==n*n)throw Error('Incomplete cages');
}
export function valid(clues,n,s){
 check(clues,n);if(typeof s!=='string'||s.length!==n*n||Array.from(s).some(v=>v<'1'||Number(v)>n||!Number.isInteger(Number(v))))return false;
 for(let i=0;i<n;i++)if(new Set(range(n).map(j=>s[i*n+j])).size!==n||new Set(range(n).map(j=>s[j*n+i])).size!==n)return false;
 return clues.every(([t,o,...c])=>matches(c.map(i=>Number(s[i])),t,o));
}
function tuples(c,n){const [t,o,...cells]=c,out=[];function walk(a){
 if(a.length===cells.length){if(matches(a,t,o))out.push(a);return;}
 const i=cells[a.length];
 for(let d=1;d<=n;d++){if(a.some((v,k)=>v===d&&(Math.floor(cells[k]/n)===Math.floor(i/n)||cells[k]%n===i%n)))continue;walk([...a,d]);}
 }walk([]);return out;}
export function solve(clues,n,limit=2,nodeLimit=30000){
 check(clues,n);const cages=clues.map(c=>c.slice(2)),options=clues.map(c=>tuples(c,n)),full=(1<<(n+1))-2,answers=[];let nodes=0;
 const lines=range(n).flatMap(i=>[range(n).map(j=>i*n+j),range(n).map(j=>j*n+i)]);
 const single=m=>m&&!(m&(m-1));const digits=m=>range(n).map(i=>i+1).filter(d=>m&(1<<d));
 function visit(dom,opts){
  if(answers.length>=limit)return;if(++nodes>nodeLimit)throw Error('Search budget exceeded');
  let change=true;while(change){change=false;
   for(const line of lines){
    let fixed=0;for(const i of line)if(single(dom[i])){if(fixed&dom[i])return;fixed|=dom[i];}
    for(const i of line)if(!single(dom[i])){const v=dom[i]&~fixed;if(!v)return;if(v!==dom[i]){dom[i]=v;change=true;}}
    for(let d=1;d<=n;d++){const b=1<<d,places=line.filter(i=>dom[i]&b);if(!places.length)return;if(places.length===1&&dom[places[0]]!==b){dom[places[0]]=b;change=true;}}
   }
   for(let k=0;k<cages.length;k++){
    const c=cages[k],v=opts[k].filter(a=>a.every((d,j)=>dom[c[j]]&(1<<d)));if(!v.length)return;opts[k]=v;
    const support=c.map(()=>0);for(const a of v)a.forEach((d,j)=>support[j]|=1<<d);
    for(let j=0;j<c.length;j++){const i=c[j],m=dom[i]&support[j];if(!m)return;if(m!==dom[i]){dom[i]=m;change=true;}}
   }
  }
  let best=-1,size=n+1;for(let i=0;i<dom.length;i++){const k=digits(dom[i]).length;if(k>1&&k<size){best=i;size=k;}}
  if(best<0){answers.push(dom.map(m=>digits(m)[0]).join(''));return;}
  for(const d of digits(dom[best])){const next=dom.slice();next[best]=1<<d;visit(next,opts.slice());if(answers.length>=limit)return;}
 }
 visit(Array(n*n).fill(full),options);return answers;
}
function makeCage(c,s,r){
 const a=c.map(i=>s[i]),choices=[1,2];if(c.length===1)return [a[0],0,...c];
 if(c.length===2){if(a[0]!==a[1])choices.push(3);if(Math.max(...a)%Math.min(...a)===0)choices.push(4);}
 const o=choices[Math.floor(r()*choices.length)],t=o===1?a.reduce((s,v)=>s+v,0):o===2?a.reduce((s,v)=>s*v,1):o===3?Math.abs(a[0]-a[1]):Math.max(...a)/Math.min(...a);
 return [t,o,...c.sort((a,b)=>a-b)];
}
export function generate(n,seed){
 const r=rng(seed);
 for(let attempt=0;attempt<80;attempt++){
  const rows=shuffle(range(n),r),cols=shuffle(range(n),r),symbols=shuffle(range(n).map(i=>i+1),r);
  const s=range(n*n).map(i=>symbols[(rows[Math.floor(i/n)]+cols[i%n])%n]);
  const free=new Set(range(n*n)),groups=[];
  while(free.size){const i=shuffle([...free],r)[0],c=[i];free.delete(i);const size=r()<.55?2:3;
   while(c.length<size){const next=shuffle([...new Set(c.flatMap(j=>neighbors(j,n)))].filter(j=>free.has(j)),r)[0];if(next===undefined)break;c.push(next);free.delete(next);}
   groups.push(makeCage(c,s,r));
  }
  for(let fix=0;fix<=Math.floor(n*n/4);fix++){
   let a;try{a=solve(groups,n);}catch(e){if(e.message!=='Search budget exceeded')throw e;break;}
   if(a.length===1&&a[0]===s.join('')&&valid(groups,n,a[0])){
    const singles=groups.filter(c=>c[1]===0).length;
    if(singles<=Math.ceil(n*n*.28)&&new Set(groups.map(c=>c[1])).size>=4)return {clues:groups.sort((a,b)=>a[2]-b[2]),solution:a[0]};
    break;
   }
   if(a.length<2)break;
   const other=a.find(v=>v!==s.join(''));if(!other)break;
   const k=groups.findIndex(c=>c.length>3&&c.slice(2).some(i=>Number(other[i])!==s[i]));
   if(k<0)break;
   const c=groups[k].slice(2);groups.splice(k,1,...c.map(i=>[s[i],0,i]));
  }
 }
 throw Error('Could not generate Discodoku '+n);
}
export function bank(n,count,seeds){const out=[],seen=new Set();for(const seed of seeds){if(out.length===count)break;const p=generate(n,seed),key=JSON.stringify(p.clues);if(seen.has(key))continue;seen.add(key);out.push(p);}if(out.length!==count)throw Error('Insufficient unique puzzles');for(const p of out){const a=solve(p.clues,n);if(a.length!==1||a[0]!==p.solution||!valid(p.clues,n,p.solution))throw Error('Bank verification failed');}return out;}
