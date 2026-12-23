// Battleships logic puzzles: clue object {rows,cols,givens}; 0 unknown,1 ship,2 water.
// Production puzzle seeds and scheduled solutions must remain private.
export const fleet=n=>n===8?[3,2,2,1,1,1]:n===10?[4,3,3,2,2,2,1,1,1,1]:[];
const range=n=>Array.from({length:n},(_,i)=>i);
const total=a=>a.reduce((s,v)=>s+v,0);
function rng(seed){let x=seed>>>0;return ()=>{x=(x+0x6D2B79F5)>>>0;let t=x;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;};}
function shuffle(a,r){a=[...a];for(let i=a.length-1;i>0;i--){let j=Math.floor(r()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
function check(c,n){return fleet(n).length&&c&&[c.rows,c.cols].every(a=>Array.isArray(a)&&a.length===n&&a.every(v=>Number.isInteger(v)&&v>=0&&v<=n)&&total(a)===total(fleet(n)))&&typeof c.givens==='string'&&c.givens.length===n*n&&/^[012]+$/.test(c.givens);}
export function valid(c,n,s){
 if(!check(c,n)||typeof s!=='string'||s.length!==n*n||!/^[12]+$/.test(s)||Array.from(c.givens).some((v,i)=>v!=='0'&&v!==s[i]))return false;
 for(let i=0;i<n;i++)if(range(n).filter(j=>s[i*n+j]==='1').length!==c.rows[i]||range(n).filter(j=>s[j*n+i]==='1').length!==c.cols[i])return false;
 const seen=new Set(),lengths=[];
 for(let i=0;i<n*n;i++)if(s[i]==='1'){
  const y=Math.floor(i/n),x=i%n;
  for(const dy of [-1,1])for(const dx of [-1,1])if(y+dy>=0&&y+dy<n&&x+dx>=0&&x+dx<n&&s[(y+dy)*n+x+dx]==='1')return false;
  if(seen.has(i))continue;
  const group=[i];seen.add(i);
  for(const j of group){const r=Math.floor(j/n),col=j%n;for(const [dy,dx] of [[-1,0],[1,0],[0,-1],[0,1]]){const yy=r+dy,xx=col+dx,k=yy*n+xx;if(yy>=0&&yy<n&&xx>=0&&xx<n&&s[k]==='1'&&!seen.has(k)){seen.add(k);group.push(k);}}}
  if(!group.every(k=>Math.floor(k/n)===y)&&!group.every(k=>k%n===x))return false;
  lengths.push(group.length);
 }
 return lengths.sort((a,b)=>a-b).join(',')===fleet(n).sort((a,b)=>a-b).join(',');
}
export function solve(c,n,limit=2,nodeLimit=200000){
 if(!check(c,n))throw Error('Invalid clues');
 const max=Math.max(...fleet(n)),need=Array(max+1).fill(0);for(const l of fleet(n))need[l]++;
 const bits=m=>range(n).map(i=>m>>i&1);
 const patterns=range(n).map(y=>{
  const out=[];
  for(let m=0;m<1<<n;m++){
   const a=bits(m);if(total(a)!==c.rows[y]||a.some((v,x)=>c.givens[y*n+x]!=='0'&&c.givens[y*n+x]!==String(v?1:2)))continue;
   const h=[],singles=Array(n).fill(0);let ok=true;
   for(let x=0;x<n;){if(!a[x]){x++;continue;}let k=x;while(k<n&&a[k])k++;const l=k-x;if(l>max){ok=false;break;}if(l===1)singles[x]=1;else h.push(l);x=k;}
   if(ok)out.push({m,a,h,singles});
  }return out;
 });
 const answers=[];let nodes=0;
 function visit(y,prev,active,remaining,left,board){
  if(answers.length>=limit)return;if(++nodes>nodeLimit)throw Error('Search budget exceeded');
  if(y===n){
   const f=left.slice();for(const l of active)if(l)f[l]--;
   if(remaining.every(x=>x===0)&&f.every(x=>x===0))answers.push(board);return;
  }
  for(const p of patterns[y]){
   if((p.m&((prev<<1)|(prev>>1)))!==0)continue;
   if(p.a.some((v,x)=>remaining[x]-v<0||remaining[x]-v>n-y-1))continue;
   const f=left.slice(),next=Array(n).fill(0);let ok=true;
   for(const l of p.h)if(--f[l]<0){ok=false;break;}if(!ok)continue;
   for(let x=0;x<n;x++){
    if(active[x]){
     if(p.a[x]){if(!p.singles[x]||active[x]>=max){ok=false;break;}next[x]=active[x]+1;}
     else if(--f[active[x]]<0){ok=false;break;}
    }else if(p.singles[x])next[x]=1;
   }
   if(!ok||next.some(l=>l&&!f.slice(l).some(v=>v>0)))continue;
   visit(y+1,p.m,next,remaining.map((v,x)=>v-p.a[x]),f,board+p.a.map(v=>v?'1':'2').join(''));
   if(answers.length>=limit)return;
  }
 }
 visit(0,0,Array(n).fill(0),c.cols,need,'');return answers;
}
export function generate(n,seed){
 const r=rng(seed),lengths=fleet(n);if(!lengths.length)throw Error('Invalid size');
 for(let attempt=0;attempt<100;attempt++){
  const occupied=new Set();
  for(const l of lengths){
   const choices=[];
   for(let y=0;y<n;y++)for(let x=0;x<n;x++)for(const vertical of l===1?[false]:[false,true]){
    if(y+(vertical?l-1:0)>=n||x+(vertical?0:l-1)>=n)continue;
    const cells=range(l).map(k=>(y+(vertical?k:0))*n+x+(vertical?0:k));
    if(cells.every(i=>{const yy=Math.floor(i/n),xx=i%n;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)if(yy+dy>=0&&yy+dy<n&&xx+dx>=0&&xx+dx<n&&occupied.has((yy+dy)*n+xx+dx))return false;return true;}))choices.push(cells);
   }
   if(!choices.length)break;for(const i of choices[Math.floor(r()*choices.length)])occupied.add(i);
  }
  if(occupied.size!==total(lengths))continue;
  const solution=range(n*n).map(i=>occupied.has(i)?'1':'2').join('');
  const rows=range(n).map(y=>range(n).filter(x=>occupied.has(y*n+x)).length),cols=range(n).map(x=>range(n).filter(y=>occupied.has(y*n+x)).length);
  const given=Array(n*n).fill('0');
  const possible=shuffle([...occupied],r);
  for(const i of possible.slice(0,n===8?1:3))given[i]='1';
  const water=shuffle(range(n*n).filter(i=>solution[i]==='2'&&rows[Math.floor(i/n)]&&cols[i%n]),r);
  for(const i of water.slice(0,n===8?1:5))given[i]='2';
  for(let k=0;k<(n===8?15:23);k++){
   const c={rows,cols,givens:given.join('')};let a;
   try{a=solve(c,n);}catch(e){if(e.message!=='Search budget exceeded')throw e;const i=shuffle(range(n*n).filter(i=>given[i]==='0'&&rows[Math.floor(i/n)]&&cols[i%n]),r)[0];if(i===undefined)break;given[i]=solution[i];continue;}
   if(a.length===1&&a[0]===solution&&valid(c,n,solution))return {clues:c,solution};
   if(!a.length)throw Error('Generated board rejected');
   const diff=range(n*n).filter(i=>given[i]==='0'&&a.some(v=>v[i]!==solution[i]));
   if(!diff.length)break;
   const i=diff[Math.floor(r()*diff.length)];given[i]=solution[i];
  }
 }
 throw Error('Could not generate Battleships '+n);
}
export function bank(n,count,seeds){const out=[],seen=new Set(),answers=new Set();for(const seed of seeds){if(out.length===count)break;const p=generate(n,seed),key=JSON.stringify(p.clues);if(seen.has(key)||answers.has(p.solution))continue;seen.add(key);answers.add(p.solution);out.push(p);}if(out.length!==count)throw Error('Insufficient unique puzzles');for(const p of out){const a=solve(p.clues,n);if(a.length!==1||a[0]!==p.solution||!valid(p.clues,n,p.solution))throw Error('Bank verification failed');}return out;}
