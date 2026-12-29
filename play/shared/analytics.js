/* Vercel Web Analytics, deliberately limited to consented public page views.
   The same-origin Vercel HTML SDK is loaded only after opt-in. No custom events. */
(() => {
  'use strict';
  const origin='https://www.disco.games';
  if(location.origin!==origin||window.top!==window||!Array.isArray(window.discoAnalyticsPaths))return;
  const paths=new Set(window.discoAnalyticsPaths);
  const key='disco-analytics-choice-v1';
  const ttl=180*86400000;
  const swedish=document.documentElement.lang==='sv';
  let sdk=null, lastPath=null, panel=null;
  function browserOptOut(){
    return navigator.globalPrivacyControl===true||navigator.doNotTrack==='1'||navigator.doNotTrack==='yes'||window.doNotTrack==='1';
  }
  function choice(){
    if(browserOptOut())return 'no';
    try{
      const data=JSON.parse(localStorage.getItem(key));
      return ['yes','no'].includes(data?.value)&&Number.isFinite(data.expires)&&data.expires>Date.now()?data.value:null;
    }catch{return null;}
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
  function track(){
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
    try{
      localStorage.setItem(key,JSON.stringify({value,expires:Date.now()+ttl}));
      if(choice()!==value&&!(browserOptOut()&&value==='no'))throw Error('Preference not saved');
      closePanel();lastPath=null;track();updatePreference();
    }catch{
      closePanel();
      // Storage restrictions must never cause implicit opt-in.
      updatePreference();
    }
  }
  const copy=swedish?{
    title:'Frivillig besöksstatistik',description:'Hjälp oss förstå vilka spel som används. Vercel Analytics mäter sidvisningar utan analyskakor. Ditt val påverkar inte spelen.',yes:'Tillåt',no:'Nej tack',policy:'Integritet',statusYes:'Besöksstatistik: tillåten',statusNo:'Besöksstatistik: avstängd',statusUnset:'Besöksstatistik: inget val gjort'
  }:{
    title:'Optional website analytics',description:'Help us understand which games people play. Vercel Analytics measures page views without analytics cookies. Your choice does not affect the games.',yes:'Allow',no:'No thanks',policy:'Privacy',statusYes:'Analytics: allowed',statusNo:'Analytics: off',statusUnset:'Analytics: no choice yet'
  };
  function updatePreference(){
    const status=document.querySelector('[data-analytics-status]');
    if(status)status.textContent=choice()==='yes'?copy.statusYes:choice()==='no'?copy.statusNo:copy.statusUnset;
    const controls=document.querySelector('[data-analytics-controls]');
    if(controls)controls.hidden=false;
  }
  function showPanel(force=false){
    if(panel||browserOptOut()||!publicPath(location.href)||(!force&&choice()))return;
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
    panel.append(heading,p,row);document.body.append(panel);
  }
  function refresh(){
    if(!publicPath(location.href)||choice())closePanel();
    track();updatePreference();showPanel();
  }
  document.querySelector('[data-analytics-preferences]')?.addEventListener('click',()=>showPanel(true));
  document.querySelector('[data-analytics-reject]')?.addEventListener('click',()=>save('no'));
  window.addEventListener('hashchange',refresh);
  window.addEventListener('popstate',refresh);
  window.addEventListener('storage',e=>{if(e.key===key||e.key===null)refresh();});
  window.addEventListener('pageshow',refresh);
  refresh();
})();
