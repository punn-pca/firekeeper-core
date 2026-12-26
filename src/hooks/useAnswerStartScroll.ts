import { useLayoutEffect, type RefObject } from 'react';

/** Position the start of a new assistant response, never the tail of its tokens. */
export function answerStartScrollTop(scrollTop: number, answerTop: number, viewportTop: number): number {
  return Math.max(0, scrollTop + answerTop - viewportTop - 8);
}

export function useAnswerStartScroll(
  answerId: string | null,
  answerRef: RefObject<HTMLDivElement | null>,
  handledAnswerRef: RefObject<string | null>,
  scrollContainerRef?: RefObject<HTMLDivElement | null>,
): void {
  useLayoutEffect(() => {
    if (!answerId || handledAnswerRef.current === answerId) return;
    const answer = answerRef.current;
    const container = scrollContainerRef?.current;
    if (!answer || (scrollContainerRef && !container)) return;

    // Both layouts share the same handled id, so switching width/history while
    // streaming cannot take control of the reader again.
    handledAnswerRef.current = answerId;
    if (container) {
      // Only enough transient space to anchor the first line in this pane.
      answer.style.setProperty('--fk-stream-min-height', `${Math.max(0, container.clientHeight - 16)}px`);
      container.scrollTo({
        top: answerStartScrollTop(container.scrollTop, answer.getBoundingClientRect().top, container.getBoundingClientRect().top),
        behavior: 'instant',
      });
    } else {
      const headerBottom = document.querySelector('[data-chat-page-header]')?.getBoundingClientRect().height ?? 0;
      answer.style.setProperty('--fk-stream-min-height', `${Math.max(0, window.innerHeight - headerBottom - 16)}px`);
      window.scrollTo({
        top: answerStartScrollTop(window.scrollY, answer.getBoundingClientRect().top, headerBottom),
        behavior: 'instant',
      });
    }
  }, [answerId, answerRef, handledAnswerRef, scrollContainerRef]);
}
