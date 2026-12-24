/// <reference types="vitest/config" />
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

function buildId(): string {
  // Tests that need two different builds of the same commit set this.
  if (process.env.KK_BUILD) return process.env.KK_BUILD;
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
  } catch {
    return 'dev';
  }
}

/** Names one build. The page carries it and so does the service worker, which is how each knows the other. */
const BUILD = `${pkg.version}+${buildId()}`;

const targets = ['chrome111', 'edge111', 'firefox115', 'safari16.4'];

export default defineConfig({
  // Relative, so the same build works at /kakitori/ on GitHub Pages and at any other path (a fork, a preview).
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_ID__: JSON.stringify(BUILD),
  },
  build: {
    target: targets,
    // The stroke blocks and the dictionary are fetched on demand, never inlined.
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 700,
  },
  worker: { format: 'es' },
  server: { open: false },
  preview: { open: false },
  plugins: [
    {
      name: 'kakitori-build-id',
      // <html data-build>: the worker stores a page only if it names the worker's own build (src/sw.ts).
      transformIndexHtml: (html) => html.replace('%KK_BUILD%', BUILD),
    },
    {
      name: 'kakitori-preload-kanji',
      // The app waits for kanji.json before its first screen. Fetched by the bundle, it would only start once the
      // bundle has run; named here, the browser fetches it alongside the bundle.
      transformIndexHtml: {
        order: 'post',
        handler(_html, ctx) {
          const file = Object.keys(ctx.bundle ?? {}).find((name) => /(^|\/)kanji-[^/]*\.json$/.test(name));
          if (!file) return [];
          return [
            {
              tag: 'link',
              attrs: { rel: 'preload', as: 'fetch', href: `./${file}`, crossorigin: 'anonymous' },
              injectTo: 'head',
            },
          ];
        },
      },
    },
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      // index.html registers the worker itself, inline, so that it still happens when the bundle fails to load.
      injectRegister: false,
      // public/manifest.webmanifest is hand-written: its `id` must stay exactly "./" for installed apps.
      manifest: false,
      injectManifest: {
        globPatterns: ['**/*.{html,js,css,json,woff2,png,svg,webmanifest,txt,bin}'],
        // Glyphs for kanji outside the JLPT lists are fetched when first shown; iOS reads its launch images
        // once, when the app is added to the Home Screen.
        globIgnores: ['**/sm-x-*.woff2', 'splash/**'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        // One classic script: module service workers are not supported everywhere yet.
        rollupFormat: 'iife',
        target: targets,
      },
      devOptions: { enabled: false },
    }),
  ],
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
    // The fixtures were recorded in UTC; day numbers and date keys depend on the time zone.
    env: { TZ: 'UTC' },
  },
});
