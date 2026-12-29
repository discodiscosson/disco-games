import { atlas, full, northeast, svg, addInsets } from '../us-states/map.js?v=2';
export { loadMap } from '../us-states/map.js?v=2';

const colors = {
  Dem:'#709ff1', Rep:'#ff8081', DR:'#63ca91', Federalist:'#ffcb71', Independent:'#65cbc9',
  Whig:'#ffce62', Progressive:'#53cb94', 'National-Union':'#b697f4', 'Southern-Dem':'#ae96f2',
  'National-Republican':'#ffb355', 'Constitutional-Union':'#f8cb4f', 'States-Rights':'#65cd9b',
  'Anti-Masonic':'#bb98ef', Other:'#b69bdd', Libertarian:'#ffd25d'
};
const alternate = ['#51cba5','#f8bf59','#c99aef','#fd9b66','#8dd565','#ee88b8','#65cedb','#caba66','#98a9d1','#bfdea2','#f9b9ba','#89b597'];
// Callouts run down the Atlantic in the regional view.
const callouts = { MA:171, RI:193, CT:215, NJ:237, MD:259, DE:281 };
const absent = '#fff', future = '#c9c6c4';
export function partyName(p) {
  return ({DR:'Democratic-Republican',Dem:'Democratic',Rep:'Republican','Independent-DR':'Independent D-R',
    'Southern-Dem':'Southern Democratic','States-Rights':'States’ Rights Democratic'})[p] || p.replaceAll('-',' ');
}

export function palette(parties,i) {
  const party = parties[i];
  if (party==='Dem' || party==='Rep') return colors[party];
  return parties.indexOf(party)===i && colors[party] ? colors[party] : alternate[i%alternate.length];
}

export function swatch(color) {
  const icon = svg('svg',{width:10,height:10,'aria-hidden':true});
  icon.append(svg('rect',{x:.5,y:.5,width:9,height:9,rx:2,fill:color,stroke:'#17131f'}));
  return icon;
}

const sum = votes => votes.reduce((a,b)=>a+b,0);
// Compare party allocations, independent of candidate order or reapportionment.
function outcome(card,key) {
  const votes = card.votes[key];
  if (!votes) return 'outside';
  if (!votes.length) return 'absent';
  const byParty = new Map();
  votes.forEach((v,i)=>{
    const p = card.parties[i];
    if (v) byParty.set(p,(byParty.get(p)||0)+v);
  });
  return [...byParty].sort().map(([p,v])=>p+'='+v/sum(votes)).join(',');
}

function legend(card) {
  const host = document.getElementById('parties');
  const keys = [...new Set(card.parties)];
  const items = keys.map(p=>[p,colors[p] || palette(card.parties,card.parties.indexOf(p))]);
  if (Object.keys(card.votes).length<50) items.push(['Not a state',future]);
  if (Object.values(card.votes).some(v=>!v.length)) items.push(['No votes',absent]);
  if (keys.length>3) {
    items.splice(0,keys.length,...keys.slice(0,2).map(p=>[p,palette(card.parties,card.parties.indexOf(p))]),['Others',null]);
  }
  host.replaceChildren(...items.map(([name,color])=>{
    const span=document.createElement('span');
    if (color) span.append(swatch(color));
    else for (const p of keys.slice(2)) span.append(swatch(palette(card.parties,card.parties.indexOf(p))));
    span.append(name);
    return span;
  }));
}

function stateFill(image,card,key,index,prefix) {
  const votes=card.votes[key];
  if (!votes) return future;
  if (!votes.length) return absent;
  const parts=votes.flatMap((v,i)=>v ? [[palette(card.parties,i),v]] : []);
  if (parts.length===1) return parts[0][0];
  const id=prefix+'split'+index;
  const grad=svg('linearGradient',{id});
  let offset=0;
  for (const [color,count] of parts) {
    grad.append(svg('stop',{offset,'stop-color':color}));
    offset+=count/sum(votes);
    grad.append(svg('stop',{offset,'stop-color':color}));
  }
  image.append(grad);
  return 'url(#'+id+')';
}

