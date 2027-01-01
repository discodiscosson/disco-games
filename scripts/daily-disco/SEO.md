# Separat SEO-avvikelse

Reproducerad på basversion 9cdafee före Daily Disco och på PR #229. Kör först node scripts/build.mjs och därefter node scripts/check-seo.mjs i samma katalog.

Bygget och dess SEO-kontroll passerar. Det sista byggsteget lägger till analysresurser sist i head. Den fristående kontrollen förväntar sig sedan att JSON-LD står sist och rapporterar Non-idempotent JSON-LD på / i build-seo-structured-data.mjs rad 138. Samma beteende på båda versionerna. Byggordning, analysgenerator och SEO-kontroller är oförändrade. Webbläsartester för SEO och integritet passerade i Chromium och WebKit. Hantera ordningsberoendet separat.
