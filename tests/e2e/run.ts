// Runs the browser journeys against the real application:
//
//   npm run test:e2e                         every journey
//   npm run test:e2e -- --only studio,shop   some of them
//   npm run test:e2e -- --no-build           skip the check that the site has been built
//
// It needs Playwright and its Chromium (an optional dependency: "npm install" then "npx playwright install chromium").
// The site is built first when it is missing or older than its sources. The application runs on a temporary
// database with the payment simulator; no real payment provider is contacted and nothing outside this machine is used.

import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { OUTPUT_DIR, runJourneys, type Journey } from './harness.ts';
import { accounts } from './journeys/accounts.ts';
import { admin } from './journeys/admin.ts';
import { responsive } from './journeys/responsive.ts';
import { shop } from './journeys/shop.ts';
import { sharing } from './journeys/sharing.ts';
import { studio } from './journeys/studio.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = process.argv.slice(2);
const only = (() => {
  const i = args.indexOf('--only');
  return i >= 0 ? (args[i + 1] ?? '').split(',').filter(Boolean) : [];
})();

const JOURNEYS: Journey[] = [studio, sharing, shop, accounts, admin, responsive];

function newest(dir: string): number {
  let t = 0;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    t = Math.max(t, e.isDirectory() ? newest(p) : statSync(p).mtimeMs);
  }
  return t;
}

function ensureBuilt(): void {
  const index = join(ROOT, 'dist', 'index.html');
  const sources = ['web', 'shared', 'public', 'art'].filter((d) => existsSync(join(ROOT, d)));
  const stale = !existsSync(index) || sources.some((d) => newest(join(ROOT, d)) > statSync(index).mtimeMs);
  if (!stale) return;
  console.log('# the site has not been built since its files changed, building it');
  const r = spawnSync(process.execPath, [join(ROOT, 'scripts', 'build.ts')], { cwd: ROOT, stdio: 'inherit' });
  if (r.status !== 0) {
    console.error('The build failed, so there is nothing to test. Fix the build first.');
    process.exit(1);
  }
}

if (!args.includes('--no-build')) ensureBuilt();
const unknown = only.filter((n) => !JOURNEYS.some((j) => j.name === n));
if (unknown.length > 0) {
  console.error(`No journey called ${unknown.join(', ')}. The journeys are: ${JOURNEYS.map((j) => j.name).join(', ')}.`);
  process.exit(2);
}

const started = performance.now();
const results = await runJourneys(JOURNEYS, { only });
const count = (s: string) => results.filter((r) => r.status === s).length;
console.log(`1..${results.length}`);
console.log(`# journeys ${new Set(results.map((r) => r.journey)).size}`);
console.log(`# steps ${results.length}`);
console.log(`# pass ${count('pass')}`);
console.log(`# fail ${count('fail')}`);
console.log(`# skipped ${count('skip')}`);
console.log(`# duration_ms ${(performance.now() - started).toFixed(0)}`);
if (count('fail') > 0) console.log(`# screenshots of the failures are in ${OUTPUT_DIR}`);
process.exit(count('fail') > 0 ? 1 : 0);
