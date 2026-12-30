export const colors = {
  'Alkali metal':'#ffc99b','Alkaline earth metal':'#ffe556','Transition metal':'#ffc4df',
  'Post-transition metal':'#bfe4f4',Metalloid:'#dcfa54','Reactive nonmetal':'#baf4d6',
  Halogen:'#7cdaf6','Noble gas':'#d6b6fa',Lanthanide:'#cac5fc',Actinide:'#ffb36b',Unknown:'#dedbd6'
};
export function node(tag,text,cls=''){
  const n=document.createElement(tag);
  n.className=cls;
  n.textContent=text;
  return n;
}
export function tile(e){
  const n=node('div','','tile');
  n.style.backgroundColor=colors[e.category];
  n.append(node('b',e.number),node('strong',e.symbol),node('small',e.atomicMass));
  return n;
}
export function summary(e,subtitle){
  const n=node('div','','summary'), text=node('div','');
  text.append(node('h2',e.answer),node('b',e.category+' · '+subtitle));
  n.append(tile(e),text);
  return n;
}
export function cell(e,tag,text){
  const n=node(tag,text,'cell');
  n.style.gridColumn=e.x;
  n.style.gridRow=e.y;
  return n;
}
export function album(rows){
  const $=id=>document.getElementById(id);
  const grid=$('collection-grid'), list=$('positions'), info=$('info');
  if(rows.length!==118||new Set(rows.map(e=>e.x+':'+e.y)).size!==118||
    rows.some(e=>!(e.x>=1&&e.x<=18&&e.y>=1&&e.y<=10&&typeof e.solved==='boolean')))throw Error('Invalid collection');
  const count=rows.filter(e=>e.solved).length, left=118-count;
  $('count').textContent=count+' / 118';
  $('collection-progress').value=count;
  $('play').textContent=!left?'Practise elements':left<=5?'Find the last '+left:count?'Continue collecting':'Start collecting';
  info.textContent=left?'Tap a symbol for its story. Dashed squares are still to find.':'Congratulations! All 118 collected. Practise for fun without extra points.';
  grid.replaceChildren();
  list.replaceChildren(new Option('Choose a square',''));
  function select(index){
    const e=rows[index];
    list.value=index;
    info.replaceChildren();
    if(e.solved) info.append(summary(e,'Found by you'),node('p',e.fact));
    else info.textContent='Still to find. Collect this element to unlock its details.';
  }
  list.onchange=()=>{if(list.value!=='') select(Number(list.value))};
  rows.forEach((e,i)=>{
    const b=cell(e,'button',e.solved?e.symbol:'?');
    if(e.solved)b.style.backgroundColor=colors[e.category];
    else b.classList.add('missing');
    const label=e.solved?e.answer+' · '+e.symbol+' · collected':'Row '+e.y+', column '+e.x+' · not found';
    b.setAttribute('aria-label',label);
    list.add(new Option(label,i));
    b.onclick=()=>select(i);
    grid.append(b);
  });
  $('legend').replaceChildren(...Object.entries(colors).filter(([c])=>c!=='Unknown').map(([c,color])=>{
    const n=node('span',c),dot=node('i','');
    dot.style.backgroundColor=color;n.prepend(dot);return n;
  }));
}
