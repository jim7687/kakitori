// Where the end-to-end tests find what they serve.
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('../../../', import.meta.url));

/** The app built twice from the same code, as two releases ("a", then "b"). Made by build.ts. */
export const BUILDS = { a: join(ROOT, '.cache/e2e/a'), b: join(ROOT, '.cache/e2e/b') } as const;

/** The end of each build's id, as the app shows it in <html data-build>. */
export const BUILD_NAME = { a: 'e2e-a', b: 'e2e-b' } as const;

/**
 * The worker that can be put on the 1.x site before Kakitori 2 is released (tests/e2e/bridge-site/sw.js):
 * it keeps an installed 1.x whole until the new app is completely saved.
 */
export const BRIDGE = join(ROOT, 'tests/e2e/bridge-site');

/**
 * A stand-in for Kakitori 1.x with its real service worker. To run the same tests against the real app, check
 * out 1.8.3 somewhere inside this folder (git worktree add .cache/v1 b0f251b) and name it in KK_LEGACY_DIR.
 */
export const LEGACY = process.env.KK_LEGACY_DIR
  ? join(ROOT, process.env.KK_LEGACY_DIR)
  : join(ROOT, 'tests/e2e/legacy-site');
