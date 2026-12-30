// Exercise the collection renderer without including a real question bank.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = file => readFileSync(new URL('../play/elements/' + file, import.meta.url), 'utf8');
const {album} = await import('data:text/javascript;base64,' + Buffer.from(read('table.js')).toString('base64'));
class Item {
  style = {};
  children = [];
  classList = { add: name => this.className += ' '+name };
  append(...items) { this.children.push(...items); }
  prepend(item) { this.children.unshift(item); }
  replaceChildren(...items) { this.children=items; }
  setAttribute(name,text) { this[name]=text; }
  add(item) { this.append(item); }
}
const nodes = {};
globalThis.document = {createElement:()=>new Item(), getElementById:id=>nodes[id]??=new Item()};
globalThis.Option = class {constructor(label){this.label=label}};
for (const count of [0,32,116,118]) {
  const rows=Array.from({length:118},(_,i)=>({
    x:1+i%18,y:1+Math.floor(i/18),solved:i<count,symbol:'X',answer:'Example',fact:'Sample'
  }));
  album(rows);
  const cells=nodes['collection-grid'].children;
  assert.equal(cells.length,118);
  assert.equal(nodes['collection-progress'].value,count);
  assert.equal(nodes.positions.children.length,119);
  for(const [i,c] of cells.entries()){
    assert.equal(c.textContent,i<count?'X':'?');
    if(i>=count) assert.ok(!c['aria-label'].includes('Example'));
    c.onclick();
    assert.equal(nodes.info.children.length,i<count?2:0);
  }
  assert.throws(()=>album([...rows.slice(1),rows[1]]));
}
console.log('Elements collection, disclosure and duplicate cell checks passed.');
