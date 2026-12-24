// Daily Killer Sudoku: same logical grading as scripts/generate-killer.py.
// Never commit production banks or seeds.
const range=n=>Array.from({length:n},(_,i)=>i),cells=range(81),digits=range(9).map(i=>i+1),FULL=1022;
const units=[...range(9).map(r=>range(9).map(c=>9*r+c)),...range(9).map(c=>range(9).map(r=>9*r+c)),...range(9).map(b=>range(9).map(i=>27*Math.floor(b/3)+3*(b%3)+9*Math.floor(i/3)+i%3))];
const neighbors=cells.map(i=>cells.filter(j=>Math.abs(Math.floor(i/9)-Math.floor(j/9))+Math.abs(i%9-j%9)===1));
const peers=cells.map(i=>[...new Set(units.filter(u=>u.includes(i)).flat())].filter(j=>j!==i));
const options=new Map();function permutations(a=[]){if(a.length){const k=a.length+':'+a.reduce((s,v)=>s+v,0);if(!options.has(k))options.set(k,[]);options.get(k).push(a.map(d=>1<<d));}if(a.length<3)for(const d of digits)if(!a.includes(d))permutations([...a,d]);}permutations();
const single=m=>m!==0&&!(m&(m-1));const pop=m=>{let k=0;while(m){m&=m-1;k++;}return k;};
export function reduce(cages,advanced=false){
 const dom=Array(81).fill(FULL),groups=cages.map(([t,g])=>[g,options.get(g.length+':'+t)]);
 if(advanced)for(const u of units){const inside=cages.filter(([t,g])=>g.every(i=>u.includes(i))),rest=u.filter(i=>!inside.some(([t,g])=>g.includes(i)));if(rest.length>=1&&rest.length<=3)groups.push([rest,options.get(rest.length+':'+(45-inside.reduce((s,[t])=>s+t,0)))]);}
 let changed=true;
 while(changed){changed=false;
  for(let k=0;k<groups.length;k++){const [g,opts]=groups[k],support=g.map(()=>0),viable=[];for(const p of opts??[])if(p.every((m,j)=>dom[g[j]]&m)){viable.push(p);for(let j=0;j<g.length;j++)support[j]|=p[j];}if(!viable.length)return {residual:81};groups[k]=[g,viable];
   for(let j=0;j<g.length;j++){const i=g[j],v=dom[i]&support[j];if(!v)return {residual:81};if(v!==dom[i]){dom[i]=v;changed=true;}}
  }
  for(const u of units){
   let fixed=0;for(const i of u)if(single(dom[i])){if(fixed&dom[i])return {residual:81};fixed|=dom[i];}
   for(const i of u)if(!single(dom[i])){const v=dom[i]&~fixed;if(!v)return {residual:81};if(v!==dom[i]){dom[i]=v;changed=true;}}
   for(const d of digits){const bit=1<<d;let p=-1;for(const i of u)if(dom[i]&bit){if(p>=0){p=-2;break;}p=i;}if(p===-1)return {residual:81};if(p>=0&&dom[p]!==bit){dom[p]=bit;changed=true;}}
   if(advanced)for(const i of u){const pair=dom[i];if(pop(pair)===2&&u.filter(j=>dom[j]===pair).length===2)for(const j of u)if(dom[j]!==pair){const v=dom[j]&~pair;if(!v)return {residual:81};if(v!==dom[j]){dom[j]=v;changed=true;}}}
  }
 }
 const residual=dom.filter(m=>!single(m)).length;
 return {residual,solution:residual?null:dom.map(m=>Math.log2(m)).join('')};
}
function rng(seed){let x=seed>>>0;return ()=>{x=(x+0x6D2B79F5)>>>0;let t=x;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;};}
function shuffle(a,r){a=[...a];for(let i=a.length-1;i>0;i--){let j=Math.floor(r()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
function solved(r){const a=Array(81).fill(0);function visit(){let best=-1,mask=0,min=10;for(const i of cells)if(!a[i]){let m=FULL;for(const j of peers[i])m&=~(1<<a[j]);const k=pop(m);if(!k)return false;if(k<min){best=i;mask=m;min=k;if(k===1)break;}}if(best<0)return true;for(const d of shuffle(digits.filter(d=>mask&(1<<d)),r)){a[best]=d;if(visit())return true;}a[best]=0;return false;}if(!visit())throw Error('No grid');return a;}
function partition(r,a){const free=new Set(cells),groups=[];while(free.size){const q=[...free],i=q[Math.floor(r()*q.length)],g=[i];free.delete(i);const size=r()<.23?3:2;while(g.length<size){const q=[...new Set(g.flatMap(j=>neighbors[j]))].filter(j=>free.has(j)&&g.every(i=>a[i]!==a[j]));if(!q.length)break;const j=q[Math.floor(r()*q.length)];g.push(j);free.delete(j);}g.sort((a,b)=>a-b);groups.push([g.reduce((s,i)=>s+a[i],0),g]);}return groups.sort((a,b)=>a[1][0]-b[1][0]);}
export function bank(count,seeds,excluded=[]){
 const out=[[],[]],seen=new Set(excluded),layouts=new Set(),answers=new Set();
 for(const seed of seeds){if(out.every(a=>a.length===count))break;const r=rng(seed);
  for(let k=0;k<50&&out.some(a=>a.length<count);k++){const a=solved(r),solution=a.join('');if(answers.has(solution))continue;
   for(let j=0;j<60;j++){const cages=partition(r,a);if(cages.filter(c=>c[1].length===1).length>3)continue;
    const basic=reduce(cages),hard=Number(basic.residual>0);if(out[hard].length===count||(hard&&basic.residual<30))continue;
    const proof=hard?reduce(cages,true):basic;if(proof.residual||proof.solution!==solution)continue;
    const key=JSON.stringify(cages),layout=JSON.stringify(cages.map(c=>c[1]));if(seen.has(key)||layouts.has(layout))continue;
    seen.add(key);layouts.add(layout);answers.add(solution);out[hard].push({cages,solution,residual:basic.residual});break;
   }
  }
 }
 if(out.some(a=>a.length!==count))throw Error('Incomplete bank '+out.map(a=>a.length));return out;
}
