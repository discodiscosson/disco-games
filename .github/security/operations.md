# Återställning och incidenter – förslag för beslut

## Säkerhetskopiering

- Utse ordinarie ansvarig och ersättare. Föreslå daglig kopiering, högst 24 timmars dataförlust (RPO) och högst åtta timmar till återöppning (RTO). Mät från senaste verifierat användbara kopia respektive från avbrott till fungerande tjänst.
- David ansvarar manuellt för kryptering av backupdisken. Kontrollera först att en andra läsbar kopia finns. Använd inte radering eller omformatering som genväg. Lås och lås upp enheten som prov. Förvara återställningsnyckeln separat och dokumentera endast att åtkomst provats.
- Ta separata tidsstämplade kopior av huvuddatabasen och äldre Mumla via befintlig lokal rutin. Kontrollera rätt volym och behörigheter, ledigt utrymme, båda slutstatusarna och respektive kontrollsumma. Verifiera full läsning av arkiven. Kopiorna har olika bryttider.
- Förvara en andra krypterad kopia på annan plats, frånkopplad mellan tillfällena. Kontrollera läsbarhet därifrån. Behåll senaste verifierade uppsättning tills nästa är kontrollerad. Besluta gallring och hantering av raderade konton innan automatisk rotation införs. Vid missat dygn eller läsfel ska ansvarig larmas samma dag.
- Dokumentera separat reservväg för Auth-konfiguration, OAuth, Storage-objekt, roller, Vault, domän och driftsinställningar. Bekräfta faktisk täckning. Förvara nycklar i godkänd separat förvaring.
- Öva månatligen på isolerad PG17 utan externa anslutningar, schemalagda jobb, e-post eller webhooks. Verifiera kontrollsummor mot separat manifest. Återläs varje arkiv i varsin ny tom databas med kompatibla roller och tillägg. Stoppa vid fel. Jämför schema, rättigheter och aggregerade kontrolltal mot respektive kopieringstid. Kör funktionstester med syntetiska konton i separat testmiljö. Protokollför tid, avvikelser och godkännare utan persondata.
- Öva kvartalsvis hela tjänsten inklusive återställning av beroenden och åtkomst för ersättaren. Kontrollera om raderingar behöver återtillämpas före öppning. Bevara äldre Mumlas skrivspärr. Produktionsåtergång kräver separat beslut, fungerande återgångsplan och verifierade kontroller.

## Incidentkort

1. Notera UTC-tid, upptäckt, omfattning och incidentansvarig. Eskalera misstänkt läcka, kontoövertagande och pågående dataförlust omedelbart till ansvarig via betrodd kanal. Bevara skyddade original och en tidslinje. Lägg inga råloggar, nycklar eller personuppgifter i ärenden.
2. Begär beslut om minsta möjliga avgränsning. Vid misstänkt dataläckage avgränsas den berörda funktionen. Bedöm berörda datakategorier, tidsfönster och omfattning. Låt dataskyddsansvarig direkt bedöma anmälningsskyldighet, tidsfrister och information till berörda.
3. Vid administratörsintrång används en betrodd reservadministratör och en ren enhet. Begär spärr av berört konto, sessioner och integrationer. Granska ändrade roller, återställningsvägar och driftsändringar. Återställ MFA och kontrollera åtkomst före återöppning.
4. Vid misstänkt fusk säkras avgränsat underlag. Föreslå paus av berörd poängutdelning. Jämför resultat med serverbekräftade rundor i isolerad kopia. Simulera omräkning och kontrollera dubbletter, periodgränser, gäster och streaks innan godkänd rättelse. Skriv inte över originalhistorik.
5. Vid nyckelrotation kartläggs beroende tjänster. Ersätt nyckeln i godkänd förvaring, byt konsumenterna, verifiera och återkalla den gamla. Vid pågående missbruk prioriteras omedelbar spärr efter beslut. Kontrollera att gammal åtkomst upphört. Förvara endast referens och tid i protokollet.
6. Återställ från verifierat ren version. Kontrollera gäststart, inloggning, profilisolering, poäng, statistik och SEO. Ansvarig godkänner stegvis öppning. Följ fel, behörighetsändringar och poängavvikelser. Avbryt vid ny avvikelse. Dokumentera grundorsak, korrigering, ansvar och datum för omprov.

Larmförslag omfattar misslyckad backup, administratörsändringar, ökade autentiseringsfel, ovanliga poängvolymer och driftfel. Utse mottagare och reserv, kalibrera mot normal trafik och öva med syntetiskt larm före aktivering.
