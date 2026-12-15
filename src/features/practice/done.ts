// The summary after a session: the seal, the numbers, what was hardest, and where to go next.
import { beginKanaMix, beginReview, beginSession, dueCount, sessionHome, setPath, summary } from '../../app/actions';
import { backTo } from '../../app/router';
import type { ScreenResult } from '../../app/screen';
import { supportNote } from '../../app/shell';
import { isSupporter, KOFI, setSupporter } from '../../app/support';
import { toast } from '../../app/toast';
import { h, ja, plural } from '../../core/dom';
import { formatDuration } from '../../core/time';
import type { StudySet } from '../../core/types';
import { findSet, itemLabel, KANA_MIX_ID, LOOKUP_ID, nextGroup, nextLabel, REVIEW_ID } from '../../data/sets';
import { REVIEW_SIZE } from '../../domain/srs';
import { button, note, seal, section, stat, storageWarning, tile } from '../../ui/kit';
import { openSheet } from '../../ui/sheet';

/** The occasional note that the app lives on support. It opens by itself, so it has no history entry. */
export function supportSheet(): void {
  const thanks = isSupporter();
  const sheet = openSheet({
    title: thanks ? 'Thank you for supporting Kakitori' : 'Enjoying Kakitori?',
    history: false,
    content: [
      h('p', {}, 'Kakitori is completely free and ad-free.'),
      h(
        'p',
        {},
        thanks
          ? 'Support like yours is what keeps it that way and lets it keep growing. If you would like to help again, the door is always open.'
          : 'If you’ve been enjoying your experience, consider supporting the project! Your support helps keep Kakitori free and allows it to continue growing.',
      ),
      thanks ? null : h('p', {}, 'Thank you for being part of Kakitori!'),
      h(
        'div',
        { class: 'btns btns-stack' },
        h(
          'a',
          {
            class: 'btn btn-primary btn-big btn-block',
            href: KOFI,
            target: '_blank',
            rel: 'noopener',
            onclick: () => sheet.close(),
          },
          thanks ? 'Support again' : 'Support Kakitori',
        ),
        button('Maybe later', { block: true, onclick: () => sheet.close() }),
        thanks
          ? null
          : button('I already support Kakitori', {
              variant: 'ghost',
              block: true,
              onclick: () => {
                setSupporter(true);
                sheet.close();
                toast('Thank you! This note will come by much less often.');
              },
            }),
      ),
    ],
  });
}

