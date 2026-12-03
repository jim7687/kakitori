// A static file server for the end-to-end tests. It serves a folder under /kakitori/, as GitHub Pages does,
// and can change what it serves while the browser keeps the address: that is what a release looks like to an
// app that is already installed.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize, sep } from 'node:path';
import { gzipSync } from 'node:zlib';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

const BASE = '/kakitori/';

/** Text is sent compressed, as GitHub Pages sends it. Compressed once per file and kept. */
const COMPRESSED = /\.(html|js|css|json|webmanifest|svg|txt)$/;
const zipped = new Map<string, Buffer>();

function body(file: string, gzip: boolean): { data: Buffer; encoded: boolean } {
  if (!gzip || !COMPRESSED.test(file)) return { data: readFileSync(file), encoded: false };
  const key = `${file}:${statSync(file).mtimeMs}`;
  let data = zipped.get(key);
  if (!data) {
    data = gzipSync(readFileSync(file));
    zipped.set(key, data);
  }
  return { data, encoded: true };
}

export interface Site {
  /** The address of the app, ending in a slash. */
  readonly url: string;
  /** Paths asked for so far, relative to the app's address ("" is the page itself). */
  readonly requests: string[];
  /** Serves another folder from now on, at the same address. */
  serve(root: string): void;
  /** While true every connection is cut, as when the device has no network. */
  down(off: boolean): void;
  /** Requests whose path matches are answered with 503, as when a file does not arrive. null: none. */
  failing(pattern: RegExp | null): void;
  /** Answers one path from another folder: an app caught half-way through a release. */
  override(path: string, root: string | null): void;
  /** Requests whose path matches are answered only after `ms` milliseconds: a poor connection. null: none. */
  slow(pattern: RegExp | null, ms?: number): void;
  close(): Promise<void>;
}

export async function startSite(root: string): Promise<Site> {
  let current = root;
  let off = false;
  let broken: RegExp | null = null;
  let delayed: { pattern: RegExp; ms: number } | null = null;
  const overrides = new Map<string, string>();
  const requests: string[] = [];

  const server = createServer((request, response) => {
    if (off) {
      request.socket.destroy();
      return;
    }
    const { pathname } = new URL(request.url ?? '/', 'http://localhost');
    if (pathname === BASE.slice(0, -1)) {
      response.writeHead(301, { location: BASE }).end();
      return;
    }
    if (!pathname.startsWith(BASE)) {
      response.writeHead(404).end();
      return;
    }
    let path: string;
    try {
      path = decodeURIComponent(pathname.slice(BASE.length));
    } catch {
      response.writeHead(400).end();
      return;
    }
    requests.push(path);
    if (broken?.test(path)) {
      response.writeHead(503).end();
      return;
    }
    const name = path === '' || path.endsWith('/') ? `${path}index.html` : path;
    const folder = overrides.get(name) ?? current;
    const file = normalize(join(folder, name));
    if (!file.startsWith(folder + sep) || !existsSync(file) || !statSync(file).isFile()) {
      response.writeHead(404, { 'content-type': 'text/plain' }).end('Not found');
      return;
    }
    const send = (): void => {
      const { data, encoded } = body(file, /\bgzip\b/.test(String(request.headers['accept-encoding'] ?? '')));
      response.writeHead(200, {
        'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
        'content-length': data.length,
        ...(encoded ? { 'content-encoding': 'gzip' } : {}),
        // What GitHub Pages sends for every file.
        'cache-control': 'max-age=600',
      });
      response.end(data);
    };
    if (delayed?.pattern.test(path)) setTimeout(send, delayed.ms);
    else send();
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;

  return {
    url: `http://127.0.0.1:${port}${BASE}`,
    requests,
    serve: (next) => {
      current = next;
    },
    down: (value) => {
      off = value;
      // Connections kept alive from before would still answer.
      if (value) server.closeAllConnections();
    },
    failing: (pattern) => {
      broken = pattern;
    },
    override: (path, folder) => {
      if (folder === null) overrides.delete(path);
      else overrides.set(path, folder);
    },
    slow: (pattern, ms = 0) => {
      delayed = pattern ? { pattern, ms } : null;
    },
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
