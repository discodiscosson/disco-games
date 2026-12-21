const NS = 'http://www.w3.org/2000/svg';
function node(tag, attrs) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  return n;
}
export function drawScarf(host, colors) {
  if (!Array.isArray(colors) || colors.length < 2 || !colors.every((c) => /^#[0-9a-f]{6}$/i.test(c))) return;
  const svg = node('svg', {
    viewBox: '0 0 340 145',
    role: 'img',
    'aria-label': 'Supporter scarf in team colors',
  });
  const g = node('g', { transform: 'rotate(-5 170 72)' });
  for (let y = 42; y <= 102; y += 12) {
    const d = 'M12 ' + y + ' H30 M310 ' + y + ' H328';
    g.append(node('path', { d, stroke: '#17131f', 'stroke-width': 6, 'stroke-linecap': 'round' }));
    g.append(
      node('path', {
        d,
        stroke: colors[0],
        'stroke-width': 5,
        'stroke-linecap': 'round',
      }),
    );
  }
  g.append(node('rect', { x: 28, y: 32, width: 284, height: 84, rx: 11, fill: colors[0] }));
  const accents = colors.slice(1);
  const weights = accents.map((_, i) => 1 / (i + 1));
  const sum = weights.reduce((a, b) => a + b, 0);
  let x = 88;
  for (let i = 0; i < accents.length; i++) {
    const w = (63 * weights[i]) / sum;
    for (const left of [x, 340 - x - w])
      g.append(node('rect', { x: left, y: 32, width: w, height: 84, fill: accents[i] }));
    x += w;
  }
  g.append(
    node('rect', {
      x: 28,
      y: 32,
      width: 284,
      height: 84,
      rx: 11,
      fill: 'none',
      stroke: '#17131f',
      'stroke-width': 3,
    }),
  );
  svg.append(g);
  host.replaceChildren(svg);
}
