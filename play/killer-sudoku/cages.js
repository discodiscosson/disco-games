// Only the public cage map is needed to draw the board. No solution is sent.
export function applyCages(cells, cages) {
  const owners = new Map();
  for (const [sum, group] of cages) {
    if (!Number.isInteger(sum) || sum < 1 || !group.length) throw Error('Invalid cage');
    const start = Math.min(...group);
    for (const i of group) {
      if (!Number.isInteger(i) || !cells[i] || owners.has(i)) throw Error('Invalid cell');
      owners.set(i, start);
      const cell = cells[i];
      if (i === start) cell.dataset.sum = sum;
      else delete cell.dataset.sum;
      cell.dataset.cage = 'Cage sum ' + sum + ', ' + group.length + (group.length === 1 ? ' cell' : ' cells');
    }
  }
  if (owners.size !== 81) throw Error('Incomplete grid');
  cells.forEach((cell, i) => {
    const outside = j => owners.get(i) !== owners.get(j);
    cell.dataset.edges = [
      outside(i - 9) ? 't' : '', i % 9 === 8 || outside(i + 1) ? 'r' : '',
      outside(i + 9) ? 'b' : '', i % 9 === 0 || outside(i - 1) ? 'l' : ''
    ].join('');
  });
}
