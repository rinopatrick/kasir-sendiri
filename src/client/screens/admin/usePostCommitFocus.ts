import { useEffect, useRef } from 'react';

/**
 * Attempts to focus the element and reports whether focus actually landed.
 * Browsers silently swallow focus() on disabled controls, so callers that
 * retry across asynchronous state commits must verify the outcome instead of
 * assuming the call succeeded.
 */
export function focusElementNow(element: HTMLElement | null): boolean {
  if (element === null) return false;
  element.focus();
  return element.ownerDocument.activeElement === element;
}

/**
 * Requests focus on an element robustly across asynchronous state updates.
 * This generalizes the useAdminDetailFocus pattern to controls that are
 * disabled while busy: the browser drops focus when the control becomes
 * disabled, and a zero-timeout alone can run before React commits the render
 * that re-enables it, so the focus call no-ops and the request is lost. The
 * pending flag lets the next committed render complete the request, the zero
 * timeout still covers interactions that produce no state change, and a
 * request is only consumed when focus verifiably lands, so a still-disabled
 * target cannot silently eat it. Focus is a presentation concern only and
 * never alters data.
 */
export function usePostCommitFocus<T extends HTMLElement>(): {
  targetRef: React.RefObject<T | null>;
  focusTargetSoon: () => void;
} {
  const targetRef = useRef<T | null>(null);
  const pendingRef = useRef(false);

  useEffect(() => {
    if (!pendingRef.current) return;
    if (focusElementNow(targetRef.current)) pendingRef.current = false;
  });

  function focusTargetSoon(): void {
    pendingRef.current = true;
    window.setTimeout(() => {
      if (!pendingRef.current) return;
      if (focusElementNow(targetRef.current)) pendingRef.current = false;
    }, 0);
  }

  return { targetRef, focusTargetSoon };
}