const observers = new WeakMap();
export function drawMap(host,card,result) {
  const zoom=document.getElementById('zoom');
  const info=document.getElementById(result?'breakdown':'parties');
  const other=result?.other;
  const image=svg('svg',{width:'100%',height:'100%'});
  addInsets(image);
  let zoomed=false;
  const changed=[];
  if (other) {
    const pattern=svg('pattern',{id:'hatch',width:12,height:12,patternUnits:'userSpaceOnUse',patternTransform:'rotate(40)'});
    pattern.append(svg('rect',{width:4,height:12,fill:'#191421',opacity:.68}));
    image.append(pattern);
  }
  const shapes = Object.entries(card.shapes).map(([key,id])=>[key,atlas[id]]);
  if (card.votes.DC || other?.votes.DC) shapes.push(['DC',{path:'M923 289h65v31h-65Z',anchor:[955,305,15]}]);
  function show(key) {
    const v = card.votes[key];
    const split = v?.flatMap((n,i)=>n ? [(result ? result.candidates[i][0] : card.parties[i])+' '+n] : []);
    info.textContent=key+' · '+(!v ? 'Not a state' : !v.length ? 'No counted votes' : split.join(' · '));
    if (!result && v?.length) {
      info.replaceChildren(key+' · ');
      v.forEach((n,i)=>{
        if (!n) return;
        const item=document.createElement('span');
        item.append(swatch(palette(card.parties,i)),card.parties[i]+' '+n);
        info.append(item);
      });
    }
    if (!result) document.getElementById('keyboard').focus({preventScroll:true});
  }
  shapes.forEach(([key,shape],index)=>{
    const fill=stateFill(image,card,key,index,host.id);
    const path=svg('path',{d:shape.path,fill,class:'district','aria-label':key});
    path.onclick=()=>show(key);
    path.setAttribute('role','button');
    path.setAttribute('tabindex','0');
    path.onkeydown=event=>{
      if (event.key==='Enter' || event.key===' ') {
        event.stopPropagation();
        event.preventDefault();
        show(key);
      }
    };
    image.append(path);
    if (other && outcome(card,key)!==outcome(other,key)) {
      image.append(svg('path',{d:shape.path,fill:'url(#hatch)',class:'changed','pointer-events':'none'}));
      changed.push(key);
    }
  });
  const labels=svg('g',{'pointer-events':'none'});
  image.append(labels);
  host.replaceChildren(image);
  if (result) {
    const diff=document.getElementById('difference');
    diff.hidden=!other;
    if (other) diff.textContent=changed.length
      ? 'Striped · Party shares or participation differed from '+other.year+' in '+changed.sort().join(', ')+'.'
      : 'Same party shares and participation as '+other.year+'.';
    info.textContent='Tap a state for its votes.';
  } else {
    document.querySelector('.map-tools').hidden=false;
    legend(card);
  }
  function render() {
    const view=zoomed ? [northeast[0],northeast[1],northeast[2]+6,300] : full;
    image.setAttribute('viewBox',view.join(' '));
    const scale=Math.min(host.clientWidth/view[2],host.clientHeight/view[3]);
    if (!scale) return;
    if (!result) {
      zoom.textContent=zoomed?'Show all':'Northeast';
      zoom.setAttribute('aria-pressed',String(zoomed));
    }
    labels.replaceChildren();
    for (const [key,{anchor:[x,y,r]}] of shapes) {
      if (zoomed && (x<view[0] || y<view[1] || y>view[1]+view[3])) continue;
      const v=card.votes[key];
      if (!v?.length) continue;
      const count=sum(v)/(card.doubleVote?2:1);
      if (zoomed && callouts[key]) {
        const cy=callouts[key];
        labels.append(svg('line',{x1:x,y1:y,x2:979,y2:cy,stroke:'#17131f','stroke-width':1}),
          svg('rect',{x:979,y:cy-10,width:32,height:20,rx:5,fill:'white',stroke:'#17131f'}));
        const tag=svg('text',{x:995,y:cy,'text-anchor':'middle','dominant-baseline':'central','font-size':16});
        tag.textContent=count;
        labels.append(tag);
        continue;
      }
      const size=Math.min(12/scale, r*(count<10?1.55:1.12));
      if (size*scale<7 && key!=='DC') continue;
      const text=svg('text',{x,y,'text-anchor':'middle','dominant-baseline':'central','font-size':key==='DC'?18:size});
      text.textContent=(key==='DC'?'DC ':'')+count;
      labels.append(text);
    }
  }
  if (!result) zoom.onclick=()=>{
    zoomed=!zoomed;
    legend(card);
    render();
    document.getElementById('keyboard').focus({preventScroll:true});
  };
  observers.get(host)?.disconnect();
  const observer=new ResizeObserver(render);
  observers.set(host,observer);
  observer.observe(host);
  render();
}
