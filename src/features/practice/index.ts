// A study session, full screen: one bar on top, then the writing board or the quiz.
import { env, sessionHome, setSummary } from '../../app/actions';
import { back, go } from '../../app/router';
import type { ScreenResult } from '../../app/screen';
import { h, mixed, on } from '../../core/dom';
import { reducedMotion } from '../../core/platform';
import { S, save } from '../../core/store';
import { findSet } from '../../data/sets';
import { loadStrokes, strokesReady } from '../../data/strokes';
import { commitItem, finishSession, onVisibility, persist, startSession } from '../../domain/session';
import { button, iconButton, note, skeleton } from '../../ui/kit';
import { quizView } from './quiz';
import type { PracticeHost, PracticeView } from './types';
import { writingView } from './write';

export function practiceScreen(): ScreenResult {
  const saved = S.session;
  if (!saved) return { redirect: '/' };
  const set = findSet(saved.id);
  if (!set) {
    S.session = null;
    save();
    return { redirect: '/' };
  }
  const home = sessionHome(saved);
  const started = startSession(S, set, saved.kind, true, env());
  if (!started.ok) return { redirect: home };

  const rt = started.rt;
  const quiz = rt.kind === 'quiz';
  let view: PracticeView | null = null;
  let finished = false;
  let disposed = false;

  const label = h('p', { class: 'p-label' });
  const count = h('p', { class: 'p-count' });
  const fill = h('i', {});
  const meter = h(
    'div',
    { class: 'p-meter', role: 'progressbar', 'aria-label': 'Session progress', 'aria-valuemin': 0 },
    fill,
  );
  const body = h('div', { class: 'p-body' });

  const paintBar = (): void => {
    const mode = quiz ? 'Quiz' : rt.mode === 'recall' ? 'Recall' : 'Trace';
    label.replaceChildren(h('span', {}, mixed(`${set.name} · ${mode}`)));
    count.textContent = `${rt.i + 1} of ${rt.queue.length}`;
    count.setAttribute('aria-label', `${quiz ? 'Question' : 'Attempt'} ${rt.i + 1} of ${rt.queue.length}`);
    meter.setAttribute('aria-valuemax', String(rt.queue.length));
    meter.setAttribute('aria-valuenow', String(rt.i));
    fill.style.transform = `scaleX(${rt.i / rt.queue.length})`;
  };

  const show = (next: PracticeView, animate: boolean): void => {
    view?.dispose?.();
    view = next;
    body.replaceChildren(next.el);
    if (animate && !reducedMotion()) {
      next.el.animate(
        [
          { opacity: 0, transform: 'translate3d(14px, 0, 0)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 220, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
      );
    }
  };

  const host: PracticeHost = {
    rt,
    set,
    commit(item, bad) {
      if (finished || disposed) return;
      if (commitItem(S, rt, item, bad, env())) {
        finished = true;
        setSummary(finishSession(S, rt, set, env()));
        go('/done', { replace: true });
        return;
      }
      showItem(true);
    },
    show: (next) => show(next, true),
  };

  function showItem(animate: boolean): void {
    paintBar();
    const item = rt.queue[rt.i]!;
    show(quiz ? quizView(host, item) : writingView(host, item), animate);
  }

  function start(): void {
    paintBar();
    if (quiz || strokesReady(rt.queue)) {
      showItem(false);
      return;
    }
    body.replaceChildren(skeleton(4));
    loadStrokes(rt.queue).then(
      () => {
        if (!disposed) showItem(false);
      },
      () => {
        if (disposed) return;
        body.replaceChildren(
          h(
            'div',
            { class: 'p-error' },
            note('The stroke data could not be loaded. Check your connection and try again.'),
            button('Try again', { variant: 'primary', icon: 'refresh', onclick: start }),
          ),
        );
      },
    );
  }

  const offVisibility = on(document, 'visibilitychange', () => {
    if (finished) return;
    // Time away is not study time; and the session is safe if the system closes the app while it is hidden.
    onVisibility(rt, document.hidden, Date.now());
    if (document.hidden) persist(S, rt, save);
  });

  const el = h(
    'div',
    { class: `practice ${quiz ? 'practice-quiz' : 'practice-write'}` },
    h(
      'header',
      { class: 'p-bar' },
      iconButton('x', 'Close. The session is saved.', () => back(home)),
      h('div', { class: 'p-where' }, label, count),
      quiz ? null : iconButton('sliders', 'Writing settings', () => view?.settings?.()),
    ),
    meter,
    body,
  );
  start();

  return {
    el,
    title: quiz ? 'Quiz' : 'Writing practice',
    tab: set.kana ? 'kana' : 'kanji',
    up: home,
    mode: 'focus',
    onKey: (event) => view?.onKey?.(event),
    dispose() {
      disposed = true;
      offVisibility();
      view?.dispose?.();
      // Leaving in the middle keeps the session, with the time spent on the open item.
      if (!finished && S.session?.id === rt.id && S.session.kind === rt.kind) {
        onVisibility(rt, true, Date.now());
        persist(S, rt, save);
      }
    },
  };
}
