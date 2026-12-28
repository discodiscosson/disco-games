import { shouldShowAnswers } from '../shared/quiz-settings.js?v=shorturls1';
import { createDiscoKeyboard } from '../shared/keyboard.js?v=scrollall1';
import { createSuggestions } from '../shared/suggestions.js';
import { createDiscoRpcClient } from '../shared/disco-rpc.js';
import { guestChallenge } from '../flag-quiz/turnstile.js';
const byId=id=>document.getElementById(id);
const main=document.querySelector('main');
const client=createDiscoRpcClient();
const result=byId('capital-result');
const flag=byId('flag');
let user=null, state=null, suggest=()=>[], busy=false, active=false, generation=0, resetAt=NaN, clockOffset=0;
const keyboard=createDiscoKeyboard(byId('answer-keyboard'),{
  submitOnSuggestion:true,suggestionLimit:3,scrollAllSuggestions:true,hideEmptySuggestions:true,
  suggest:text=>suggest(text),placeholder:'Country…',onSubmit:guess=>submit(guess),onSkip:()=>submit(null)
});
const skip=document.createElement('button');skip.id='skip';skip.type='button';skip.textContent='Skip';
skip.onclick=()=>submit(null);byId('answer-keyboard').querySelector('.disco-answer').append(skip);
function controls(enabled){
 active=enabled;keyboard.setEnabled(enabled);skip.disabled=!enabled;
 byId('start').disabled=busy||!user||!state?.available||state?.done;
 byId('open-settings').disabled=busy;
}
function status(text='',retry=false){
 byId('feedback').textContent=text;byId('notice').hidden=!text;
 byId('retry').hidden=!retry;
 byId('start-guest').hidden=true;byId('pilot-profile').hidden=true;
}
function checkSession(){if(!client.matchesSession()){location.reload();return false;}return true;}
function view(id){
 for(const key of ['album','play','summary'])byId(key).hidden=key!==id;
 main.classList.toggle('playing',id==='play');byId('round-head').hidden=id!=='play';
 main.querySelector('.game-leaderboard').hidden=id==='play';
 status();window.scrollTo(0,0);
}
function marks(target,answers,index){
 target.replaceChildren(...Array.from({length:10},(_,i)=>{
  const mark=document.createElement('i');mark.className=answers[i]?.status||(i===index?'current':'');
  mark.setAttribute('aria-label','Flag '+(i+1)+': '+(answers[i]?.status||(i===index?'current':'unanswered')));
  return mark;
 }));
}
function adopt(data){
 if(!data||typeof data.available!=='boolean'||typeof data.day!=='string'||!Array.isArray(data.answers)||
    data.index!==data.answers.length||!Number.isInteger(data.index)||data.index<0||data.index>10||
    !Number.isInteger(data.correct_count)||data.correct_count<0||data.correct_count>data.index||
    data.answers.some((a,i)=>a.index!==i||!['correct','wrong','skipped'].includes(a.status))||
    data.done!==(data.index===10)||data.won!==(data.done&&data.correct_count===10))throw Error('Invalid state');
 state=data;resetAt=Date.parse(data.reset_at);clockOffset=Date.parse(data.server_now)-Date.now();
}
function showIntro(){
 view('album');controls(false);byId('daily-meta').textContent=state?.available?'Today’s puzzle #'+state.number:'Puzzle unavailable';
 byId('start').textContent=state?.started?'Continue today’s round':'Start today’s round';
 if(!state?.available){status('Today’s flags are unavailable.');return;}
 if(!user){status('Sign in or play as guest to start.');byId('start-guest').hidden=false;byId('pilot-profile').hidden=false;}
}
async function showQuestion(run){
 if(!state?.question?.svg?.includes('<svg')||state.index>=10)throw Error('Missing flag');
 controls(false);view('play');flag.hidden=true;
 byId('position').textContent='Flag '+(state.index+1)+' of 10';
 marks(byId('marks'),state.answers,state.index);
 let streak=0;for(let i=state.answers.length-1;i>=0&&state.answers[i].status==='correct';i--)streak++;
 byId('capital-streak').hidden=!streak;byId('capital-streak-text').textContent=streak+' in a row';
 byId('continent').textContent=state.question.continent||'';byId('continent').hidden=!state.question.continent;
 byId('proportions').hidden=!state.question.checked;
 flag.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(state.question.svg);
 await flag.decode();if(run!==generation||!checkSession())return;
 flag.hidden=false;keyboard.reset();busy=false;controls(true);
}
function showSummary(){
 view('summary');controls(false);
 byId('summary-title').textContent=state.won?'Perfect round!':'Round complete';
 byId('score').textContent=state.correct_count+' / 10 correct';
 byId('points').textContent=state.won?'+1 leaderboard point':'0 points · 10/10 needed';
 marks(byId('summary-marks'),state.answers,-1);
 byId('review').replaceChildren(...state.answers.map(a=>{
   const li=document.createElement('li');li.textContent=(a.status==='correct'?'✓ ':a.status==='skipped'?'– ':'✗ ')+a.name;return li;
 }));
}
async function load({resume=false}={}){
 const run=++generation;busy=true;controls(false);status('Loading flags…');
 try{
  user=await client.account();
  const data=await (user?client.rpc('disco_daily_flags_state',{}):client.publicRpc('disco_daily_flags_state'));
  if(run!==generation||!checkSession())return;
  adopt(data);
  if(user&&state.available&&!state.done){
   const names=await client.publicRpc('disco_daily_flags_names');
   if(run!==generation||!checkSession())return;
   if(!Array.isArray(names)||!names.length)throw Error('Missing names');
   suggest=createSuggestions(names);
  }
  busy=false;
  if(state.done)showSummary();else if(resume&&state.started)await showQuestion(run);else showIntro();
 }catch{
  if(run!==generation)return;
  state=null;busy=false;view('album');controls(false);status('Could not load today’s flags.',true);
  byId('pilot-profile').hidden=false;
 }
}
async function start(){
 if(busy||!user||!state?.available||state.done||!checkSession())return;
 const run=++generation;busy=true;controls(false);status('Opening today’s round…');
 try{
  const data=await client.rpc('disco_daily_flags_start',{p_day:state.day});
  if(run!==generation||!checkSession())return;
  if(data.status==='stale'||data.status==='unavailable')return load();
  adopt(data);
  if(state.done){busy=false;return showSummary();}
  await showQuestion(run);
 }catch{if(run!==generation)return;busy=false;controls(false);status('Could not start the round.',true);}
}
async function submit(guess){
 if(busy||!active||!checkSession())return;
 const run=generation, index=state.index;
 busy=true;controls(false);status('Saving answer…');
 try{
  const data=await client.rpc('disco_daily_flags_answer',{p_day:state.day,p_index:index,p_guess:guess});
  if(run!==generation||!checkSession())return;
  if(['stale','conflict','not_started'].includes(data.status)){await load({resume:true});return;}
  if(data.status!=='accepted'||data.result?.index!==index||!['correct','wrong','skipped'].includes(data.result.status)||typeof data.result.name!=='string')throw Error('Answer unavailable');
  const answer=data.result;
  busy=false;controls(false);status();
  marks(byId('marks'),[...state.answers,answer],-1);
  result.dataset.result=answer.status==='correct'?'correct':'wrong';
  byId('capital-result-title').textContent={correct:'Correct',wrong:'Incorrect',skipped:'Skipped'}[answer.status];
  byId('capital-result-streak').textContent=data.correct_count+' / 10 correct';
  byId('result-art').src=flag.src;
  const name=byId('capital-result-answer');name.textContent=answer.name;
  name.hidden=answer.status!=='correct'&&!shouldShowAnswers();
  byId('reveal').hidden=!name.hidden;
  byId('progress').textContent='Flag '+(index+1)+' of 10';
  byId('capital-result-guess').hidden=answer.status!=='wrong';
  byId('capital-result-guess').textContent=answer.status==='wrong'?'You guessed '+answer.guess:'';
  byId('capital-next').textContent=data.done?'See result →':'Next flag →';
  result.showModal();
 }catch{
  if(run!==generation)return;
  busy=false;controls(false);status('Could not confirm your answer. Reload progress.',true);
 }
}
byId('start').onclick=start;
byId('retry').onclick=()=>load({resume:true});
byId('capital-next').onclick=()=>{result.close();void load({resume:true});};
byId('reveal').onclick=()=>{byId('capital-result-answer').hidden=false;byId('reveal').hidden=true;};
result.oncancel=e=>e.preventDefault();
const guestDialog=byId('guest-check');
byId('cancel-guest').onclick=()=>guestDialog.close();
byId('start-guest').onclick=async()=>{
 if(busy)return;
 busy=true;controls(false);byId('start-guest').disabled=true;
 try{await client.createGuest(await guestChallenge(guestDialog,byId('turnstile-widget')));await load();}
 catch{busy=false;controls(false);status('Guest verification failed. Try again or sign in.');byId('start-guest').hidden=false;byId('pilot-profile').hidden=false;}
 finally{byId('start-guest').disabled=false;}
};
function refreshIfNeeded(){
 if(busy||document.hidden||result.open||document.querySelector('dialog[open]'))return;
 if(state&&!checkSession())return;
 if(state&&Date.now()+clockOffset>=resetAt)void load();
}
window.addEventListener('focus',refreshIfNeeded);
window.addEventListener('pageshow',e=>{if(e.persisted)void load();});
document.addEventListener('visibilitychange',refreshIfNeeded);
setInterval(refreshIfNeeded,1000);
void load();
