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

// Exercise entry and table navigation against a synthetic API/DOM. No player data.
{
  const elements = {};
  class Control extends Item {
    hidden=false;disabled=false;open=false;textContent='';className='';dataset={};
    classList={add:()=>{},toggle:()=>{}};
    querySelectorAll(){return [];}
    addEventListener(){}
    focus(){}
    blur(){}
    close(){this.open=false;}
    showModal(){this.open=true;}
  }
  const get=id=>elements[id]??=new Control();
  get('modes').children=['symbol','number','clues','mixed'].map(mode=>Object.assign(new Control(),{dataset:{mode}}));
  const doc={getElementById:get,createElement:()=>new Control(),querySelector:()=>new Control(),addEventListener(){},activeElement:new Control()};
  let starts=0,loads=0,failLoad=false,cancelLoad=false,guesses=0;
  const data=Array.from({length:118},(_,i)=>({x:1+i%18,y:1+Math.floor(i/18),solved:i<116}));
  const fakeApi={account:async()=>({id:'test'}),names:async()=>Array.from({length:118},(_,i)=>({label:'Element '+i,search:'Element '+i})),collection:async()=>{
    loads++;
    if(cancelLoad)get('quiz-settings').close();
    if(failLoad)throw Error('offline');
    return {rows:data};
  },start:async()=>({round_id:'same-round',number:1,symbol:'X',completed:116,current_streak:0}),hint:async()=>'',guess:async()=>{guesses++;return {status:'correct',earned:true,completed:117,current_streak:1,card:{number:1,symbol:'X',answer:'Example',atomicMass:'1',category:'Unknown',fact:'Sample',position:'Test',x:1,y:1}}}};
  const start=fakeApi.start;fakeApi.start=async(...args)=>{starts++;return start(...args);};
  const source=read('game.js').replace(/^import .*?;\s*$/gm,'');
  const getState=new Function('document','window','album','tile','node','cell','summary','shouldShowAnswers','createElementApi','guestChallenge',source+'\nreturn {snapshot:()=>({active,current,value,chosen}),update};')(doc,{scrollTo(){}},()=>{},()=>new Control(),()=>new Control(),()=>new Control(),()=>new Control(),()=>false,()=>fakeApi,()=>{});
  for(let i=0;i<20;i++)await Promise.resolve();
  assert.equal(get('game').className,'game playing');
  assert.equal(get('album').hidden,true);
  assert.equal(starts,1);
  assert.equal(loads,1);
  getState.update('ele');
  const before=getState.snapshot();
  get('quiz-settings').open=true;
  await get('open-table').onclick();
  assert.equal(get('game').className,'game home');
  assert.equal(get('quiz-settings').open,false);
  assert.equal(get('play').textContent,'Back to game');
  get('play').onclick();
  assert.equal(get('game').className,'game playing');
  assert.equal(get('album').hidden,true);
  assert.equal(starts,1);
  assert.equal(guesses,0);
  assert.equal(JSON.stringify(getState.snapshot()),JSON.stringify(before));
  failLoad=true;get('quiz-settings').open=true;
  await get('open-table').onclick();
  assert.equal(get('quiz-settings').open,true);
  assert.ok(get('table-error').textContent.includes('try again'));
  assert.equal(JSON.stringify(getState.snapshot()),JSON.stringify(before));
  failLoad=false;cancelLoad=true;
  await get('open-table').onclick();
  assert.equal(get('game').className,'game playing');
  assert.equal(JSON.stringify(getState.snapshot()),JSON.stringify(before));
  assert.equal(starts,1);
  assert.equal(guesses,0);
}
console.log('Elements direct start, table navigation, resume and error checks passed.');
