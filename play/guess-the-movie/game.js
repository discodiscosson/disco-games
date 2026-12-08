import {createDiscoKeyboard} from '../shared/keyboard.js';
import {guestChallenge} from '../flag-quiz/turnstile.js';
import {createMovieApi} from './live-api.js?v=1';
const api=createMovieApi(), $=id=>document.getElementById(id);
const normal=s=>String(s??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/&/g,' and ').replace(/[^a-z0-9]/g,'');
let names=[],current=null,busy=false;
function suggest(value){const q=normal(value);if(!q)return [];return names.filter(e=>e.search.some(n=>n.includes(q))).sort((a,b)=>Number(!a.search.some(n=>n.startsWith(q)))-Number(!b.search.some(n=>n.startsWith(q)))||a.label.localeCompare(b.label)).map(e=>e.label)}
const keyboard=createDiscoKeyboard($('keyboard'),{suggest,onSubmit:submit,onSkip:skip,submitOnSuggestion:true,suggestionLimit:30,hideEmptySuggestions:true,suggestionMount:$('suggestion-mount'),numbers:true,placeholder:'Enter movie title...'});
const field=$('keyboard').querySelector('.disco-answer'),verdict=document.createElement('span');verdict.className='disco-answer-result';verdict.setAttribute('role','status');field.append(verdict);
const skipButton=document.createElement('button');skipButton.type='button';skipButton.className='movie-skip';skipButton.textContent='Skip';skipButton.addEventListener('click',skip);field.append(skipButton);
function toggleInput(disabled){busy=disabled;keyboard.setEnabled(!disabled&&!!current);skipButton.disabled=disabled||!current;}
function metrics(data){if(!['current_streak','completed','best_streak'].every(k=>Number.isSafeInteger(data[k])&&data[k]>=0)||data.completed>249||data.current_streak>data.best_streak)throw Error('Invalid progress');$('streak').textContent=data.current_streak;$('found').textContent=data.completed;$('best').textContent=data.best_streak;}
function gate(title,message,{guest=false,retry=true,profile=true}={}){current=null;toggleInput(false);keyboard.reset();field.removeAttribute('data-result');verdict.textContent='';$('cast').hidden=true;$('complete').hidden=true;$('gate').hidden=false;$('gate-title').textContent=title;$('gate-text').textContent=message;$('guest').hidden=!guest;$('retry').hidden=!retry;$('profile-link').hidden=!profile;}
function fail(){gate('Could not connect','Check your connection and try again. Your saved progress stays on your account.');}
async function begin(hold=0){toggleInput(true);try{const [data]=await Promise.all([api.start(),hold?new Promise(r=>setTimeout(r,hold)):Promise.resolve()]);metrics(data);current=null;keyboard.reset();field.removeAttribute('data-result');verdict.textContent='';$('gate').hidden=true;if(data.done){$('cast').hidden=true;$('complete').hidden=false;return;}const nodes=data.cast.map(n=>{const el=document.createElement('li');el.textContent=n;return el});$('cast').replaceChildren(...nodes);$('cast').scrollTop=0;$('cast').hidden=false;$('complete').hidden=true;current=data.round_id;}catch{fail();}finally{toggleInput(false);}}
async function finish(value){if(busy||!current)return;toggleInput(true);const id=current;try{const data=await api.guess(id,value);metrics(data);if(!['correct','already_completed','wrong','skip'].includes(data.status))throw Error('Invalid response');if(data.status!=='skip'){const correct=data.status!=='wrong';keyboard.setAnswer(correct&&typeof data.answer==='string'?data.answer:value);field.dataset.result=correct?'correct':'wrong';verdict.textContent=correct?'Correct':'Incorrect';}await begin(data.status==='skip'?0:500);}catch{fail();}}
function submit(value){if(normal(value))void finish(value);}
function skip(){void finish(null);}
async function connect(){if(busy)return;toggleInput(true);try{const user=await api.account();if(!user){gate('Guess the Movie','Sign in or play as a guest.',{guest:true,retry:false});return;}const data=await api.names();if(!Array.isArray(data)||data.length!==249||!data.every(n=>typeof n.label==='string'&&Array.isArray(n.aliases)&&n.aliases.every(a=>typeof a==='string')))throw Error('Movie catalog unavailable');names=data.map(n=>({label:n.label,search:[n.label,...n.aliases].map(normal)}));await begin();}catch{fail();}finally{toggleInput(false);}}
$('retry').addEventListener('click',connect);
$('guest').addEventListener('click',async()=>{if(busy)return;$('guest').disabled=true;try{const token=await guestChallenge($('guest-check'),$('turnstile'));if(!token)return;await api.createGuest(token);await connect();}catch{fail();}finally{$('guest').disabled=false;}});
$('cancel-guest').addEventListener('click',()=>$('guest-check').close());
toggleInput(false);
if(location.origin==='https://www.disco.games')void connect();else gate('Preview','Live play is disabled outside Disco Games.',{retry:false,profile:false});
