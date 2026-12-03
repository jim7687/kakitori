// Who has said that they support the project. Nothing can check it (Ko-fi tells a server about a donation,
// and this app has none), so it is the user's word: a button on the note itself, a switch in Settings, or the
// link the Ko-fi thank-you message can carry (#/thanks). All it changes is how often the note comes.
import { S, save } from '../core/store';
import { supportGap } from '../domain/session';

export const KOFI = 'https://ko-fi.com/jim7687';

export const isSupporter = (): boolean => S.cfg.supporter === true;

export function setSupporter(on: boolean): void {
  if (isSupporter() === on) return;
  S.cfg.supporter = on;
  // Count afresh at the new pace; someone who was never asked is not asked "for the first time" now.
  S.sup = { n: 0, t: supportGap(on, Math.random) };
  save();
}
