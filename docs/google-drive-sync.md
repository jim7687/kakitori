# Google Drive sync

Optional. Without signing in, Kakitori works as it always has: everything stays in the browser and nothing is
requested from a third party. A learner who signs in with Google gets their sets and progress kept the same on
all their devices.

## How it works

- **Where the data goes.** One file, `kakitori-sync.json`, in the *app data folder* of the learner's own Google
  Drive: a hidden folder that only Kakitori can open and that does not show in their Drive. Kakitori asks for
  that folder only (`drive.appdata`), not for the rest of Drive. There is no server; the browser talks to
  Google directly, and the maintainer never sees anything.
- **When Google is contacted.** Google's sign-in script (`accounts.google.com/gsi/client`) is loaded only when
  the learner presses *Sign in with Google* or *Reconnect*, or at start-up on a device that is already signed
  in. Someone who never signs in never contacts Google.
- **When it syncs.** At start-up, 15 seconds after something was saved, when the connection comes back, and
  when the app goes to the background. It waits while a writing session is on screen.
- **Merging.** `src/domain/sync.ts`, tested in `tests/unit/sync.test.ts`. Each device keeps the synced data as
  it was after its last sync (the base) and merges three-way: what only one side changed is taken from it;
  counters (sessions, attempts, time, today's items) add up what each device did since the base; a review
  schedule both changed keeps the one with more lapses, then the later one; a set deleted on one device stays
  deleted unless the other edited it; a setting both changed keeps this device's. The first sync of a device has
  no base, so nothing is deleted, counters take the larger value instead of the sum, and settings that differ
  are taken from Drive.
- **What is not synced.** A session or sentence test in progress, the support-note counter, the last set
  opened, and settings that belong to the device: text size, vibration, and the last tab of a screen.
- **The hour limit.** A browser app gets an access token that lasts an hour and cannot renew it without a
  server. Within the hour, reopening the app syncs by itself. After it, sync pauses and Settings
  shows a *Reconnect* button: one tap, usually with no account chooser. Home offers the same tap (*Sync now*) once
  12 hours have passed without a sync. Nothing done in the meantime is lost.
- **Local state.** `kk2.sync` (account, file id, base, last sync) and `kk2.gtoken` (the token and its expiry),
  both in `localStorage`, outside the `kakitori` key, so the stored schema is unchanged. *Reset progress*
  clears both, so a reset on one device switches sync off there instead of wiping the copy in Drive.
- **Signing out** forgets the token and the sync state on this device. Progress here and the file in Drive
  both stay. The learner deletes the Drive copy from Google Drive → Settings → Manage apps → Kakitori →
  Delete hidden app data.

## Setting it up (once, by the maintainer)

Sign-in appears in the app only when `VITE_GOOGLE_CLIENT_ID` in `.env` has a value. To get one:

1. Open https://console.cloud.google.com/ and create a project, for example "Kakitori".
2. **APIs & Services → Library**: find **Google Drive API** and enable it.
3. **Google Auth Platform** (OAuth consent screen): set it up as **External**, with the app name Kakitori,
   a support email, and the home page `https://jim7687.github.io/kakitori/`.
4. **Data access → Add or remove scopes**: add `https://www.googleapis.com/auth/drive.appdata`. The console
   says there whether Google treats the scope as sensitive, which decides whether it asks for verification.
5. **Clients → Create client → Web application.** Under **Authorized JavaScript origins** add:
   - `https://jim7687.github.io`
   - `http://localhost:5173` (`npm run dev`)
   - `http://localhost:4173` (`npm run preview`)

   No redirect URI is needed.
6. Copy the **Client ID** (`….apps.googleusercontent.com`) into `.env`:
   `VITE_GOOGLE_CLIENT_ID=….apps.googleusercontent.com`. It is not a secret: it is in the built app for anyone
   to read. To try it locally without committing it, put it in `.env.local` instead (ignored by git).
7. While the app is in **Testing** in **Audience**, only the Google accounts listed there as test users can
   sign in. To let everyone sign in, **Publish app**. Google asks for a privacy policy link for a published
   app; Kakitori's would say that it keeps the learner's data in their own Google Drive and nowhere else.

## What only a real device can confirm

Sign-in opens Google's window as a pop-up. Desktop browsers and Android allow it after a tap. On an iPhone,
an app added to the Home Screen opens pop-ups in an in-app browser sheet; whether the sign-in finishes and
returns to the app there has to be checked on a real iPhone before release.
