/** Version from package.json, shown in Settings. */
declare const __APP_VERSION__: string;
/** Identifies one build; the service worker reports it when it takes over. */
declare const __BUILD_ID__: string;

interface ImportMetaEnv {
  /** OAuth client id for Google Drive sync (.env). Empty: the app has no sign-in. */
  readonly VITE_GOOGLE_CLIENT_ID?: string;
}
