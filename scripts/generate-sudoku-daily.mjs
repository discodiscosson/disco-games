// Daily classic Sudoku: same clue counts and logical grading as generate-sudoku.py.
const cells=Array.from({length:81},(_,i)=>i),digits=[1,2,3,4,5,6,7,8,9],FULL=1022;
const box=i=>Math.floor(i/27)*3+Math.floor(i%9/3);
const units=[...digits.map((_,r)=>cells.filter(i=>Math.floor(i/9)===r)),...digits.map((_,c)=>cells.filter(i=>i%9===c)),...digits.map((_,b)=>cells.filter(i=>box(i)===b))];
const peers=cells.map(i=>cells.filter(j=>i!==j&&(Math.floor(i/9)===Math.floor(j/9)||i%9===j%9||box(i)===box(j))));
const pc=Array.from({length:1024},(_,m)=>m.toString(2).replaceAll('0','').length);
const single=m=>pc[m]===1;
function rng(seed){let x=seed>>>0;return ()=>{x=(x+0x6D2B79F5)>>>0;let t=x;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;};}
function shuffle(a,r){a=[...a];for(let i=a.length-1;i>0;i--){let j=Math.floor(r()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
export function solve(board,limit=2,r=null){
 const a=Array.from(board,Number),rows=Array(9).fill(0),cols=Array(9).fill(0),boxes=Array(9).fill(0),out=[];
 if(a.length!==81||a.some(d=>!Number.isInteger(d)||d<0||d>9))return out;
 for(const i of cells)if(a[i]){const y=Math.floor(i/9),x=i%9,b=box(i),m=1<<a[i];if((rows[y]|cols[x]|boxes[b])&m)return out;rows[y]|=m;cols[x]|=m;boxes[b]|=m;}
 function visit(){let best=-1,mask=0,min=10;for(const i of cells)if(!a[i]){const m=FULL&~(rows[Math.floor(i/9)]|cols[i%9]|boxes[box(i)]),k=pc[m];if(!k)return;if(k<min){best=i;mask=m;min=k;if(k===1)break;}}if(best<0){out.push(a.join(''));return;}const y=Math.floor(best/9),x=best%9,b=box(best),ds=digits.filter(d=>mask&(1<<d));for(const d of r?shuffle(ds,r):ds){const m=1<<d;a[best]=d;rows[y]|=m;cols[x]|=m;boxes[b]|=m;visit();rows[y]^=m;cols[x]^=m;boxes[b]^=m;a[best]=0;if(out.length>=limit)return;}}
 visit();return out;
}
export function residual(board){
 const dom=Array.from(board,d=>d==='0'?FULL:1<<Number(d));
 let changed=true;
 while(changed){changed=false;const cut=(i,m)=>{const v=dom[i]&~m;if(v!==dom[i]){dom[i]=v;changed=true;}};
  for(const i of cells)if(single(dom[i]))for(const j of peers[i])cut(j,dom[i]);
  for(const u of units){for(const d of digits){const m=1<<d,p=u.filter(i=>dom[i]&m);if(p.length===1){if(dom[p[0]]!==m){dom[p[0]]=m;changed=true;}}else if(p.length>=2&&p.length<=3){for(const j of peers[p[0]])if(p.every(i=>peers[i].includes(j)))cut(j,m);}}
   for(const i of u){const pair=dom[i];if(pc[pair]===2&&u.filter(j=>dom[j]===pair).length===2)for(const j of u)if(dom[j]!==pair)cut(j,pair);}
  }
  if(dom.some(m=>!m))throw Error('Invalid logical reduction');
 }
 return dom.filter(m=>pc[m]>1).length;
}
export function bank(count,seeds,excluded=[],excludedSolutions=[]){
 const out=[[],[]],seen=new Set(excluded),answers=new Set(excludedSolutions);
 for(const seed of seeds){const r=rng(seed);
  for(let k=0;k<200&&out.some(a=>a.length<count);k++){
   const h=out[0].length<count?0:1,solution=solve('0'.repeat(81),1,r)[0];if(answers.has(solution))continue;
   const a=Array.from(solution,Number);let clues=81;
   for(const i of shuffle(cells,r)){const d=a[i];a[i]=0;if(solve(a).length!==1)a[i]=d;else clues--;if(clues===(h?26:34))break;}
   if(clues!==(h?26:34))continue;const givens=a.join(''),grade=residual(givens);
   if(seen.has(givens)||(h?grade<40:grade!==0))continue;
   const proof=solve(givens);if(proof.length!==1||proof[0]!==solution)throw Error('Proof failed');
   seen.add(givens);answers.add(solution);out[h].push({givens,solution,residual:grade});
  }
  if(out.every(a=>a.length===count))break;
 }
 if(out.some(a=>a.length!==count))throw Error('Incomplete bank '+out.map(a=>a.length));return out;
}
