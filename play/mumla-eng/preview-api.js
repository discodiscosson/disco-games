// Preview only. This sample is not a production solution.
const sample={word:'cabin',word_class:'noun',definition:'A small, simple building, often in the countryside.',forms:[{label:'Plural',value:'cabins'}],example:'We stayed in a cabin by the lake.'};
const key='disco-mumla-eng-preview-v1';
let play={guesses:[],results:[],done:false,won:false},allowed;
try {const saved=JSON.parse(localStorage.getItem(key));if(Array.isArray(saved?.guesses)&&saved.guesses.length<=6&&saved.results?.length===saved.guesses.length)play=saved;}catch{}
function score(guess,word){
 const rest=[];
 const colors=[...guess].map((letter,i)=>{if(letter===word[i])return 'hit';rest.push(word[i]);return 'miss';});
 return colors.map((color,i)=>{if(color==='hit')return color;const j=rest.indexOf(guess[i]);if(j<0)return color;rest.splice(j,1);return 'near';});
}
export const api={
 async puzzle(){const r=await fetch(new URL('./allowed.txt',import.meta.url));if(!r.ok)throw Error('Dictionary unavailable');allowed=new Set((await r.text()).split(/\s+/));return {label:'Preview · Sample word'};},
 async myPlay(){return play;},
 async guess(guess){if(play.done)return {status:'closed'};if(!/^[a-z]{5}$/.test(guess)||!allowed.has(guess))throw Object.assign(Error('Invalid word'),{code:'invalid_word'});const result=score(guess,sample.word);play.guesses.push(guess);play.results.push(result);play.won=result.every(c=>c==='hit');play.done=play.won||play.guesses.length===6;try{localStorage.setItem(key,JSON.stringify(play));}catch{}return {status:'ok',result,solved:play.won,done:play.done};},
 async wordDetails(){return play.done?sample:null;}
};
