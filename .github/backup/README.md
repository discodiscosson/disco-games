# Säkerhetskopiering och återläsning

Verktyget är manuellt och använder Python 3, PostgreSQL 17 och macOS. Det ändrar inte den äldre .command-filen. Inga projektadresser finns i koden. Ingen anslutning sker vid verifiering eller lokal övning. SQL-kopior är inte krypterade av pg_dump. Krypteringen ska finnas på varje lagringsenhet.

## Innan David tar en ny kopia

1. Kontrollera att en separat, läsbar kopia redan finns innan något ändras på nuvarande backupdisk. Radera eller formatera inte befintliga kopior. Använd en separat extern APFS-krypterad volym. Lås och lås upp den som prov. Spara återställningsnyckeln separat i godkänd lösenordshanterare.
2. Installera PostgreSQL 17-klienter från en betrodd källa om de saknas. Kontrollera att klienterna motsvarar databasversionen. Använd en betrodd CA-fil för båda databaserna. Om certifikatkedjorna skiljer sig måste filen innehålla båda godkända rotcertifikaten.
3. Hämta respektive direkt värdnamn i projektets anslutningsvy. Kontrollera projekt och ordning, huvudprojekt först och äldre Mumla därefter. Vid saknad direktanslutning eller certifikatfel ska körningen avbrytas. Sänk inte TLS-kraven.
4. Kör följande från repots rot i en privat Terminal efter beslut om backup. Byt ut sökvägarna. Ange bara värdnamnen när programmet frågar efter dem och lösenorden i pg_dump:s dolda dialog. Lägg aldrig lösenord i ett kommando.

```sh
python3 -B .github/backup/archive.py save /Volumes/KrypteradDisk --ca /saker/plats/ca.pem
```

Programmet kräver att macOS rapporterar extern krypterad volym. Båda pg_dump använder read-only som sessionsstandard, certifikat- och värdnamnsverifiering, custom-format och separata tidpunkter. Fel avbryter paret. Äldre kataloger berörs inte. Ingen automatisk gallring. Skydda halvfärdiga kataloger även efter avbruten körning.

## Verifiera och öva

- Spara manifestets SHA-256 och tidpunkt på en separat skyddad plats. Utan en oberoende referens kan en ersatt uppsättning inte autentiseras. Lägg en fullständig kopia på en annan krypterad enhet, verifiera därifrån och förvara frånkopplad.
- Ersätt parametrarna i följande kommando. Ange det separat sparade kontrollvärdet. Öppna aldrig arkiv från okänd källa.

```sh
python3 -B .github/backup/archive.py verify /Volumes/Reservdisk/disco-TIDSSTAMP --trusted KONTROLLVARDE
python3 -B .github/backup/rehearse.py
```

Första kommandot kontrollerar båda filerna och avkodar dem utan databasanslutning. Andra kommandot använder enbart nya lokala databaser och befintliga CI-data. Det provar Daily Disco-installationen, riktiga ändringsskript, poäng, två arkiv, återställning, omkontroll och paus. I den återlästa testdatabasen raderas ett syntetiskt konto inom en transaktion. Testet kräver att dess Daily Disco-val och rundor försvinner, jämför alla andra användares rader i dessa tabeller och rullar tillbaka. Det testar inte produktens raderings-API. Den andra databasen har bara en markör. Ingen verklig säkerhetskopia återställs.

En faktisk återställning måste beslutas separat. Förbered en helt avskärmad miljö med rätt PostgreSQL-version, roller och tillägg. Stäng av schemalagda jobb, integrationer, e-post och extern trafik. Kontrollera manifestet, återläs varje arkiv med pg_restore --exit-on-error i varsin ny tom databas och jämför schema, rättigheter och aggregerade kontrolltal med respektive bryttid. Kontrollera raderade konton innan data återöppnas. Bevara äldre Mumlas skrivspärr. Verifiera Auth, Storage-objekt, Vault och externa inställningar separat. Byt aldrig över produktion som del av en övning.

Föreslagna mål är daglig kopia, högst 24 timmars dataförlust och återstart inom åtta timmar. Bekräfta ansvar, ersättare, gallring och larm. Mät månadsvis återläsning samt kvartalsvis helhetsövning innan målen betraktas som uppfyllda.

## Raderingsprov

