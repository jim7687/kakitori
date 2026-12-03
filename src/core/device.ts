// Small facts about this device and this copy of the app that are not progress: what was dismissed, which
// version ran here last. They live under their own key, apart from the state shared with Kakitori 1.x and
// carried by backups, and losing them costs nothing but a note shown twice.

const KEY = 'kk2.ui';

type Facts = Record<string, string | number | boolean>;

function read(): Facts {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return stored && typeof stored === 'object' && !Array.isArray(stored) ? (stored as Facts) : {};
  } catch {
    return {};
  }
}

export function deviceFact(name: string): string | number | boolean | undefined {
  return read()[name];
}

export function setDeviceFact(name: string, value: string | number | boolean): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...read(), [name]: value }));
  } catch {
    // Storage is blocked or full: the fact is forgotten, which only means being asked again.
  }
}
