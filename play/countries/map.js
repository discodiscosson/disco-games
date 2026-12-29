// Natural Earth, locally projected around the focus latitude. No country names in the atlas.
let atlas, world;
function svg(name, attributes) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [k,v] of Object.entries(attributes)) node.setAttribute(k, v);
  return node;
}

export async function loadMap() {
  if (atlas) return;
  const raw = await (await fetch(new URL('./atlas.json?v=1', import.meta.url))).json();
  const outline = [];
  for (const entry of Object.values(raw)) {
    entry[1] = entry[1].map(points => {
      const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
      const bounds = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
      if (bounds[2]-bounds[0] > 1) {
        const step = Math.ceil(points.length / 120);
        outline.push('M' + points.filter((_,i) => i%step === 0).join('L') + 'Z');
      }
      return { bounds, points };
    });
  }
  world = outline.join('');
  atlas = raw;
}

const observers = new WeakMap();
export function drawMap(host, card, result) {
  const target = card.tile;
  const found = new Set(card.found);
  const guess = result?.status === 'wrong' && result.guessTile;
  const box = atlas[target][0];
  const cosine = Math.cos((box[1]+box[3])*Math.PI/360);
  const width = b => (b[2]-b[0])*cosine;
  const height = b => b[3]-b[1];
  function render() {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    let focus = box;
    const scale = b => Math.min(w/Math.max(.045,width(b)), h/Math.max(.045,height(b))) * .72;
    let compare = false;
    if (guess && atlas[guess]) {
      const other = atlas[guess][0];
      const both = box.map((v,i) => i<2 ? Math.min(v,other[i]) : Math.max(v,other[i]));
      compare = scale(both) >= .42*scale(box) && scale(both)*Math.max(width(other),height(other)) > 8;
      if (compare) focus = both;
    }
    const s = scale(focus);
    const lon = (focus[0]+focus[2])/2, lat = (focus[1]+focus[3])/2;
    const x = l => Math.round((w/2 + (l-lon)*cosine*s)*10)/10;
    const y = t => Math.round((h/2 + (lat-t)*s)*10)/10;
    const image = svg('svg',{viewBox:[0,0,w,h].join(' '),width:'100%',height:'100%'});
    if (compare) {
      const pattern = svg('pattern',{id:'stripes',width:7,height:7,patternUnits:'userSpaceOnUse',patternTransform:'rotate(40)'});
      pattern.append(svg('rect',{width:7,height:7,fill:'white'}),svg('rect',{width:3,height:7,fill:'#ff62ab'}));
      image.append(pattern);
    }
    // Draw the target last, including islands on either side of the date line.
    for (const key of [...Object.keys(atlas).filter(k => k!==target && (!compare || k!==guess)), ...(compare ? [guess] : []), target]) {
      const paths = [];
      for (const {bounds:[l,b,r,t],points} of atlas[key][1]) {
        const shift = 360*Math.round((lon-(l+r)/2)/360);
        if (x(l+shift)>w || x(r+shift)<0 || y(t)>h || y(b)<0) continue;
        paths.push('M'+points.map(([a,b]) => x(a+shift)+','+y(b)).join('L')+'Z');
      }
      if (!paths.length) continue;
      const style = key===target ? result?.status==='correct' ? 'target solved' : 'target'
        : compare && key===guess ? 'guessed' : found.has(key) ? 'solved' : '';
      image.append(svg('path',{d:paths.join(''),class:'land '+style,'fill-rule':'evenodd'}));
    }
    if (Math.max(width(box),height(box))*s < 26) {
      image.append(svg('circle',{cx:x((box[0]+box[2])/2),cy:y((box[1]+box[3])/2),r:15,class:'ring'}));
    }
    if (Math.max(width(box),height(box)) < 5 && !compare) {
      const size = Math.min(108,w*.24,h*.54);
      const inset = svg('svg',{x:w-size-7,y:h-size/2-7,width:size,height:size/2,viewBox:'-180 -90 360 180'});
      inset.append(svg('rect',{x:-180,y:-90,width:360,height:180,rx:22,fill:'#fff',stroke:'#17131f','stroke-width':10}),
        svg('path',{d:world,transform:'scale(1,-1)',fill:'#cbc9c4'}),
        svg('circle',{cx:lon,cy:-lat,r:17,stroke:'#e42079','stroke-width':9,fill:'none'}));
      image.append(inset);
    }
    host.replaceChildren(image);
    host.classList.toggle('compared', compare);
  }
  observers.get(host)?.disconnect();
  const observer = new ResizeObserver(render);
  observers.set(host,observer);
  observer.observe(host);
  render();
}
