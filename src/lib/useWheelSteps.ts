import { type RefObject, useEffect, useRef } from "react";

/** Wheel ticks closer than this belong to one gesture (a scroll goes on, a turn goes on). */
export const WHEEL_GESTURE_MS = 400;

/** The wheel tick being handled: when it came, whether a control took it, whether it scrolls. */
interface Tick {
  at: number;
  stepped: boolean;
  scrolling: boolean;
}

/**
 * Whether a wheel tick at `now` goes on scrolling: the tick before it came within one gesture
 * and no control took it. So scrolling a list keeps scrolling when a value field slides under
 * the pointer; a control turns only with a wheel started over it.
 */
export const goesOnScrolling = (previous: Tick, now: number) =>
  now - previous.at < WHEEL_GESTURE_MS && (previous.scrolling || !previous.stepped);

let tick: Tick = { at: Number.NEGATIVE_INFINITY, stepped: false, scrolling: false };
let watching = false;

/** Notes every wheel tick before any control sees it (capture phase, never stops it). */
function watchWheel() {
  if (watching) return;
  watching = true;
  window.addEventListener(
    "wheel",
    () => {
      const now = performance.now();
      tick = { at: now, stepped: false, scrolling: goesOnScrolling(tick, now) };
    },
    { capture: true, passive: true },
  );
}

/**
 * Calls `onStep(+1)` when the wheel turns up over `ref`'s element and `onStep(-1)` when it
 * turns down, like the value fields of DAWs. The page itself must not scroll, which needs a
 * non-passive listener (React's `onWheel` cannot prevent the default). A wheel that is
 * scrolling the page when the element arrives under the pointer keeps scrolling it: values
 * never change by themselves while a long list goes by.
 */
export function useWheelSteps(ref: RefObject<HTMLElement | null>, onStep: (step: 1 | -1) => void) {
  const callback = useRef(onStep);
  callback.current = onStep;

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    watchWheel();
    const onWheel = (event: WheelEvent) => {
      if (event.deltaY === 0 || tick.scrolling) return;
      event.preventDefault();
      tick.stepped = true;
      callback.current(event.deltaY < 0 ? 1 : -1);
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [ref]);
}
