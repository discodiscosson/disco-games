const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const context = vm.createContext({document:{addEventListener(){}}});
vm.runInContext(fs.readFileSync(require('node:path').join(__dirname,'../mobile-shell/profile-style.js'),'utf8'),context);
const result = vm.runInContext(`({
  palette:discoProfilePalette,
  normalized:normalizeProfileStyle({initials:'AB3',color:'ocean'}),
  rejected:normalizeProfileStyle({initials:'A B',color:'url(x)'}),
  emoji:validProfileInitials('★'),
  over:validProfileInitials('ABCD'),
  control:validProfileInitials('A\\u200b')
})`,context);
const r=JSON.parse(JSON.stringify(result));
assert.equal(r.palette.length,20);
assert.equal(new Set(r.palette.map(x=>x.id)).size,20);
assert.deepEqual(r.normalized,{initials:'AB3',color:'ocean'});
assert.deepEqual(r.rejected,{initials:null,color:null});
assert.equal(r.emoji,true); assert.equal(r.over,false); assert.equal(r.control,false);
const lum = hex => hex.slice(1).match(/../g).map(x=>parseInt(x,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
for(const c of r.palette){const a=lum(c.background),b=lum(c.foreground); assert.ok((Math.max(a,b)+.05)/(Math.min(a,b)+.05)>=4.5,c.name);}
console.log('Profile customization palette and validation passed');

const painting = vm.runInContext(`(() => {
  const avatar={dataset:{},textContent:''},card={dataset:{}};
  setProfileStyle(avatar,card,{initials:'W3W',color:'grape'},'DL');
  const chosen={avatar:avatar.textContent,length:avatar.dataset.avatarLength,color:card.dataset.profileColor};
  setProfileStyle(avatar,card,{},'DL');
  return {chosen,reset:{avatar:avatar.textContent,color:card.dataset.profileColor||null}};
})()`,context);
assert.deepEqual(JSON.parse(JSON.stringify(painting)),{chosen:{avatar:'W3W',length:'3',color:'grape'},reset:{avatar:'DL',color:null}});
context.shellAuth={profile:{username:'Example',style:{initials:'<3',color:'ocean'}}};
context.profileInitials=()=> 'EX';
context.escapeRankingText=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const form=vm.runInContext('profileStyleForm()',context);
assert.equal((form.match(/type="radio"/g)||[]).length,21);
assert.ok(form.includes('value="ocean" checked'));
assert.ok(form.includes('value="&lt;3"'));
console.log('Avatar paint/reset and picker markup passed');