export function doneScreen(): ScreenResult {
  const result = summary();
  if (!result) return { redirect: '/' };
  const set = findSet(result.setId);
  const next = nextGroup(set);
  const quiz = result.kind === 'quiz';
  const mix = result.setId === KANA_MIX_ID;
  // A real set: the user's own, a JLPT group or a kana group (not Review, a lookup or a kana mix).
  const study = !!set && !quiz && (!set.ro || !!set.jlpt || !!set.kana);
  const fromMemory = study && result.mode === 'trace';
  const quizNext = study && result.mode === 'recall';
  const home = sessionHome({ id: result.setId, kind: result.kind, queue: set?.kanji ?? [] });
  let timer = 0;

  const again = (target: StudySet) => (): void => {
    beginSession(target, result.kind, true);
  };

  let backLabel = 'Back to set';
  let leave = (): void => {
    // Any tab of the set will do: the one it was opened on is the one behind us.
    const base = set ? setPath(set) : home;
    backTo(home, (p) => p === base || p.startsWith(`${base}/`));
  };
  if (result.setId === REVIEW_ID) {
    backLabel = 'Back to Home';
    leave = () => backTo('/');
  } else if (result.setId === LOOKUP_ID) {
    backLabel = (set?.kanji.length ?? 0) > 1 ? 'Back to the kanji' : `Back to ${set?.kanji[0] ?? 'the kanji'}`;
    leave = () => backTo(home);
  } else if (set?.jlpt) {
    const level = set.jlpt;
    backLabel = `Back to ${level}`;
    leave = () => backTo(`/kanji/level/${level}`);
  } else if (set?.kana) backLabel = 'Back to group';
  else if (mix) {
    backLabel = 'Back to Kana';
    leave = () => backTo(home);
  }

  const el = h(
    'div',
    { class: 'done' },
    storageWarning() ?? '',
    h(
      'header',
      { class: 'done-head' },
      seal(),
      h(
        'div',
        {},
        h('p', { class: 'done-title' }, set ? (set.jlpt ? `JLPT ${set.name}` : set.name) : 'Well done'),
        h(
          'p',
          { class: 'note' },
          quiz ? 'Quiz finished' : `Writing finished · ${result.mode === 'recall' ? 'recall' : 'trace'}`,
        ),
      ),
    ),
    h(
      'div',
      { class: 'stats stats-5' },
      stat(result.items, set?.kana ? 'items completed' : 'kanji completed'),
      stat(result.attempts, quiz ? 'answers' : 'writing attempts'),
      stat(result.fails, 'mistakes'),
      stat(result.rounds, 'additional rounds'),
      stat(formatDuration(result.time), 'active time'),
    ),
    section(
      'Most retries',
      result.worst.length
        ? h(
            'ul',
            { class: 'worst' },
            result.worst.map(([item, fails]) =>
              h(
                'li',
                {},
                [...item].length === 1 ? tile(item) : ja(item, 'span', { class: 'worst-item' }),
                h(
                  'span',
                  { class: 'row-main' },
                  h('b', {}, itemLabel(item)),
                  h('small', {}, plural(fails, 'failed attempt')),
                ),
              ),
            ),
          )
        : note('Everything was correct on the first attempt.'),
    ),
    h(
      'div',
      { class: 'btns btns-stack' },
      // The way through a set: trace it, then write it from memory, then the quiz, then the next group.
      fromMemory
        ? button('Now write them from memory', {
            variant: 'primary',
            big: true,
            block: true,
            iconEnd: 'right',
            onclick: () => beginSession(set!, 'study', true, 'recall'),
          })
        : null,
      quizNext
        ? button('Take the quiz', {
            variant: next ? 'default' : 'primary',
            big: !next,
            block: true,
            onclick: () => beginSession(set!, 'quiz', true),
          })
        : null,
      next
        ? button(nextLabel(set as StudySet, next), {
            variant: fromMemory ? 'default' : 'primary',
            big: !fromMemory,
            block: true,
            iconEnd: 'right',
            onclick: again(next),
          })
        : null,
      // After a review, the next kanji that are due, not the same ones again.
      mix
        ? button('Mix again', {
            variant: 'primary',
            big: true,
            block: true,
            onclick: () => beginKanaMix(/[ァ-ヺ]/.test(set?.kanji[0] ?? '') ? 'k' : 'h', true),
          })
        : result.setId === REVIEW_ID
          ? dueCount()
            ? button(`Review ${Math.min(dueCount(), REVIEW_SIZE)} more`, {
                variant: 'primary',
                big: true,
                block: true,
                onclick: () => beginReview(true),
              })
            : note('All caught up: nothing else is due today.')
          : set
            ? button(next ? 'Repeat group' : 'Study again', {
                variant: next || fromMemory || quizNext ? 'default' : 'primary',
                big: !next && !fromMemory && !quizNext,
                block: true,
                onclick: again(set),
              })
            : null,
      button(backLabel, { block: true, onclick: leave }),
    ),
    result.support ? h('footer', { class: 'foot' }, supportNote()) : null,
  );

  return {
    el,
    title: 'Session complete',
    jp: 'お疲れさま',
    tab:
      result.setId === REVIEW_ID ? 'home' : result.setId === LOOKUP_ID ? 'dict' : set?.kana || mix ? 'kana' : 'kanji',
    up: home,
    shown() {
      if (!result.support) return;
      // Asked for once per summary, not again when the screen is revisited.
      result.support = false;
      timer = window.setTimeout(supportSheet, 400);
    },
    dispose: () => clearTimeout(timer),
  };
}
