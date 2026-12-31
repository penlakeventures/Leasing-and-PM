"use client";

import { useRef } from "react";

// Shared fix for a classic hover-dropdown bug: the trigger (<summary>) and
// the dropdown panel below it are two separate rendered boxes with a
// small gap between them (the panel is absolutely positioned, so it
// never stretches the parent <details> to meet it) — moving the mouse in
// a straight line from one to the other briefly leaves the element
// entirely while crossing that gap, firing onMouseLeave and closing the
// menu before the cursor ever reaches it. A short, cancelable delay
// before actually closing tolerates that crossing (and any other brief,
// non-deliberate exit) without needing pixel-perfect gap-free
// positioning.
const CLOSE_DELAY_MS = 200;

export function useHoverClose(ref: React.RefObject<HTMLDetailsElement | null>) {
  const timeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelClose = () => {
    if (timeout.current) {
      clearTimeout(timeout.current);
      timeout.current = null;
    }
  };

  const scheduleClose = () => {
    cancelClose();
    timeout.current = setTimeout(() => {
      if (ref.current) ref.current.open = false;
    }, CLOSE_DELAY_MS);
  };

  return { onMouseEnter: cancelClose, onMouseLeave: scheduleClose };
}
