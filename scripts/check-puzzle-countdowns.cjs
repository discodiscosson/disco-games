const fs=require('node:fs');
const path=require('node:path');
function checkCountdowns(home,library,guest,css){
 const eq=(a,b)=>{if(a!==b)throw Error(JSON.stringify([a,b]));};
 const extract=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i);if(i<0||j<0)throw Error(a);return s.slice(i,j);};
 for(const s of [home,library,guest,css])if(/data-(?:home|library)(?:-weekly)?-clock|homeClockText|libraryWeeklyClock|New puzzles in|weeklyClock/.test(s))throw Error('Countdown remains');
 const markup=new Function('dailyCarouselMarkup',extract(home,'function dailyBoxMarkup(','\n}')+'\n}'+extract(home,'function weeklyBoxMarkup(','function libraryWeeklyReset(')+'\nreturn {dailyBoxMarkup,weeklyBoxMarkup};')(()=>'<div class="daily-carousel"></div>');
 for(const html of [markup.dailyBoxMarkup('home'),markup.dailyBoxMarkup('library'),markup.weeklyBoxMarkup()]){
   if(!html.includes('daily-carousel')||!/<h2[^>]*>(Daily|Weekly)<\/h2>/.test(html)||/<p\b/.test(html))throw Error('Heading layout');
 }
 const now=Date.now(),past=new Date(now-60000).toISOString(),future=new Date(now+3600000).toISOString();
 const state={root:{isConnected:true},clockOffset:0,utcDay:new Date(now).toISOString().slice(0,10),weeklyReset:now+3600000,snapshot:{daily:{mumla:{reset_at:future}},weekly:{}}};
 let paints=0,refreshes=0;
 const tick=new Function('homeState','dailyPuzzles','document','renderHomeDaily','refreshHome',extract(home,'function homeTick(','function renderHomeDaily(')+'return homeTick;')(state,['mumla'],{hidden:false},()=>paints++,()=>refreshes++);
 tick(state);eq(paints,0);eq(refreshes,0);
 state.snapshot.daily.mumla.reset_at=past;tick(state);eq(state.snapshot.daily.mumla,undefined);eq(paints,1);eq(refreshes,1);
 state.weeklyReset=now-60000;tick(state);eq(state.snapshot.weekly,null);eq(paints,2);eq(refreshes,2);
 const ls={offset:0,daily:{mumla:{reset_at:future}},weeklyReset:now+3600000,weekly:{}};
 let reads=0;
 const ltick=new Function('dailyPuzzles','readLibrary',extract(library,'function libraryTick(','function mountLibrary(')+'return libraryTick;')(['mumla'],()=>reads++);
 ltick(ls);eq(reads,0);ls.daily.mumla.reset_at=past;ltick(ls);eq(reads,1);eq(ls.daily.mumla,undefined);
 ls.weeklyReset=now-60000;ltick(ls);eq(reads,2);eq(ls.weekly,null);
 if(!guest.includes('state.weeklyTimer = setTimeout')||!guest.includes('readGuestHome(state)'))throw Error('Guest refresh removed');
 return 'PASS: no countdown markup or writers, daily/weekly headings retained, automatic rollover preserved';
}
console.log(checkCountdowns(...['mobile-shell/home.js','mobile-shell/games-library.js','mobile-shell/guest-home.js','mobile-shell/games-library.css'].map(p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8'))));
