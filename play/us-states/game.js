import { wrongAnswer } from '../shared/quiz-settings.js?v=1';

import { createStateApi } from './live-api.js?v=1';
import { guestChallenge } from '../flag-quiz/turnstile.js';
const api=createStateApi(), $=id=>document.getElementById(id);
const norm=x=>String(x).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[’']/g,'').replace(/[^a-z0-9]+/g,' ').trim();
let pool=[],current=null,active=false,value='',matches=[],selected=-1,token=0,busy=false;
const field=document.querySelector('.disco-answer'),suggestionList=document.createElement('div');suggestionList.className='disco-suggestions';suggestionList.setAttribute('role','group');suggestionList.setAttribute('aria-label','Answer suggestions');$('suggestions').append(suggestionList);
function suggest(q){const prefix=norm(q);if(!prefix)return [];const words=prefix.split(' ');return pool.filter(x=>x.normalized.startsWith(prefix)||words.every(w=>x.terms.some(t=>t.startsWith(w)))).sort((a,b)=>a.label.localeCompare(b.label,'en'));}
function metrics(data){if(!['current_streak','completed','total','best_streak'].every(k=>Number.isSafeInteger(data[k])&&data[k]>=0)||data.total!==50||data.completed>50)throw Error('Invalid progress');$('metrics').textContent=`${data.completed} / ${data.total} states found`;}
function keyButton(label,key,cls=''){const b=document.createElement('button');b.type='button';b.textContent=label;b.dataset.key=key;if(cls)b.className=cls;return b}
function makeKeys(){const host=$('keys');host.replaceChildren();for(const row of ['1234567890','QWERTYUIOP','ASDFGHJKL','ZXCVBNM']){const line=document.createElement('div');line.className='disco-key-row'+(row[0]==='1'?' disco-number-row':'');for(const c of row)line.append(keyButton(c,c));if(row==='ZXCVBNM')line.append(keyButton('⌫','Backspace','disco-action'));host.append(line)}const controls=document.createElement('div');controls.className='disco-key-row disco-controls';controls.append(keyButton('-','-'),keyButton("'","'"),keyButton('SPACE',' ','disco-space'),keyButton('ENTER','Enter','disco-enter'));host.append(controls);render();}
function render(){$('answer-keyboard').toggleAttribute('data-pending',busy&&current!==null&&!$('map').hidden);const a=$('answer-value');a.textContent=value||'State name…';a.classList.toggle('is-placeholder',!value);field.setAttribute('aria-label',value?'Your answer: '+value:'Your answer: empty');for(const b of $('keys').querySelectorAll('button'))b.disabled=!active||(b.dataset.key==='Backspace'&&!value);$('start').disabled=busy;$('guest').disabled=busy;suggestionList.hidden=!active||!matches.length;suggestionList.replaceChildren();if(active)matches.forEach((x,i)=>{const b=document.createElement('button');b.type='button';const name=document.createElement('span'),country=document.createElement('span');name.textContent=x.label;country.textContent=x.code;b.append(name,country);b.classList.toggle('is-selected',i===selected);b.onclick=()=>{value=x.label;finish(x.label)};suggestionList.append(b)});}
function update(v){value=v;selected=-1;matches=active?suggest(v):[];render();suggestionList.scrollTop=0;}
function stop(){active=false;token++;}
function gate(title,message,{guest=false,profile=false,retry=true}={}){stop();current=null;value='';matches=[];selected=-1;field.removeAttribute('data-result');$('verdict').textContent='';$('round-answer').textContent='';$('map').hidden=true;$('map').removeAttribute('src');$('intro').hidden=false;$('intro-title').textContent=title;$('intro-text').textContent=message;$('start').hidden=!retry;$('profile-link').hidden=!profile;$('guest').hidden=!guest;$('notice').textContent='';render();}
function fail(){gate('Could not connect','Check your connection or sign in again.',{profile:true});}
// Prepare the next map offscreen. The current map stays mounted until the new image is ready.
function prepareMap(src){
  return new Promise((resolve,reject)=>{
    const image=new Image();
    let settled=false;
    const timeout=setTimeout(()=>settle(Error('Map load timed out')),10000);
    function settle(error){
      if(settled)return;
      settled=true;clearTimeout(timeout);image.onload=image.onerror=null;
      if(error)reject(error);else resolve(image);
    }
    image.onerror=()=>settle(Error('Map unavailable'));
    image.onload=async()=>{
      try{if(typeof image.decode==='function')await image.decode();}
      catch{if(!image.naturalWidth){settle(Error('Map unavailable'));return;}}
      if(!image.naturalWidth){settle(Error('Map unavailable'));return;}
      settle();
    };
    image.src=src;
  });
}
async function begin(hold=0){
  stop();busy=true;const t=token;
  if($('map').hidden)$('notice').textContent='Loading…';
  render();
  try{
    const [next]=await Promise.all([
      (async()=>{const data=await api.start();if(t!==token)return null;
        return {data,image:data.done?null:await prepareMap(data.image)};
      })(),
      hold?new Promise(resolve=>setTimeout(resolve,hold)):Promise.resolve()
    ]);
    if(t!==token||!next)return;
    const {data,image}=next;metrics(data);
    if(data.done){gate('All 50 states identified!','You completed all 50 states.',{retry:false});return;}
    const old=$('map');image.id=old.id;image.alt=old.alt;
    // Swap the already loaded image and clear feedback together, without a blank frame.
    old.replaceWith(image);current=data.round_id;
    value='';matches=[];selected=-1;field.removeAttribute('data-result');$('verdict').textContent='';$('round-answer').textContent='';
    $('intro').hidden=true;$('notice').textContent='';active=true;
  }catch{if(t===token)fail();}
  finally{if(t===token||!active){busy=false;render();}}
}
async function finish(guess,reason='guess'){
  if(!active||busy)return;
  stop();busy=true;const t=token;matches=[];selected=-1;render();
  try{
    const data=await api.guess(current,guess);if(t!==token)return;metrics(data);
    if(!['correct','wrong','skip'].includes(data.status))throw Error('Invalid response');
    const skipped=reason==='skip'||data.status==='skip';
    const reveal=!skipped&&typeof guess==='string'&&guess.trim()?wrongAnswer(data):'';
    if(!skipped){
      field.dataset.result=data.status==='correct'?'correct':'wrong';
      if(reveal)value=reveal;
      $('verdict').textContent=reveal?'Correct answer':data.status==='correct'?'Correct':'Incorrect';render();
    }
    // Start the server request immediately; feedback and image loading overlap.
    await begin(skipped?0:reveal?1400:250);
  }catch{if(t===token)fail();}
  finally{if(t===token||!active){busy=false;render();}}
}
async function connect(){if(busy)return;busy=true;render();let launch=false;try{const user=await api.account();if(!user){gate('50 states','Sign in or play as a guest.',{guest:true,profile:true,retry:false});return;}const names=await api.names();if(!Array.isArray(names)||names.length!==50||!names.every(x=>typeof x.label==='string'&&typeof x.search==='string'&&typeof x.code==='string'))throw Error('State data not ready');pool=names.map(x=>({...x,terms:norm(x.search).split(' '),normalized:norm(x.label)}));launch=true;}catch{fail();}finally{busy=false;render();}if(launch)void begin();}
function press(key){if(!active)return;if(key==='Backspace'){update(Array.from(value).slice(0,-1).join(''));return}if(key==='Enter'){if(selected>=0&&matches[selected]){const x=matches[selected];value=x.label;finish(x.label);return}const q=norm(value);if(!q){finish(null,'skip');return}finish(value.trim());return}update(value+key.toLowerCase());}
$('keys').addEventListener('click',e=>{const b=e.target.closest('button[data-key]');if(!b)return;if(e.detail>0)b.blur();press(b.dataset.key)});
document.addEventListener('keydown',e=>{if(!active||e.defaultPrevented||e.isComposing||e.altKey||e.ctrlKey||e.metaKey||e.target.closest('input,textarea,select,dialog')||e.target.isContentEditable)return;if((e.key==='Enter'||e.key===' ')&&e.target.closest('button,a,summary'))return;if((e.key==='ArrowDown'||e.key==='ArrowUp')&&matches.length){e.preventDefault();selected=Math.max(0,Math.min(matches.length-1,selected+(e.key==='ArrowDown'?1:-1)));render();suggestionList.children[selected]?.scrollIntoView({block:'nearest'});return}if(e.key==='Escape'){matches=[];selected=-1;render();return}if(e.key==='Enter'||e.key==='Backspace'||/^[\p{L}\p{M}0-9 '\-’]$/u.test(e.key)){e.preventDefault();if(e.key==='Enter'&&e.repeat)return;press(e.key)}});
$('start').onclick=()=>{$('start').blur();void connect();};$('cancel-guest').onclick=()=>$('guest-check').close();$('guest').onclick=async()=>{if(busy)return;busy=true;render();try{const challenge=await guestChallenge($('guest-check'),$('turnstile'));await api.createGuest(challenge);}catch{gate('Guest sign-in unavailable','Try again or sign in.',{guest:true,profile:true,retry:false});return;}finally{busy=false;render();}await connect();};makeKeys();void connect();
