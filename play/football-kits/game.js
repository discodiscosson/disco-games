import { wrongAnswer } from '../shared/quiz-settings.js?v=1';
import {createDiscoKeyboard} from '../shared/keyboard.js?v=alwaysdigits1';
import {guestChallenge} from '../flag-quiz/turnstile.js?v=guestfix2';
import {createKitsApi} from './live-api.js?v=1';
const api=createKitsApi(), $=id=>document.getElementById(id);
const normal=s=>String(s??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase() .replace(/ı/g,'i').replace(/&/g,' and ').replace(/[^a-z0-9]/g,'');
let names=[],current=null,busy=false;
function suggest(value){const q=normal(value);if(!q)return [];return names.filter(e=>e.search.some(n=>n.includes(q))).sort((a,b)=>Number(!a.search.some(n=>n.startsWith(q)))-Number(!b.search.some(n=>n.startsWith(q)))||a.label.localeCompare(b.label)).map(e=>e.label)}
const keyboard=createDiscoKeyboard($('keyboard'),{suggest,onSubmit:submit,onSkip:skip,submitOnSuggestion:true,suggestionLimit:30,hideEmptySuggestions:true,suggestionMount:$('suggestion-mount'),placeholder:'Enter club name...'});
const field=$('keyboard').querySelector('.disco-answer'),verdict=document.createElement('span');verdict.className='disco-answer-result';verdict.setAttribute('role','status');field.append(verdict);
// Keep the keys visually stable while the server saves a guess and prepares the next match kits.
function toggleInput(disabled){busy=disabled;$('keyboard').toggleAttribute('data-pending',disabled&&!!current);keyboard.setEnabled(!disabled&&!!current);}
function metrics(data){if(!['current_streak','completed','best_streak'].every(k=>Number.isSafeInteger(data[k])&&data[k]>=0)||data.completed>200||data.current_streak>data.best_streak)throw Error('Invalid progress');$('found').textContent=data.completed;}
function gate(title,message,{guest=false,retry=true,profile=true}={}){current=null;toggleInput(false);keyboard.reset();field.removeAttribute('data-result');verdict.textContent='';$('kit-stage').hidden=true;$('complete').hidden=true;$('gate').hidden=false;$('gate-title').textContent=title;$('gate-text').textContent=message;$('guest').hidden=!guest;$('retry').hidden=!retry;$('profile-link').hidden=!profile;}
function fail(){gate('Could not connect','Check your connection and try again. Your saved progress stays on your account.');}
const labels={home:'Home',away:'Away',third:'Third'};
function prepareKit(k){
  return new Promise((resolve,reject)=>{
    const f=document.createElement('figure'),im=new Image(),caption=document.createElement('figcaption');
    f.className='kit';im.alt=labels[k.kind]+' kit';im.width=300;im.height=405;caption.textContent=labels[k.kind];
    let settled=false;const timeout=setTimeout(()=>settle(Error('Kit load timed out')),10000);
    function settle(error){if(settled)return;settled=true;clearTimeout(timeout);im.onload=im.onerror=null;if(error){reject(error);return;}f.append(im,caption);resolve(f);}
    im.onerror=()=>settle(Error('Kit unavailable'));
    im.onload=async()=>{try{if(typeof im.decode==='function')await im.decode();}catch{}if(!im.naturalWidth)settle(Error('Kit unavailable'));else settle();};
    im.src=k.src;
  });
}
async function begin(hold=0){
  toggleInput(true);
  try{
    const [{data,nodes}]=await Promise.all([
      (async()=>{const data=await api.start();return {data,nodes:data.done?[]:await Promise.all(data.kits.map(prepareKit))};})(),
      hold?new Promise(r=>setTimeout(r,hold)):Promise.resolve()
    ]);
    metrics(data);current=null;keyboard.reset();field.removeAttribute('data-result');verdict.textContent='';$('gate').hidden=true;
    if(data.done){$('kit-stage').hidden=true;$('complete').hidden=false;return;}
    $('kits').dataset.count=String(nodes.length);$('kits').replaceChildren(...nodes);$('kit-stage').hidden=false;$('complete').hidden=true;current=data.round_id;
  }catch{fail();}finally{toggleInput(false);}
}
async function finish(value){if(busy||!current)return;toggleInput(true);const id=current;try{const data=await api.guess(id,value);metrics(data);if(!['correct','already_completed','wrong','skip'].includes(data.status))throw Error('Invalid response');const reveal=typeof value==='string'&&value.trim()?wrongAnswer(data):'';if(data.status!=='skip'){const correct=data.status!=='wrong';keyboard.setAnswer(reveal||(correct&&typeof data.answer==='string'?data.answer:value));field.dataset.result=correct?'correct':'wrong';verdict.textContent=reveal?'Correct answer':correct?'Correct':'Incorrect';}await begin(data.status==='skip'?0:reveal?1400:250);}catch{fail();}}
function submit(value){if(normal(value))void finish(value);}
function skip(){void finish(null);}
async function connect(){if(busy)return;toggleInput(true);try{const user=await api.account();if(!user){gate('Football Kits','Sign in or play as a guest.',{guest:true,retry:false});return;}const data=await api.names();if(!Array.isArray(data)||data.length!==200||!data.every(n=>typeof n.label==='string'&&Array.isArray(n.aliases)&&n.aliases.every(a=>typeof a==='string')))throw Error('Club catalog unavailable');names=data.map(n=>({label:n.label,search:[n.label,...n.aliases].map(normal)}));await begin();}catch{fail();}finally{toggleInput(false);}}
$('retry').addEventListener('click',connect);
$('guest').addEventListener('click',async()=>{if(busy)return;$('guest').disabled=true;try{const token=await guestChallenge($('guest-check'),$('guest-turnstile-widget'));if(!token)return;await api.createGuest(token);await connect();}catch{fail();}finally{$('guest').disabled=false;}});
$('cancel-guest').addEventListener('click',()=>$('guest-check').close());
toggleInput(false);
if(location.origin==='https://www.disco.games')void connect();else gate('Preview','Live play is disabled outside Disco Games.',{retry:false,profile:false});
