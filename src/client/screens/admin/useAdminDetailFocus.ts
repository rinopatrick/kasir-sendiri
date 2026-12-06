import { useEffect, useRef } from 'react';

/**
 * Requests detail-heading focus robustly across asynchronous save/create
 * updates. A zero-timeout alone can run before React commits the newly
 * selected detail; the pending flag lets the next committed render complete
 * the request, while the timeout still covers interactions that produce no
 * state change. Focus is a presentation concern only and never alters data.
 */
export function useAdminDetailFocus(): {
  detailHeadingRef: React.RefObject<HTMLHeadingElement | null>;
  focusDetailSoon: () => void;
} {
  const detailHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const pendingRef = useRef(false);

  useEffect(() => {
    if (!pendingRef.current) return;
    if (detailHeadingRef.current !== null) {
      detailHeadingRef.current.focus();
      pendingRef.current = false;
    }
  });

  function focusDetailSoon(): void {
    pendingRef.current = true;
    window.setTimeout(() => {
      if (!pendingRef.current) return;
      if (detailHeadingRef.current !== null) {
        detailHeadingRef.current.focus();
        pendingRef.current = false;
      }
    }, 0);
  }

  return { detailHeadingRef, focusDetailSoon };
}
