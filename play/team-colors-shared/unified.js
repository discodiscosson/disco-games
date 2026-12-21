import { wrongAnswer, shouldShowAnswers } from '../shared/quiz-settings.js?v=5';
import { drawScarf } from './scarf.js';

import { createTeamApi } from './live-api.js?v=unified1';
import { guestChallenge } from '../flag-quiz/turnstile.js';
const totals={NHL:32,NBA:30,NFL:32,MLB:30};
const requested=new URLSearchParams(location.search).get('league')?.toUpperCase();
const league=Object.hasOwn(totals,requested)?requested:'NBA';
const total=totals[league];
if(!total)throw Error('Invalid league');
const api=createTeamApi(league), $=id=>document.getElementById(id);
const sheet=$('team-result');
let resultResolve=null;
sheet.addEventListener('cancel',e=>e.preventDefault());
$('team-next').onclick=()=>{if(resultResolve){const resolve=resultResolve;resultResolve=null;sheet.close();resolve();}};
let roundColors=[];
const norm=x=>String(x).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[.’']/g,'').replace(/[^a-z0-9]+/g,' ').trim();
let pool=[],current=null,active=false,value='',matches=[],selected=-1,token=0,busy=false;
const field=document.querySelector('.disco-answer'),suggestionList=document.createElement('div');suggestionList.className='disco-suggestions';suggestionList.setAttribute('role','group');suggestionList.setAttribute('aria-label','Answer suggestions');$('suggestions').append(suggestionList);
function suggest(q){const prefix=norm(q);if(!prefix)return [];const words=prefix.split(' ');return pool.filter(x=>x.normalized.startsWith(prefix)||words.every(w=>x.terms.some(t=>t.startsWith(w)))).sort((a,b)=>a.label.localeCompare(b.label,'en'));}
function metrics(data){if(!['current_streak','completed','total','best_streak'].every(k=>Number.isSafeInteger(data[k])&&data[k]>=0)||data.total!==total||data.completed>total)throw Error('Invalid progress');$('metrics').textContent=`${league} · ${data.completed} / ${data.total}`;$('team-progress').max=data.total;$('team-progress').value=data.completed;$('team-streak').textContent=`🔥 ${data.current_streak} in a row`;$('team-streak').hidden=!data.current_streak;}
function keyButton(label,key,cls=''){const b=document.createElement('button');b.type='button';b.textContent=label;b.dataset.key=key;if(cls)b.className=cls;return b}
function makeKeys(){const host=$('keys');host.replaceChildren();for(const row of ['1234567890','QWERTYUIOP','ASDFGHJKL','ZXCVBNM']){const line=document.createElement('div');line.className='disco-key-row'+(row[0]==='1'?' disco-number-row':'');for(const c of row)line.append(keyButton(c,c));if(row==='ZXCVBNM')line.append(keyButton('⌫','Backspace','disco-action'));host.append(line)}const controls=document.createElement('div');controls.className='disco-key-row disco-controls';controls.append(keyButton('-','-'),keyButton("'","'"),keyButton('SPACE',' ','disco-space'),keyButton('ENTER','Enter','disco-enter'));host.append(controls);render();}
function render(){const a=$('answer-value');a.textContent=value||'Team or city…';a.classList.toggle('is-placeholder',!value);field.setAttribute('aria-label',value?'Your answer: '+value:'Your answer: empty');for(const b of $('keys').querySelectorAll('button'))b.disabled=!active||(b.dataset.key==='Backspace'&&!value);$('team-skip').disabled=!active||busy;for(const b of $('team-leagues').querySelectorAll('button'))b.disabled=busy;$('open-settings').disabled=busy;$('start').disabled=busy;$('guest').disabled=busy;suggestionList.hidden=!active||!matches.length;suggestionList.replaceChildren();if(active)matches.forEach((x,i)=>{const b=document.createElement('button');b.type='button';b.textContent=x.label;b.classList.toggle('is-selected',i===selected);b.onclick=()=>{value=x.label;finish(x.label)};suggestionList.append(b)});fitSuggestions();}
// Limit the upward-opening dropdown to the space beneath the actual clue.
function fitSuggestions(){
  if(suggestionList.hidden)return;
  const swatch=$('swatches').lastElementChild;
  if(!swatch)return;
  const room=Math.floor(field.getBoundingClientRect().top-swatch.getBoundingClientRect().bottom-12);
  const row=parseFloat(getComputedStyle(suggestionList).gridAutoRows)||36;
  const rows=Math.max(1,Math.floor((room-2)/row));
  $('answer-keyboard').style.setProperty('--team-suggestion-space', (rows*row+2)+'px');
}
window.addEventListener('resize',fitSuggestions);
if(typeof ResizeObserver==='function'){
  const observer=new ResizeObserver(fitSuggestions);
  observer.observe(document.querySelector('.quiz-card'));
  observer.observe($('swatches'));
}
function update(v){value=v;selected=-1;matches=active?suggest(v):[];render();suggestionList.scrollTop=0;}
function stop(){active=false;token++;}
function gate(title,message,{guest=false,profile=false,retry=true}={}){stop();current=null;value='';matches=[];selected=-1;field.removeAttribute('data-result');$('verdict').textContent='';$('round-answer').textContent='';$('palette').hidden=true;$('swatches').replaceChildren();$('intro').hidden=false;$('intro-title').textContent=title;$('intro-text').textContent=message;$('start').hidden=!retry;$('profile-link').hidden=!profile;$('guest').hidden=!guest;$('notice').textContent='';render();}
function fail(){gate('Could not connect','Check your connection or sign in again.',{profile:true});}
async function begin(hold=0){stop();busy=true;const t=token;if($('palette').hidden)$('notice').textContent='Loading…';render();try{
// Keep the previous colors and verdict visible while the next round starts.
const [data]=await Promise.all([api.start(),hold?new Promise(resolve=>setTimeout(resolve,hold)):Promise.resolve()]);if(t!==token)return;metrics(data);if(data.done){gate('All teams identified!',`You completed all ${total} teams.`,{retry:false});return;}roundColors=data.colors.slice();drawScarf($('team-scarf'),roundColors);const swatches=data.colors.map((c,i)=>{const chip=document.createElement('span');chip.className='team-color-chip';const sw=document.createElement('span');sw.className='swatch';sw.style.backgroundColor=c;chip.append(sw,document.createTextNode(data.color_names?.[i]||c.toUpperCase()));return chip;});$('team-facts').textContent=[league,data.conference,data.division].filter(Boolean).join(' · ');value='';matches=[];selected=-1;field.removeAttribute('data-result');$('verdict').textContent='';$('round-answer').textContent='';current=data.round_id;$('intro').hidden=true;$('swatches').replaceChildren(...swatches);$('palette').hidden=false;$('notice').textContent='';active=true;render();}catch{fail();}finally{busy=false;render();}}
async function finish(guess,reason='guess'){if(!active||busy)return;stop();busy=true;const t=token;matches=[];selected=-1;render();let nextDelay=null;try{const data=await api.guess(current,guess);if(t!==token)return;metrics(data);if(!['correct','wrong','skip'].includes(data.status))throw Error('Invalid response');if(reason==='skip'||data.status==='skip'){nextDelay=0;}else{field.dataset.result=data.status==='correct'?'correct':'wrong';$('verdict').textContent=data.status==='correct'?'Correct':'Incorrect';const reveal=typeof guess==='string'&&guess.trim()?wrongAnswer(data):'';value=guess;if(reveal){$('verdict').textContent=reveal;}render();if(data.status==='correct'||shouldShowAnswers()){await showResult(data,guess);nextDelay=0;}else nextDelay=500;}}catch{fail();}finally{busy=false;render();}if(nextDelay!==null&&t===token)void begin(nextDelay);}
async function connect(){if(busy)return;busy=true;render();let launch=false;try{const user=await api.account();if(!user){gate(`${total} teams`,'Sign in or play as a guest.',{guest:true,profile:true,retry:false});return;}const names=await api.names();if(!Array.isArray(names)||names.length!==total||!names.every(x=>typeof x.label==='string'&&typeof x.search==='string'))throw Error('Team data not ready');pool=names.map(x=>({...x,terms:norm(x.search).split(' '),normalized:norm(x.label)}));launch=true;}catch{fail();}finally{busy=false;render();}if(launch)void begin();}
function press(key){if(!active)return;if(key==='Backspace'){update(Array.from(value).slice(0,-1).join(''));return}if(key==='Enter'){if(selected>=0&&matches[selected]){const x=matches[selected];value=x.label;finish(x.label);return}const q=norm(value);if(!q){finish(null,'skip');return}finish(value.trim());return}update(value+key.toLowerCase());}
$('keys').addEventListener('click',e=>{const b=e.target.closest('button[data-key]');if(!b)return;if(e.detail>0)b.blur();press(b.dataset.key)});
document.addEventListener('keydown',e=>{if(!active||e.defaultPrevented||e.isComposing||e.altKey||e.ctrlKey||e.metaKey||e.target.closest('input,textarea,select,dialog')||e.target.isContentEditable)return;if((e.key==='Enter'||e.key===' ')&&e.target.closest('button,a,summary'))return;if((e.key==='ArrowDown'||e.key==='ArrowUp')&&matches.length){e.preventDefault();selected=Math.max(0,Math.min(matches.length-1,selected+(e.key==='ArrowDown'?1:-1)));render();suggestionList.children[selected]?.scrollIntoView({block:'nearest'});return}if(e.key==='Escape'){matches=[];selected=-1;render();return}if(e.key==='Enter'||e.key==='Backspace'||/^[\p{L}\p{M}0-9 '\-’]$/u.test(e.key)){e.preventDefault();if(e.key==='Enter'&&e.repeat)return;press(e.key)}});
$('start').onclick=()=>{$('start').blur();void connect();};$('cancel-guest').onclick=()=>$('guest-check').close();$('guest').onclick=async()=>{if(busy)return;busy=true;render();try{const challenge=await guestChallenge($('guest-check'),$('turnstile'));await api.createGuest(challenge);}catch{gate('Guest sign-in unavailable','Try again or sign in.',{guest:true,profile:true,retry:false});return;}finally{busy=false;render();}await connect();};function showResult(data,guess){
const correct=data.status==='correct';
$('team-result-title').textContent=correct?'Correct!':'Not quite';
$('team-result-streak').textContent=correct?data.current_streak+' in a row · Best '+data.best_streak:'Streak reset · Best '+data.best_streak;
$('team-result-label').textContent='THE TEAM IS';
$('team-result-name').textContent=data.correct_name||data.display_name||data.correct_answer||data.answer||(correct?guess:'');
$('team-result-guess').textContent='You guessed '+guess;
$('team-result-guess').hidden=correct;
$('team-result-facts').textContent=[league,data.conference,data.division].filter(Boolean).join(' · ');
drawScarf($('team-result-scarf'),roundColors);
sheet.dataset.result=data.status;
sheet.showModal();$('team-next').focus();
return new Promise(resolve=>{resultResolve=resolve;});
}
$('team-credits').href='/play/'+league.toLowerCase()+'-team-colors/credits';
for(const b of $('team-leagues').querySelectorAll('button')){
b.setAttribute('aria-pressed',String(b.dataset.league===league));
b.onclick=async()=>{if(busy||b.dataset.league===league)return;
if(active&&current){stop();busy=true;render();try{await api.guess(current,null);}catch{busy=false;fail();return;}}
location.assign('/play/team-colors?league='+b.dataset.league.toLowerCase());
};
}
$('team-skip').onclick=()=>finish(null,'skip');
makeKeys();void connect();
