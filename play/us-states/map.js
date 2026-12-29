let atlas;
const observers = new WeakMap();
const full = [-6, -6, 1012, 646];
const northeast = [768, 26, 244, 273];

function svg(name, attributes) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  return node;
}

export async function loadMap() {
  if (atlas) return;
  const response = await fetch(new URL('./atlas.json?v=1', import.meta.url));
  const shapes = await response.json();
  if (Object.keys(shapes).length !== 50) throw Error('Incomplete map');
  atlas = shapes;
}

function isSmall(key) {
  const [x,y,r] = atlas[key].anchor;
  return x > 800 && y < 300 && r < 15;
}

export function drawMap(host, card, result) {
  const tile = card.tile;
  if (!atlas[tile] || Object.keys(card.found).length !== card.completed || tile in card.found) throw Error('Invalid map');
  const guess = result?.status === 'wrong' && result.guessTile;
  const found = { ...card.found };
  if (result?.status === 'correct') found[tile] = result.code;
  const image = svg('svg', { width:'100%', height:'100%' });
  if (guess) {
    const pattern = svg('pattern', { id:'stripes', width:10, height:10, patternUnits:'userSpaceOnUse', patternTransform:'rotate(40)' });
    pattern.append(svg('rect',{width:10,height:10,fill:'white'}), svg('rect',{width:4,height:10,fill:'#ff62ab'}));
    image.append(pattern);
  }
  addInsets(image);
  const keys = Object.keys(atlas).filter(k => k!==tile && k!==guess);
  if (guess) keys.push(guess);
  keys.push(tile);
  for (const key of keys) {
    const state = key===guess ? 'guessed' : found[key] ? 'solved' : '';
    image.append(svg('path',{d:atlas[key].path,class:'land '+state+(key===tile?' target':'')}));
  }
  const annotations = svg('g',{});
  image.append(annotations);
  host.replaceChildren(image);
  host.classList.toggle('compared', Boolean(guess));
  let zoomed = isSmall(tile) && (!guess || isSmall(guess));
  // Fit the smallest coastal states more closely, retaining both outlines on a miss.
  const detail = isSmall(tile) && atlas[tile].bounds[1] >= 145 && (!guess || atlas[guess].bounds[1] >= 145)
    ? [803, 144, 180, 155] : northeast;
  const zoom = document.getElementById('zoom');
  function render() {
    const view = zoomed ? detail : full;
    const scale = Math.min(host.clientWidth/view[2], host.clientHeight/view[3]);
    if (!scale) return;
    image.setAttribute('viewBox',view.join(' '));
    if (!result) {
      zoom.textContent = zoomed ? 'Show all states' : 'Zoom Northeast';
      zoom.setAttribute('aria-pressed',String(zoomed));
    }
    annotations.replaceChildren();
    for (const key of keys) {
      const [x,y,r] = atlas[key].anchor;
      if ((key===tile || key===guess) && r*scale<5) {
        annotations.append(svg('circle',{cx:x,cy:y,r:8/scale,class:'ring'}));
      }
      // The label's bounding circle must fit inside the state's largest polygon.
      const size = Math.min(13/scale, r*.90, zoomed ? 14 : 36);
      if (key===guess || !found[key] || size*scale<7.5 || (zoomed && (x-r<view[0] || y-r<view[1]))) continue;
      const label = svg('text',{x,y,'text-anchor':'middle','dominant-baseline':'central','font-size':size});
      label.textContent = found[key];
      annotations.append(label);
    }
  }
  if (!result) {
    document.querySelector('.map-tools').hidden = false;
    document.getElementById('solved').textContent = 'Found ' + card.completed;
    document.getElementById('remaining').textContent = 'To find ' + (card.total-card.completed);
    zoom.onclick = () => {
      zoomed = !zoomed;
      render();
      document.getElementById('keyboard').focus({ preventScroll:true });
    };
  }
  observers.get(host)?.disconnect();
  const observer = new ResizeObserver(render);
  observers.set(host,observer);
  observer.observe(host);
  render();
}

export { atlas, full, northeast, svg };
export function addInsets(image) {
  for (const [x,y,width,height] of [[1,473,219,159],[227,550,126,84]]) {
    image.append(svg('rect',{x,y,width,height,rx:11,class:'inset'}));
  }
}
