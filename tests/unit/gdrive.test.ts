import { afterAll, beforeEach, describe, expect, test, vi } from 'vitest';

// Google's script, as far as signing in needs it: the window answers with whatever `answer` holds.
const DRIVE = 'https://www.googleapis.com/auth/drive.appdata';
let answer: { access_token?: string; expires_in?: number; scope?: string } = {};
const stored = new Map<string, string>();

vi.stubGlobal('localStorage', {
  getItem: (key: string) => stored.get(key) ?? null,
  setItem: (key: string, value: string) => void stored.set(key, value),
  removeItem: (key: string) => void stored.delete(key),
});
vi.stubGlobal('window', {
  google: {
    accounts: {
      oauth2: {
        initTokenClient: (config: { callback: (response: typeof answer) => void }) => ({
          requestAccessToken: () => config.callback(answer),
        }),
        revoke: () => {},
        hasGrantedAllScopes: (response: typeof answer, scope: string) =>
          (response.scope ?? '').split(' ').includes(scope),
      },
    },
  },
});

const { signIn, currentToken, forgetToken } = await import('../../src/core/gdrive');

afterAll(() => vi.unstubAllGlobals());
beforeEach(() => forgetToken());

describe('signing in', () => {
  test('a token with access to the app folder is kept', async () => {
    answer = { access_token: 'yes', expires_in: 3600, scope: `email ${DRIVE}` };
    await expect(signIn()).resolves.toBe('yes');
    expect(currentToken()).toBe('yes');
  });

  test('with the Drive box unticked on Google’s screen, signing in fails and says why', async () => {
    answer = { access_token: 'no-drive', expires_in: 3600, scope: 'email profile' };
    await expect(signIn()).rejects.toThrow('scope');
    expect(currentToken()).toBeNull();
  });
});
