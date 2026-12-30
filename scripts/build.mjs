import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const steps = [
  "scripts/build-playoffs-pages.mjs",
  "scripts/build-guest-google.mjs",
  "scripts/build-game-favicons.mjs",
  "scripts/check-game-frame.mjs",
  "scripts/check-elements.mjs",
  "scripts/build-static-home.mjs",
  "scripts/build-seo-categories.mjs",
  "scripts/build-seo-information.mjs",
  "scripts/build-seo.mjs",
  "scripts/build-seo-metadata.mjs",
  "scripts/build-seo-share.mjs",
  "scripts/build-seo-guides.mjs",
  "scripts/build-seo-structured-data.mjs",
  "scripts/build-seo-categories.mjs",
  "scripts/check-seo.mjs",
  "scripts/build-analytics.mjs"
];

// Run all build steps in the original order; stop on the first failure.
for (const step of steps) {
  console.log('Building: ' + step);
  const result = spawnSync(process.execPath, [fileURLToPath(new URL(step, root))], {
    cwd: fileURLToPath(root),
    stdio: 'inherit'
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    console.error('Build failed: ' + step + (result.signal ? ' (' + result.signal + ')' : ''));
    process.exit(result.status ?? 1);
  }
}
