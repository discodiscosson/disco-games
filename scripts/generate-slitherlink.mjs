// Row-major horizontal edges first, then vertical edges. 0 unknown, 1 line, 2 excluded.
// Never commit production banks or seeds.
const range=n=>Array.from({length:n},(_,i)=>i);
export function geometry(n){
 const h=(r,c)=>r*n+c,v=(r,c)=>n*(n+1)+r*(n+1)+c,p=(r,c)=>r*(n+1)+c;
 const edges=[...range(n+1).flatMap(r=>range(n).map(c=>[p(r,c),p(r,c+1)])),...range(n).flatMap(r=>range(n+1).map(c=>[p(r,c),p(r+1,c)]))];
 const cells=range(n*n).map(i=>{const r=Math.floor(i/n),c=i%n;return [h(r,c),h(r+1,c),v(r,c),v(r,c+1)];});
 const vertices=range((n+1)**2).map(()=>[]);edges.forEach((a,i)=>a.forEach(k=>vertices[k].push(i)));
 return {edges,cells,vertices};
}
export function valid(clues,n,board){
 if(![7,10].includes(n)||typeof clues!=='string'||clues.length!==n*n||!/^[.0-3]+$/.test(clues)||!/[0-3]/.test(clues)||typeof board!=='string'||board.length!==2*n*(n+1)||!/^[12]+$/.test(board))return false;
 const g=geometry(n),used=g.edges.map((_,i)=>board[i]==='1'),count=a=>a.filter(i=>used[i]).length;
 if(!used.includes(true)||g.cells.some((a,i)=>clues[i]!=='.'&&count(a)!==Number(clues[i]))||g.vertices.some(a=>![0,2].includes(count(a))))return false;
 const start=used.indexOf(true),seen=new Set([start]);for(const i of seen)for(const p of g.edges[i])for(const j of g.vertices[p])if(used[j])seen.add(j);
 return seen.size===used.filter(Boolean).length;
}
export function solve(clues,n,limit=2,nodeLimit=60000){
 const g=geometry(n),constraints=[],byEdge=g.edges.map(()=>[]);
 function add(cells,counts){
  const patterns=range(1<<cells.length).filter(m=>counts.includes(cells.filter((_,i)=>m&(1<<i)).length));
  const k=constraints.length;constraints.push({cells,patterns});for(const i of cells)byEdge[i].push(k);
 }
 for(const a of g.vertices)add(a,[0,2]);
 for(let i=0;i<g.cells.length;i++)if(clues[i]!=='.')add(g.cells[i],[Number(clues[i])]);
 const answers=[];let nodes=0;
 function visit(a){
  if(answers.length>=limit)return;if(++nodes>nodeLimit)throw Error('Search budget exceeded');
  let change=true;
  while(change){
   change=false;
   for(const {cells,patterns} of constraints){
    let on=0,off=0;cells.forEach((e,i)=>{if(a[e]===1)on|=1<<i;else if(a[e]===2)off|=1<<i;});
    let all=(1<<cells.length)-1,any=0,found=false;
    for(const m of patterns)if((m&on)===on&&!(m&off)){found=true;all&=m;any|=m;}
    if(!found)return;
    for(let i=0;i<cells.length;i++)if(!a[cells[i]]){const bit=1<<i,v=all&bit?1:!(any&bit)?2:0;if(v){a[cells[i]]=v;change=true;}}
   }
   // A closed component can only be the entire loop. Reject any other forced line.
   const seen=new Set();let closed=null,lines=0;
   for(let i=0;i<a.length;i++)if(a[i]===1){lines++;if(seen.has(i))continue;
    const group=[i];seen.add(i);let cycle=true;
    for(const e of group)for(const p of g.edges[e]){
     const near=g.vertices[p].filter(j=>a[j]===1);
     if(near.length!==2)cycle=false;
     for(const j of near)if(!seen.has(j)){seen.add(j);group.push(j);}
    }
    if(cycle){if(closed)return;closed=group;}
   }
   if(closed){if(closed.length!==lines)return;for(let i=0;i<a.length;i++)if(!a[i]){a[i]=2;change=true;}}
  }
  let best=-1,score=-Infinity;
  for(let i=0;i<a.length;i++)if(!a[i]){
   let s=0;for(const k of byEdge[i]){const u=constraints[k].cells.filter(j=>!a[j]).length;s+=10/u;}
   if(s>score){best=i;score=s;}
  }
  if(best<0){const s=Array.from(a).join('');if(valid(clues,n,s))answers.push(s);return;}
  for(const v of [1,2]){const next=a.slice();next[best]=v;visit(next);if(answers.length>=limit)return;}
 }
 visit(new Uint8Array(g.edges.length));return answers;
}
function rng(seed){let x=seed>>>0;return ()=>{x=(x+0x6D2B79F5)>>>0;let t=x;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;};}
function shuffle(a,r){a=[...a];for(let i=a.length-1;i>0;i--){let j=Math.floor(r()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
export function generate(n,seed){
 const r=rng(seed),g=geometry(n);
 for(let attempt=0;attempt<120;attempt++){
  const inside=Array(n*n).fill(false);inside[Math.floor(r()*n*n)]=true;
  const target=Math.floor(n*n*(.40+r()*.25));
  function boundary(){
   const counts=Array(g.edges.length).fill(0);for(let i=0;i<inside.length;i++)if(inside[i])for(const j of g.cells[i])counts[j]++;
   return counts.map(v=>v===1?'1':'2').join('');
  }
  for(let step=1;step<target;step++){
   const choices=shuffle(range(n*n).filter(i=>!inside[i]&&g.cells[i].some(e=>g.cells.some((a,j)=>inside[j]&&a.includes(e)))),r);
   let picked=false;
   for(const i of choices){inside[i]=true;const s=boundary();if(validLoop(s,g)){picked=true;break;}inside[i]=false;}
   if(!picked)break;
  }
  const solution=boundary(),counts=g.cells.map(a=>a.filter(i=>solution[i]==='1').length);
  if(counts.some(v=>v>3)||solution.split('1').length-1<n*3||inside.filter(Boolean).length<target-2)continue;
  const c=counts.map(String);let a;
  try{a=solve(c.join(''),n);}catch(e){if(e.message!=='Search budget exceeded')throw e;continue;}
  if(a.length!==1||a[0]!==solution)continue;
  for(const i of shuffle(range(n*n),r).slice(0,Math.floor(n*n*(n===7?.43:.52)))){
   const old=c[i];c[i]='.';try{const a=solve(c.join(''),n,2,10000);if(a.length!==1||a[0]!==solution)c[i]=old;}catch(e){if(e.message!=='Search budget exceeded')throw e;c[i]=old;}
  }
  const clues=c.join('');if(valid(clues,n,solution)&&solve(clues,n).length===1)return {clues,solution};
 }
 throw Error('Could not generate Slitherlink '+n);
}
function validLoop(s,g){
 const count=a=>a.filter(i=>s[i]==='1').length;
 if(g.vertices.some(a=>![0,2].includes(count(a))))return false;
 const first=s.indexOf('1');if(first<0)return false;const seen=new Set([first]);for(const i of seen)for(const p of g.edges[i])for(const j of g.vertices[p])if(s[j]==='1')seen.add(j);
 return seen.size===s.split('1').length-1;
}
export function bank(n,count,seeds){const out=[],seen=new Set(),answers=new Set();for(const seed of seeds){if(out.length===count)break;const p=generate(n,seed);if(seen.has(p.clues)||answers.has(p.solution))continue;seen.add(p.clues);answers.add(p.solution);out.push(p);}if(out.length!==count)throw Error('Insufficient unique puzzles');for(const p of out){const a=solve(p.clues,n);if(a.length!==1||a[0]!==p.solution||!valid(p.clues,n,p.solution))throw Error('Bank verification failed');}return out;}