Det valfria provet i contracts/erasure.sql behöver den privata testmiljön och kontrollsummerade, sanerade funktionsdefinitioner. Miljön startar separata tillfälliga databaser med bara lokal socket och en tillfällig vy över syntetiska rader. Provet kräver att saknad identitet och avbruten transaktion inte ändrar data. Efter bekräftad radering jämförs samtliga kvarvarande rader i vyn. För äldre Mumla omfattas bara den syntetiska användartabellen. Återkallande av sessioner ingår inte. Inga funktionsdefinitioner eller register publiceras här.

Klientprovet i ordinarie CI kontrollerar även att ett annat konto bevaras om ett pågående raderingsanrop avbryts under ett kontobyte.

## Profilkontroller i den lokala övningen

Efter återläsning körs även projektets två SQL-migreringar för profilutseende och dagsresultat samt deras verifieringsskript. Testerna återanvänder profiltabellen ur Daily Discos befintliga testunderlag. De kräver förväntad rollåtkomst, fast sökväg för fem funktioner och rätt svar för besökare, gäst och två medlemmar. Ett separat raderingsprov jämför utseende, poäng, kalender och bonusvy före och efter och rullar tillbaka. Inga användarvärden loggas.

Autentisering, grundtabeller och poänghistorik kommer från befintlig syntetisk CI-data. Borttagning av en rad i auth.users testar kaskader och vyer. Testet verifierar varken raderings-API, borttagning av själva profiltabellens rader, externa tjänster eller driftbehörigheter.

## Speltabeller

Övningen behöver även Node.js 22 eller senare. En separat databas i samma tillfälliga kluster används för nio oberoende transaktioner. Testet läser originaldefinitioner för tabeller, villkor och poängvyer från docs, använder projektets lokala generatorer för åtta spel och syntetiska ID:n för Daily Flags. Inga privata scheman med dagens pussel eller externa hämtningar behövs. Vid ändrade mallgränser ska testet granskas igen.

Varje prov kontrollerar privata tabeller och RLS i den lokala miljön, två poänggivande rader, en rad utan poäng, unik rad per spelomgång och radering med bevarade jämförelserader. Akari, Skyscrapers, Kakuro, Battleships, Slitherlink och Discodoku kör dessutom valid_board och valid_solution på normala genererade bräden.

Provet använder direkta testinlägg. Det kör inte hela installationsmallarna, privata banker, individuella API-anrop för svar, gemensam poängbokföring eller globala topplistor. Det visar därför inte att en upprepad begäran endast belönas en gång eller att alla klienters svar saknar privata data.

I en tillfällig kopia av återläsningen testar två sessioner samtidigt det sjätte och sjunde ordinarie Daily Disco-resultatet. Provet kräver att den ena sessionen observerar den andra i låsväntan och att en upprepad skrivning fortfarande ger exakt en bonuspoäng. Indata är syntetiska spelhändelser. Installerad triggerkod används oförändrad.

## Regressioner på originalfunktioner

Samma lokala övning läser även de två dagliga Sudoku-spelens ursprungliga funktioner och rättighetsrader. Datum följer Stockholm. Normal och Hard får var sitt genererat pussel. Provet kontrollerar publik läsning utan lösningsfält, separata framsteg, gäst och medlem, statistik, ogiltig brädlängd, föregående datum och upprepad inlämning av en redan löst runda. Testet kräver oförändrade spelrader efter dessa anrop. Det provar inte bokföring av en ny lösning. Funktionerna för ny poäng och försök saknas i det lokala installationsunderlaget och ersätts inte.

Sex spel testar även den ursprungliga spärren mot ändring av publicerade pussel. Två testar kodning av syntetiska bräden. Daily Flags kontrollerar vunnen och förlorad omgång samt statistik före och efter speldagen. Inga testlösningar eller spelarsvar skrivs ut.

## Daily Sudoku coverage

The regular offline rehearsal installs both original grid triggers after seeding synthetic puzzles. It checks that an update raises the expected immutability exception in the correct trigger. The insert-time bank validators have additional private dependencies and are not covered by this test.

The optional contracts in contracts/ require a separately controlled private adapter and verified SQL evidence. Never pass an existing database or endpoint. The adapter starts a disposable cluster without TCP, checks the cluster directory and database before writes, supplies synthetic identities and game inputs, suppresses query text and stops the server on exit. ledger.sql expects the sample registration and twelve synthetic users in ddtest_main. The Python flow checks new awards and real transaction overlap. A reported missing cage dependency is a blocked submission test. Do not count it as a successful solution. Public CI runs the existing rehearsal, not private evidence.
