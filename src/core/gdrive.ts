// Google sign-in and the one file Kakitori keeps in the user's Google Drive.
//
// The file lives in the app data folder: a hidden folder that only Kakitori can see, which the user can
// delete from Drive's settings (Manage apps). Kakitori asks for access to that folder and nothing else.
// There is no server: the browser talks to Google directly, and Google's sign-in script is loaded only
// when the user chooses to sign in.
//
// A browser app gets an access token that lasts an hour and no way to renew it silently; after that the
// user taps once to reconnect. The token is kept until it expires, so reopening the app within the hour
// needs nothing.

/** OAuth client id of the "Web application" client in Google Cloud. Not a secret. */
export const GOOGLE_CLIENT_ID: string = import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '';

const SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const GSI_SRC = 'https://accounts.google.com/gsi/client';
const FILE_NAME = 'kakitori-sync.json';
const TOKEN_KEY = 'kk2.gtoken';
const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';

export const driveAvailable = (): boolean => GOOGLE_CLIENT_ID !== '';

/** The token is missing, expired or was refused: the user has to reconnect. */
export class AuthNeeded extends Error {}
/** No connection, or Google could not be reached. */
export class Offline extends Error {}

interface Token {
  access: string;
  /** Expiry in ms. */
  exp: number;
}

interface TokenResponse {
  access_token?: string;
  expires_in?: number | string;
  /** The scopes the user let through: Google's screen lets them untick Drive and still sign in. */
  scope?: string;
  error?: string;
}

interface TokenClient {
  requestAccessToken(options?: { prompt?: string; login_hint?: string }): void;
}

interface GoogleOAuth2 {
  initTokenClient(config: {
    client_id: string;
    scope: string;
    callback: (response: TokenResponse) => void;
    error_callback?: (error: { type?: string; message?: string }) => void;
  }): TokenClient;
  revoke(token: string, done?: () => void): void;
  hasGrantedAllScopes?(response: TokenResponse, scope: string): boolean;
}

declare global {
  interface Window {
    google?: { accounts?: { oauth2?: GoogleOAuth2 } };
  }
}

// --- the token

function readToken(): Token | null {
  try {
    const raw = JSON.parse(localStorage.getItem(TOKEN_KEY) ?? 'null') as Token | null;
    if (raw && typeof raw.access === 'string' && typeof raw.exp === 'number' && raw.exp > Date.now() + 60_000) {
      return raw;
    }
  } catch {
    // Nothing usable stored.
  }
  return null;
}

function storeToken(token: Token | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, JSON.stringify(token));
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // Without storage the token lasts until the page closes.
  }
  memory = token;
}

let memory: Token | null = null;

/** A token that is still good for at least a minute, or null. Never asks the user. */
export function currentToken(): string | null {
  const token = memory && memory.exp > Date.now() + 60_000 ? memory : readToken();
  memory = token;
  return token?.access ?? null;
}

export const forgetToken = (): void => storeToken(null);

// --- Google's sign-in script, loaded on demand

let gsi: Promise<GoogleOAuth2> | null = null;

function loadGsi(): Promise<GoogleOAuth2> {
  gsi ??= new Promise<GoogleOAuth2>((resolve, reject) => {
    const ready = window.google?.accounts?.oauth2;
    if (ready) return resolve(ready);
    const script = document.createElement('script');
    script.src = GSI_SRC;
    script.async = true;
    script.onload = () => {
      const api = window.google?.accounts?.oauth2;
      if (api) resolve(api);
      else reject(new Offline('Google sign-in did not load'));
    };
    script.onerror = () => reject(new Offline('Google sign-in could not be reached'));
    document.head.append(script);
  }).catch((error: unknown) => {
    gsi = null;
    throw error;
  });
  return gsi;
}

/** Loads Google's script ahead of a tap, so the sign-in window opens within the tap (popup blockers). */
export const preloadSignIn = (): void => void loadGsi().catch(() => {});

/** True once Google's script is here, so a tap can open the sign-in window straight away. */
export const signInReady = (): boolean => Boolean(window.google?.accounts?.oauth2);

/** Loads Google's script; resolves false when it could not be reached. */
export const loadSignIn = (): Promise<boolean> =>
  loadGsi().then(
    () => true,
    () => false,
  );

