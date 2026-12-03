// Runs once before the end-to-end tests: builds the app twice from the same code, as two releases, so that
// the tests can take an installed app from one to the next. KK_E2E_NO_BUILD=1 reuses the last builds.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { BUILD_NAME, BUILDS, ROOT } from './paths';

export default function build(): void {
  for (const key of ['a', 'b'] as const) {
    const dir = BUILDS[key];
    if (process.env.KK_E2E_NO_BUILD && existsSync(join(dir, 'sw.js'))) continue;
    execFileSync(
      process.execPath,
      [join(ROOT, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', dir, '--emptyOutDir', '--logLevel', 'warn'],
      { cwd: ROOT, env: { ...process.env, KK_BUILD: BUILD_NAME[key] }, stdio: 'inherit' },
    );
    // The same last step as `npm run build`: file sizes into the worker, and the offline check.
    execFileSync(process.execPath, [join(ROOT, 'tools/finish-build.mjs'), dir], { cwd: ROOT, stdio: 'pipe' });
  }
}
