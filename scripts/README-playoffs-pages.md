# Play-offs page generation

Edit the shared HTML template at `play/shared/playoffs/game.html` and the shared JS/CSS as before. Do not edit the generated sport pages directly.

`node scripts/build-playoffs-pages.mjs` creates the three static HTML pages with the correct initial title, heading, and Open Graph/Twitter metadata. Vercel runs this command for every deployment and rewrites the three existing public game URLs to those pages. All three still use the same JavaScript, CSS, API, and sport configuration.

The checked-in generated files are also available for simple local static serving. Regenerate them before committing a template change. The three PNG images in `share/` are public, static, sport-specific sharing artwork.