/**
 * Asks Google for a token. Must be called from a tap: it opens Google's window. `hint` is the address the
 * user signed in with before, so Google can skip the account chooser.
 */
export async function signIn(hint?: string): Promise<string> {
  const api = await loadGsi();
  return new Promise<string>((resolve, reject) => {
    const client = api.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: SCOPE,
      callback: (response) => {
        if (!response.access_token) return reject(new AuthNeeded(response.error ?? 'refused'));
        // Signed in but with the Drive box unticked: every request would fail, so say so now.
        const granted = api.hasGrantedAllScopes
          ? api.hasGrantedAllScopes(response, SCOPE)
          : (response.scope ?? SCOPE).split(' ').includes(SCOPE);
        if (!granted) return reject(new AuthNeeded('scope'));
        const seconds = Number(response.expires_in) || 3600;
        storeToken({ access: response.access_token, exp: Date.now() + seconds * 1000 });
        resolve(response.access_token);
      },
      error_callback: (error) => reject(new AuthNeeded(error.type ?? error.message ?? 'closed')),
    });
    client.requestAccessToken(hint ? { prompt: '', login_hint: hint } : { prompt: '' });
  });
}

/** Withdraws Kakitori's access to the account. The file in Drive stays. */
export async function signOut(): Promise<void> {
  const token = currentToken();
  forgetToken();
  if (!token) return;
  try {
    const api = window.google?.accounts?.oauth2;
    if (api) api.revoke(token);
    else await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, { method: 'POST' });
  } catch {
    // The token runs out within the hour anyway.
  }
}

// --- Drive

async function call(url: string, init: RequestInit = {}): Promise<Response> {
  const token = currentToken();
  if (!token) throw new AuthNeeded('no token');
  let response: Response;
  try {
    // A request that hangs counts as offline, so sync never stays on "Syncing…".
    const signal = typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(20_000) : undefined;
    response = await fetch(url, { ...init, signal, headers: { ...init.headers, Authorization: `Bearer ${token}` } });
  } catch {
    throw new Offline('network');
  }
  if (response.status === 401) {
    forgetToken();
    throw new AuthNeeded('expired');
  }
  if (response.status === 403 && /scope|insufficient/i.test(await response.clone().text())) {
    forgetToken();
    throw new AuthNeeded('scope');
  }
  if (!response.ok) throw new Error(`Google Drive answered ${response.status}`);
  return response;
}

/** The signed-in account's address, to show and to skip the account chooser next time. */
export async function accountEmail(): Promise<string | null> {
  const response = await call(`${API}/about?fields=user(emailAddress)`);
  const body = (await response.json()) as { user?: { emailAddress?: string } };
  return body.user?.emailAddress ?? null;
}

/** The id of Kakitori's file in Drive, or null when there is none yet. */
export async function findFile(): Promise<string | null> {
  const q = encodeURIComponent(`name='${FILE_NAME}' and trashed=false`);
  const response = await call(`${API}/files?spaces=appDataFolder&q=${q}&fields=files(id)&orderBy=createdTime`);
  const body = (await response.json()) as { files?: { id: string }[] };
  return body.files?.[0]?.id ?? null;
}

/** The file's content, parsed; undefined when the file is gone. */
export async function readFile(id: string): Promise<unknown> {
  try {
    const response = await call(`${API}/files/${encodeURIComponent(id)}?alt=media`);
    return (await response.json()) as unknown;
  } catch (error) {
    if (error instanceof Error && /answered 404/.test(error.message)) return undefined;
    throw error;
  }
}

/** Writes the file, creating it when `id` is null. Returns its id. */
export async function writeFile(id: string | null, content: unknown): Promise<string> {
  const body = JSON.stringify(content);
  if (id) {
    await call(`${UPLOAD}/files/${encodeURIComponent(id)}?uploadType=media`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body,
    });
    return id;
  }
  const boundary = `kk${Math.random().toString(36).slice(2)}`;
  const meta = JSON.stringify({ name: FILE_NAME, parents: ['appDataFolder'], mimeType: 'application/json' });
  const multipart =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n` +
    `--${boundary}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${boundary}--`;
  const response = await call(`${UPLOAD}/files?uploadType=multipart&fields=id`, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body: multipart,
  });
  return ((await response.json()) as { id: string }).id;
}
