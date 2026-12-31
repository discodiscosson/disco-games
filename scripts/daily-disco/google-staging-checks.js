/* Test-only UI around the actual candidate shell auth functions. */
'use strict';
const stateKey = 'dd-google-rehearsal-' + discoRunId;
const aGames = dualDailyGames.slice(0,6).concat('sudoku-daily');
const bGames = dualDailyGames.slice(0,6).concat('killer-sudoku-daily');
const next = document.getElementById('next');
const result = document.getElementById('result');
const progress = document.getElementById('progress');
let stage = JSON.parse(sessionStorage.getItem(stateKey) || '{"phase":"start","passed":[]}');
let working = false, callbackReady = false, lastError = '';

function saveStage(fields) {
  stage = {...stage,...fields};
  sessionStorage.setItem(stateKey,JSON.stringify(stage));
}
function assertTest(ok, label) { if (!ok) throw new Error(label); }
function passed(label) {
  if (!stage.passed.includes(label)) saveStage({passed:[...stage.passed,label]});
}
function googleA() {
  assertTest(isLinkedGoogleUser(shellAuth.user, stage.a), 'Google-kontot har fel identitet');
}
async function assertGames(client, expected) {
  const {data,error} = await client.rpc('disco_home_snapshot',{}, {get:true});
  assertTest(!error && data?.daily_disco?.active === true &&
    JSON.stringify(data.daily_disco.games) === JSON.stringify(expected) &&
    JSON.stringify(data.daily_disco.next) === JSON.stringify(expected),
    'Spelvalet bevarades inte på rätt konto');
}
async function saveGames(expected) {
  const {data,error} = await shellAuth.privateClient.rpc('disco_daily_customize',{p_games:expected});
  assertTest(!error && JSON.stringify(data?.games)===JSON.stringify(expected),'Spelval kunde inte sparas');
  await assertGames(shellAuth.privateClient,expected);
}
async function createGuest(phase) {
  assertTest(!shellAuth.user && !storedAccountId(),'En tidigare session finns kvar');
  // Games, rather than the shell, create the initial anonymous session in the
  // real site. This fixture creates only that session; all subsequent Google
  // callback, linking, storage, fetch allowlist and sign-out code is the PR's.
  const guest = window.supabase.createClient(SUPABASE_URL,SUPABASE_ANON_KEY,
    {auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
  const {data,error} = await guest.auth.signInAnonymously({options:{data:{}}});
  assertTest(!error && data?.session && data.user?.is_anonymous===true,'Gästsession kunde inte skapas');
  shellAuthStorage.setItem(authStorageKey,JSON.stringify(data.session));
  saveStage({phase});
  location.reload();
}
async function signOutTo(phase) {
  await signOutShellAccount();
  assertTest(!storedAccountId() && !shellAuth.user && !shellAuth.error,'Utloggningen kunde inte verifieras');
  saveStage({phase});
}
function oauth(switchGuest) {
  return signInWithGoogle('/#profile',switchGuest);
}
async function step() {
  if (working || shellAuth.loading || shellAuth.busy) return;
  working=true;
  lastError='';
  redrawTest();
  try {
    switch (stage.phase) {
      case 'start':
        await createGuest('guestA'); break;
      case 'guestA':
        assertTest(shellAuth.user?.is_anonymous===true && shellAuth.privateClient,'Gäst A saknas');
        await saveGames(aGames);
        saveStage({phase:'linkA',a:shellAuth.user.id});
        passed('Gäst A: eget spelval sparat');
        await oauth(true); break;
      case 'linkA':
        if (shellAuth.user?.is_anonymous) {
          assertTest(shellAuth.user.id===stage.a,'Fel gäst');
          await oauth(true); break;
        }
        googleA();
        await assertGames(shellAuth.privateClient,aGames);
        const stored = JSON.parse(shellAuthStorage.getItem(authStorageKey));
        assertTest(!('provider_token' in stored) && !('provider_refresh_token' in stored),'Google-provider-token sparades');
        passed('Google-länkning: samma UUID, samma spelval, inga provider-tokens i delad session');
        await signOutTo('signinA'); break;
      case 'signinA':
        if (!shellAuth.user) { await oauth(false); break; }
        googleA();
        await assertGames(shellAuth.privateClient,aGames);
        passed('Utloggning och ny Google-inloggning: samma konto och spelval');
        await signOutTo('startB'); break;
      case 'startB':
        await createGuest('guestB'); break;
      case 'guestB': {
        assertTest(shellAuth.user?.is_anonymous===true && shellAuth.user.id!==stage.a,'Gäst B saknas');
        await saveGames(bGames);
        const {data,error} = await authClient.auth.getSession();
        assertTest(!error && data.session?.user?.id===shellAuth.user.id,'Fel gästsessions-ID');
        // One short-lived local test JWT checks B's preference after the switch;
        // it is never sent anywhere except this disposable localhost API.
        sessionStorage.setItem(stateKey+'-b-token',data.session.access_token);
        saveStage({phase:'switchB',b:shellAuth.user.id});
        passed('Gäst B: separat identitet och separat spelval');
        await oauth(true); break;
      }
      case 'switchB': {
        if (shellAuth.user?.is_anonymous) {
          assertTest(shellAuth.user.id===stage.b,'Fel gäst vid kontobyte');
          await oauth(true); break;
        }
        googleA();
        await assertGames(shellAuth.privateClient,aGames);
        const bToken = sessionStorage.getItem(stateKey+'-b-token');
        assertTest(bToken,'Testsession B saknas');
        const bClient = window.supabase.createClient(SUPABASE_URL,SUPABASE_ANON_KEY,{
          accessToken:async()=>bToken,global:{fetch:readOnlyShellFetch}});
        await assertGames(bClient,bGames);
        sessionStorage.removeItem(stateKey+'-b-token');
        passed('Kontobyte till befintligt Google-konto: båda spelvalen kvar på rätt identitet');
        await signOutTo('done');
        passed('Slutlig utloggning verifierad');
        break;
      }
    }
  } catch (e) {
    // All user-visible messages are fixed assertions or a generic failure;
    // never print SDK responses, callback URL, e-mail, ID or credentials.
    const msg=String(e?.message||'');
    const safe=['Google-kontot har fel identitet','Spelvalet bevarades inte på rätt konto',
      'Spelval kunde inte sparas','En tidigare session finns kvar','Gästsession kunde inte skapas',
      'Utloggningen kunde inte verifieras','Gäst A saknas','Fel gäst','Google-provider-token sparades',
      'Gäst B saknas','Fel gästsessions-ID','Fel gäst vid kontobyte','Testsession B saknas'];
    lastError=safe.includes(msg)?msg:'Teststeget kunde inte verifieras. Kontrollera lokal Auth-konfiguration.';
  } finally {working=false;redrawTest();}
}
function redrawTest() {
  if (!callbackReady) return;
  const phase=stage.phase;
  const user=shellAuth.user;
  const labels={
    start:'1. Skapa gäst A',
    guestA:'2. Spara spelval och länka Google',
    linkA:user?.is_anonymous?'Försök länka Google igen':'3. Verifiera länkning och logga ut',
    signinA:user?'5. Verifiera återinloggning och logga ut':'4. Logga in med samma Google-konto',
    startB:'6. Skapa en separat gäst B',
    guestB:'7. Spara annat spelval och välj befintligt Google-konto',
    switchB:user?.is_anonymous?'Försök välja befintligt Google-konto igen':'8. Verifiera kontoisolering och logga ut',
    done:'Google OAuth-test klart'
  };
  next.textContent=labels[phase]||'Okänt testläge';
  next.disabled=working||shellAuth.loading||shellAuth.busy||phase==='done';
  const lines=stage.passed.map(x=>'PASS: '+x);
  if(phase==='done') lines.push('PASS: Google OAuth, PKCE, gästlänkning, återinloggning, kontobyte och Daily Disco-spelval (lokal staging).');
  if(lastError) lines.push('STOPP: '+lastError);
  // The actual shell code exposes fixed notices, never provider responses.
  if(shellAuth.error) lines.push(shellAuth.error);
  if(shellAuth.notice) lines.push(shellAuth.notice);
  result.textContent=lines.join('\n');
  progress.textContent=shellAuth.loading?'Verifierar session…':
    shellAuth.busy?'Google-inloggning pågår…':user?.is_anonymous?'Verifierad lokal gäst':
    user?'Verifierat lokalt Google-konto':'Utloggad i den lokala testmiljön';
}
next.addEventListener('click',step);
(async()=>{
  await startShellAuth();
  callbackReady=true;
  redrawTest();
  setInterval(redrawTest,300);
})();
