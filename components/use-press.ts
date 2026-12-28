"use client";

import { useRef, type MouseEvent, type PointerEvent } from "react";

/** A press this long is a hold, like a voice message. A shorter one is a tap. */
const HOLD_MS = 500;
/** People let go on their last word. The recording runs on for a moment, so an amount at the end is not cut. */
const TAIL_MS = 300;
/** A finger that travels further than this was scrolling. */
const SWIPE_PX = 30;
/** The browser reports a click right after the finger is lifted. It belongs to the same press. */
const SAME_PRESS_MS = 700;

/**
 * One button for both habits: tap to start and tap to stop, or hold while speaking.
 * `onTap` starts or stops. `stop` may be called at any time and does nothing without a recording.
 */
export function usePress({ listening, onTap, stop, cancel }: { listening: boolean; onTap: () => void; stop: () => void; cancel: () => void }) {
  const press = useRef<{ at: number; x: number; y: number } | null>(null);
  const liftedAt = useRef(-SAME_PRESS_MS);

  return {
    onPointerDown(event: PointerEvent<HTMLButtonElement>) {
      if (!event.isPrimary || event.button !== 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      // The press that stops a recording must not start the next one when it is lifted.
      press.current = listening ? null : { at: performance.now(), x: event.clientX, y: event.clientY };
      liftedAt.current = Infinity;
      onTap();
    },
    onPointerUp(event: PointerEvent<HTMLButtonElement>) {
      liftedAt.current = performance.now();
      const from = press.current;
      press.current = null;
      if (!from) return;
      if (performance.now() - from.at >= HOLD_MS) setTimeout(stop, TAIL_MS);
      else if (Math.hypot(event.clientX - from.x, event.clientY - from.y) > SWIPE_PX) cancel();
    },
    onPointerCancel() {
      liftedAt.current = performance.now();
      const from = press.current;
      press.current = null;
      // The permission question also ends the touch. What she started then goes on, as after a tap.
      if (from && performance.now() - from.at >= HOLD_MS) stop();
    },
    /** Only for a keyboard or a screen reader, which click without touching. */
    onClick() {
      if (performance.now() - liftedAt.current > SAME_PRESS_MS) onTap();
    },
    /** Holding would otherwise open the phone's menu. */
    onContextMenu: (event: MouseEvent) => event.preventDefault(),
  };
}
