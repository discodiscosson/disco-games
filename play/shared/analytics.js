/* Vercel Web Analytics and Speed Insights: optional, production-only telemetry.
   Both same-origin SDKs load after explicit consent, with public URL filters. */
(() => {
  'use strict';
  const origin='https://www.disco.games';
  if(location.origin!==origin||window.top!==window||!Array.isArray(window.discoAnalyticsPaths))return;
  const paths=new Set(window.discoAnalyticsPaths);
  const key='disco-analytics-choice-v1';
  const ttl=180*86400000;
  const swedish=document.documentElement.lang==='sv';
  let sdk=null, speedSdk=null, lastPath=null, panel=null, saveError=false, withdrawn=false;
  // Speed Insights measures document loads, not private or hash-based app views.
  const initialSpeedPath=publicPath(location.href);
  let speedEligible=!!initialSpeedPath;
  function privacySignal(){
    if(navigator.globalPrivacyControl===true)return 'Global Privacy Control';
    if(navigator.doNotTrack==='1'||navigator.doNotTrack==='yes'||window.doNotTrack==='1')return 'Do Not Track';
    return null;
  }
  function browserOptOut(){return privacySignal()!==null;}
  function storedChoice(){
    try{
      const data=JSON.parse(localStorage.getItem(key));
      return ['yes','no'].includes(data?.value)&&Number.isFinite(data.expires)&&data.expires>Date.now()?data.value:null;
    }catch{return null;}
  }
  function choice(){
    return browserOptOut()||withdrawn?'no':storedChoice();
  }
  function publicPath(value){
    try{
      const url=new URL(value,origin);
      // Never track query strings, OAuth callbacks, unknown fragments, profiles or account routes.
      if(url.origin!==origin||url.search||url.username||url.password)return null;
      let path=url.pathname.replace(/\/index\.html$/,'/').replace(/\.html$/,'').replace(/\/$/,'')||'/';
      if(url.hash){
        if(path==='/'&&url.hash==='#home')return '/';
        // Public library filters are counted at their real document URL, never as individual search terms.
        if(path.startsWith('/games')&&/^#games\/[a-z-]+(?:\/[a-z-]+)?$/.test(url.hash)&&paths.has(path))return path;
        if(path==='/games'&&url.hash==='#games')return path;
        // A section anchor on the legal policy is safe, but private app hashes are not.
        if(path==='/privacy'&&/^#[a-z-]+$/.test(url.hash))return path;
        return null;
      }
      return paths.has(path)?path:null;
    }catch{return null;}
  }
  function permittedReferrer(){
    if(!document.referrer)return true;
    try{
      const ref=new URL(document.referrer);
      // Do not forward arbitrary external paths, search terms or internal private URLs.
      return !ref.search&&!ref.hash&&(ref.origin===origin?publicPath(ref.href)!==null:ref.pathname==='/');
    }catch{return false;}
  }
  function beforeSend(event){
    if(choice()!=='yes'||event?.type!=='pageview'||!permittedReferrer())return null;
    const current=publicPath(location.href), path=publicPath(event.url);
    if(!current||!path||current!==path)return null;
    return {...event,url:origin+path};
  }
  function beforeSpeedSend(event){
    // Once the document has entered a private route, discard its remaining metrics.
    // The URL and route are normalized before any supported vital event is sent.
    if(!speedEligible||choice()!=='yes'||event?.type!=='vital'||!permittedReferrer())return null;
    const current=publicPath(location.href), path=publicPath(event.url);
    if(!current||current!==initialSpeedPath||path!==initialSpeedPath)return null;
    if(event.route!=null&&event.route!==initialSpeedPath)return null;
    return {...event,url:origin+initialSpeedPath,route:initialSpeedPath};
  }
  function trackSpeed(){
    if(publicPath(location.href)!==initialSpeedPath||(speedSdk&&choice()!=='yes'))speedEligible=false;
    if(!speedEligible||choice()!=='yes'||!permittedReferrer()||speedSdk)return;
    window.si=window.si||function(){(window.siq=window.siq||[]).push(arguments);};
    window.si('beforeSend',beforeSpeedSend);
    speedSdk=document.createElement('script');
    speedSdk.src='/_vercel/speed-insights/script.js';
    speedSdk.dataset.route=initialSpeedPath;
    speedSdk.referrerPolicy='no-referrer';
    speedSdk.async=true;
    speedSdk.onerror=()=>{speedSdk?.remove();speedSdk=null;window.siq=[];};
    document.head.append(speedSdk);
  }
  function track(){
    trackSpeed();
    const path=publicPath(location.href);
    if(choice()!=='yes'||!path||!permittedReferrer()){lastPath=null;return;}
    if(!sdk){
      window.va=window.va||function(){(window.vaq=window.vaq||[]).push(arguments);};
      window.va('beforeSend',beforeSend);
      sdk=document.createElement('script');
      sdk.src='/_vercel/insights/script.js';
      sdk.dataset.disableAutoTrack='1';
      sdk.referrerPolicy='no-referrer';
      sdk.async=true;
      sdk.onerror=()=>{sdk?.remove();sdk=null;lastPath=null;window.vaq=[];};
      document.head.append(sdk);
    }
    if(path!==lastPath){
      lastPath=path;
      window.va('pageview',{route:path,path});
    }
  }
  function closePanel(){panel?.remove();panel=null;}
  function save(value){
    if(value==='yes'&&browserOptOut()){updatePreference();return;}
    saveError=false;
    if(value==='no'){
      withdrawn=true;
      if(speedSdk)speedEligible=false;
    }
    try{
      localStorage.setItem(key,JSON.stringify({value,expires:Date.now()+ttl}));
      if(storedChoice()!==value)throw Error('Preference not saved');
      withdrawn=value==='no';
      closePanel();lastPath=null;track();updatePreference();
    }catch{
      // Never resume collection because writing a preference failed.
      withdrawn=true;saveError=true;
      if(speedSdk)speedEligible=false;
      updatePreference();
      const p=panel?.querySelector('[data-analytics-panel-status]');
      if(p)p.textContent=copy.saveError;
    }
  }
  const copy=swedish?{
    title:'Frivillig besöksstatistik',description:'Hjälp oss förstå vilka spel som används. Vercel mäter sidvisningar och hur snabbt sidorna fungerar, utan analyskakor. Ditt val påverkar inte spelen.',yes:'Tillåt',no:'Nej tack',policy:'Integritet',statusYes:'Besöksstatistik: tillåten',statusNo:'Besöksstatistik: avstängd',statusUnset:'Besöksstatistik: inget val gjort',blocked:signal=>'Besöksstatistik: avstängd av webbläsarens '+signal+'. Du kan behålla det skyddet; inget samtycke behövs för att spela.',saveError:'Kunde inte spara valet i webbläsaren. Besöksstatistik är avstängd på denna sida.'
  }:{
    title:'Optional website analytics',description:'Help us understand which games people play. Vercel measures page views and site performance without analytics cookies. Your choice does not affect the games.',yes:'Allow',no:'No thanks',policy:'Privacy',statusYes:'Analytics: allowed',statusNo:'Analytics: off',statusUnset:'Analytics: no choice yet',blocked:signal=>'Analytics: off because your browser sends '+signal+'. You can keep this protection; consent is not required to play.',saveError:'Could not save your preference in this browser. Analytics is off on this page.'
  };
  function updatePreference(){
    const status=document.querySelector('[data-analytics-status]');
    const signal=privacySignal(), current=choice();
    if(status)status.textContent=signal?copy.blocked(signal):saveError?copy.saveError:current==='yes'?copy.statusYes:current==='no'?copy.statusNo:copy.statusUnset;
    const controls=document.querySelector('[data-analytics-controls]');
    if(controls)controls.hidden=false;
    const allow=document.querySelector('[data-analytics-preferences]');
    if(allow)allow.disabled=!!signal||current==='yes';
    const reject=document.querySelector('[data-analytics-reject]');
    if(reject)reject.disabled=storedChoice()==='no'&&!saveError;
  }
  function showPanel(force=false){
    if(panel||browserOptOut()||!publicPath(location.href)||document.querySelector('[data-analytics-controls]')||(!force&&choice()))return;
    panel=document.createElement('aside');
    panel.className='disco-analytics-choice';
    panel.setAttribute('aria-label',copy.title);
    const heading=document.createElement('strong');heading.textContent=copy.title;
    const p=document.createElement('p');p.textContent=copy.description;
    const row=document.createElement('div');row.className='disco-analytics-actions';
    for(const [label,value] of [[copy.no,'no'],[copy.yes,'yes']]){
      const button=document.createElement('button');button.type='button';button.textContent=label;button.dataset.analyticsChoice=value;
      button.addEventListener('click',()=>save(value));row.append(button);
    }
    const link=document.createElement('a');link.href='/privacy#analytics';link.textContent=copy.policy;row.append(link);
    const status=document.createElement('p');status.dataset.analyticsPanelStatus='';status.setAttribute('role','status');
    panel.append(heading,p,row,status);document.body.append(panel);
  }
  function refresh(){
    if(!publicPath(location.href)||choice())closePanel();
    track();updatePreference();showPanel();
  }
  document.querySelector('[data-analytics-preferences]')?.addEventListener('click',()=>save('yes'));
  document.querySelector('[data-analytics-reject]')?.addEventListener('click',()=>save('no'));
  window.addEventListener('hashchange',refresh);
  window.addEventListener('popstate',refresh);
  window.addEventListener('storage',e=>{if(e.key===key||e.key===null){if(!saveError)withdrawn=false;refresh();}});
  window.addEventListener('pageshow',refresh);
  refresh();
})();
