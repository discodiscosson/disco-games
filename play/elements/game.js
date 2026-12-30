import { album, tile, node, cell, summary } from './table.js?v=table1';
import { shouldShowAnswers } from '../shared/quiz-settings.js?v=3';
import { createElementApi } from './live-api.js?v=table1';
import { guestChallenge } from '../flag-quiz/turnstile.js';
const total=118;
const api=createElementApi(), $=id=>document.getElementById(id);
const norm=x=>String(x).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[.’']/g,'').replace(/[^a-z0-9]+/g,' ').trim();
let pool=[],current=null,active=false,value='',matches=[],selected=-1,mode="symbol",busy=false;
const field=document.querySelector('.disco-answer'),suggestionList=document.createElement('div');suggestionList.className='disco-suggestions';suggestionList.setAttribute('role','group');suggestionList.setAttribute('aria-label','Answer suggestions');$('suggestions').append(suggestionList);
function suggest(q){const prefix=norm(q);if(!prefix)return [];const words=prefix.split(' ');return pool.filter(x=>x.normalized.startsWith(prefix)||words.every(w=>x.terms.some(t=>t.startsWith(w)))).sort((a,b)=>a.label.localeCompare(b.label,'en'));}
function keyButton(label,key,cls=''){const b=document.createElement('button');b.type='button';b.textContent=label;b.dataset.key=key;if(cls)b.className=cls;return b}
function makeKeys(){const host=$('keys');host.replaceChildren();for(const row of ['1234567890','QWERTYUIOP','ASDFGHJKL','ZXCVBNM']){const line=document.createElement('div');line.className='disco-key-row'+(row[0]==='1'?' disco-number-row':'');for(const c of row)line.append(keyButton(c,c));if(row==='ZXCVBNM')line.append(keyButton('⌫','Backspace','disco-action'));host.append(line)}const controls=document.createElement('div');controls.className='disco-key-row disco-controls';controls.append(keyButton('-','-'),keyButton("'","'"),keyButton('SPACE',' ','disco-space'),keyButton('ENTER','Enter','disco-enter'));host.append(controls);render();}
function render(){const a=$('answer-value');a.textContent=value||'Element name…';a.classList.toggle('is-placeholder',!value);field.setAttribute('aria-label',value?'Your answer: '+value:'Your answer: empty');for(const b of $('keys').querySelectorAll('button'))b.disabled=busy||!active||(b.dataset.key==='Backspace'&&!value);$('start').disabled=busy;$('guest').disabled=busy;$('open-table').disabled=busy||!active; suggestionList.hidden=!active||!matches.length;suggestionList.replaceChildren();if(active)matches.forEach((x,i)=>{const b=document.createElement('button');b.type='button';b.textContent=x.label;b.classList.toggle('is-selected',i===selected);b.onclick=()=>{value=x.label;finish(x.label)};suggestionList.append(b)});}
function update(v){value=v;selected=-1;matches=active?suggest(v):[];render();suggestionList.scrollTop=0;}
async function connect(){if(busy)return;busy=true;render();let launch=false;try{const user=await api.account();if(!user){gate(`${total} elements`,'Sign in or play as a guest.',{guest:true,profile:true,retry:false});return;}const names=await api.names();if(!Array.isArray(names)||names.length!==total||!names.every(x=>typeof x.label==='string'&&typeof x.search==='string'))throw Error('Element data not ready');pool=names.map(x=>({...x,terms:norm(x.search).split(' '),normalized:norm(x.label)}));await loadCollection();launch=true;}catch{fail();}finally{busy=false;render();}if(launch)await begin();}
function press(key){if(!active||busy||document.querySelector('dialog[open]'))return;if(key==='Backspace'){update(Array.from(value).slice(0,-1).join(''));return}if(key==='Enter'){if(selected>=0&&matches[selected]){const x=matches[selected];value=x.label;finish(x.label);return}const q=norm(value);if(!q){finish(null,'skip');return}finish(value.trim());return}update(value+key.toLowerCase());}
$('keys').addEventListener('click',e=>{const b=e.target.closest('button[data-key]');if(!b)return;if(e.detail>0)b.blur();press(b.dataset.key)});
document.addEventListener('keydown',e=>{if(document.querySelector('dialog[open]')||busy||!active||e.defaultPrevented||e.isComposing||e.altKey||e.ctrlKey||e.metaKey||e.target.closest('input,textarea,select,dialog')||e.target.isContentEditable)return;if((e.key==='Enter'||e.key===' ')&&e.target.closest('button,a,summary'))return;if((e.key==='ArrowDown'||e.key==='ArrowUp')&&matches.length){e.preventDefault();selected=Math.max(0,Math.min(matches.length-1,selected+(e.key==='ArrowDown'?1:-1)));render();suggestionList.children[selected]?.scrollIntoView({block:'nearest'});return}if(e.key==='Escape'){matches=[];selected=-1;render();return}if(e.key==='Enter'||e.key==='Backspace'||/^[\p{L}\p{M}0-9 '\-’]$/u.test(e.key)){e.preventDefault();if(e.key==='Enter'&&e.repeat)return;press(e.key)}});
$('start').onclick=()=>{$('start').blur();void connect();};$('cancel-guest').onclick=()=>$('guest-check').close();$('guest').onclick=async()=>{if(busy)return;busy=true;render();try{const challenge=await guestChallenge($('guest-check'),$('turnstile'));await api.createGuest(challenge);}catch{gate('Guest sign-in unavailable','Try again or sign in.',{guest:true,profile:true,retry:false});return;}finally{busy=false;render();}await connect();};
let rows=[], chosen='symbol', resumeFromTable=false;
function gate(title,message,{guest=false,profile=false,retry=true}={}){
  active=false;resumeFromTable=false;
  $('album').hidden=true;
  $('game').className='game waiting';
  $('intro').hidden=false;
  $('intro-title').textContent=title;
  $('intro-text').textContent=message;
  $('start').hidden=!retry;
  $('profile-link').hidden=!profile;
  $('guest').hidden=!guest;
  $('notice').textContent='';
}
function fail(){gate('Could not connect','Check your connection and reload your collection.',{profile:true});}
async function loadCollection(){
  const data=await api.collection();
  album(data.rows);
  rows=data.rows;
}
async function home(resume=false){
  if(busy||(resume&&!active))return;
  const settings=$('quiz-settings'),error=$('table-error');
  busy=true;active=false;render();
  error.textContent='';
  try{
    await loadCollection();
    // If the player cancelled Settings while loading, keep the current round.
    if(resume&&!settings.open){active=true;return;}
    resumeFromTable=resume;
    if(resume){
      $('play').textContent='Back to game';
      settings.close();
    }
    $('game').className='game home';
    $('album').hidden=false;
    window.scrollTo(0,0);
    $('play').focus({preventScroll:true});
  }catch{
    if(resume){
      active=true;
      error.textContent='Could not load the periodic table. Please try again.';
    }else fail();
  }finally{busy=false;render()}
}
function backToGame(){
  if(busy)return;
  if(!resumeFromTable){void begin();return;}
  resumeFromTable=false;
  $('album').hidden=true;
  $('game').className='game playing';
  active=true;
  window.scrollTo(0,0);
  render();
  $('open-settings').focus({preventScroll:true});
}
function metrics(data){
  $('progress').value=data.completed;
  $('metrics').textContent=data.completed+' / 118 found';
  $('streak').textContent=(data.practice?'Practice · ':'')+data.current_streak+' in a row';
}
const modes=['symbol','number','clues'];
const labels={group:'Group',letter:'First letter',fact:'Fact',symbol:'Symbol',number:'Atomic no.'};
async function begin(next=chosen){
  if(busy)return;
  busy=true; active=false;update('');
  try{
    chosen=next;
    mode=chosen==='mixed'?modes[Math.floor(Math.random()*3)]:chosen;
    const q=await api.start(mode);
    current=q.round_id;
    metrics(q);
    resumeFromTable=false;
    $('album').hidden=true;
    $('game').className='game playing';
    $('intro').hidden=true;
    $('modes').hidden=$('palette').hidden=$('hints').hidden=false;
    for(const b of $('modes').children)b.setAttribute('aria-pressed',String(b.dataset.mode===chosen));
    const host=$('palette');
    host.replaceChildren(tile({number:q.number??'?',symbol:q.symbol??'?',atomicMass:q.atomicMass??'mass ?',category:q.category}));
    if(q.clues){
      const list=node('ol','');
      for(const clue of q.clues)list.append(node('li',clue));
      host.append(list);
    }
    const hints=$('hints');
    hints.replaceChildren();
    if(q.category)hints.append(node('b',q.category));
    for(const key of ['group','number','letter','symbol','fact']){
      if((key==='group'&&q.category)||q[key]||(key==='fact'&&q.clues))continue;
      const label=key==='fact'&&q.everyday?'Everyday use':labels[key];
      const b=node('button','+ '+label);
      b.onclick=async()=>{
        if(busy||!active)return;
        const id=current;b.blur();b.disabled=true;
        try{
          const hint=await api.hint(id,key);
          if(id===current&&active)b.textContent=label+' · '+hint;
        }catch{b.disabled=false;b.textContent='Retry '+labels[key]}
      };
      hints.append(b);
    }
    active=true;
    host.scrollTop=hints.scrollTop=0;
    document.activeElement?.blur();
  }catch{fail()}finally{busy=false;render()}
}
$('open-table').onclick=()=>home(true);
$('play').onclick=backToGame;
for(const button of $('modes').children)button.onclick=()=>begin(button.dataset.mode);
$('skip').onclick=()=>finish(null);
makeKeys();
void connect();

const sheet=$('capital-result');
sheet.oncancel=e=>e.preventDefault();
async function finish(guess){
  if(!active||busy)return;
  busy=true;active=false;matches=[];render();
  try{
    const result=await api.guess(current,guess);
    metrics(result);
    const {card,other,earned,completed,current_streak}=result;
    const correct=result.status==='correct';
    const done=earned&&completed===118;
    $('capital-result-title').textContent=correct?'✓ Correct!':'× Not quite';
    $('capital-result-streak').textContent=(earned?'+1 point · ':'')+current_streak+' in a row · '+completed+' / 118 found';
    const answer=$('answer'), comparison=$('capital-result-guess');
    comparison.textContent=guess?'You guessed '+guess+'.':'Skipped';
    answer.replaceChildren();
    function reveal(){
      answer.hidden=false;
      $('reveal').hidden=true;
      const weight=card.atomicMass.startsWith('[')?'Bracketed number = isotope mass number.':'';
      answer.append(summary(card,card.position),node('p',card.fact+' '+weight));
      const grid=node('div','','grid');
      grid.setAttribute('aria-hidden','true');
      for(const row of rows){
        const c=cell(row,'span','');
        if(card.x===row.x&&card.y===row.y){c.classList.add('target');c.textContent='●'}
        if(other&&other.x===row.x&&other.y===row.y)c.classList.add('stripe');
        grid.append(c);
      }
      answer.append(grid,node('small','● Answer'+(other?' · Stripes = your guess':'')));
      if(other)comparison.textContent+=' '+other.answer+' ('+other.symbol+', '+other.number+') · '+other.category+'. '+other.fact;
    }
    $('reveal').onclick=reveal;
    $('reveal').hidden=false;
    answer.hidden=true;
    if(correct||shouldShowAnswers())reveal();
    const button=$('capital-next');
    button.textContent=done?'View completed table →':'Next element →';
    button.onclick=()=>{
      sheet.close();
      if(done)void home();else void begin();
    };
    sheet.showModal();
    $('result-body').scrollTop=0;
    button.focus({preventScroll:true});
  }catch{fail()}finally{busy=false;render()}
}
