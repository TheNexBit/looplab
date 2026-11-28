import { type RefObject, useEffect, useMemo, useRef } from "react";
import { usePlayerStore } from "@/stores/player";
import { type ScoreScroll, setScrollReader, useScoreStore } from "@/stores/score";

/**
 * After the view is put back where it was left, its own jumps to the cursor wait this long:
 * a score drawn in steps asks for several in its first moments.
 */
const HOLD_MS = 2_000;
/** A view left still this long after a scroll by hand has its place saved with the song. */
const SETTLE_MS = 800;
/** Scrolling this long after a wheel turn, a key or a touch is the user's (smooth scrolling). */
const HAND_MS = 600;
/** A page laid out again counts as settled after this long without another size change. */
const RELAYOUT_MS = 200;
/** After a new layout, the view's own jumps (back to the cursor) are undone this long. */
const GUARD_MS = 1_500;

const share = (part: number, whole: number) =>
  whole > 0 ? Math.min(1, Math.max(0, part / whole)) : 0;

/**
 * Remembers where a score view (tab or PDF) is scrolled, and brings it back when the song is
 * opened again. The view calls `hold()` where it would jump to the cursor by itself: while it
 * answers true the saved place wins (it is applied, or the drawing is not laid out yet).
 * Playback starting lets following take over.
 */
export function useKeptScroll(
  scrollRef: RefObject<HTMLElement | null>,
  file: string,
  saved: ScoreScroll | null,
) {
  const state = useRef({ saved, applied: false, until: 0 });
  /**
   * The place kept: `last` where the user (or playback) took the view, `start` the saved place
   * the view opened at, which stays the answer until the view is moved
   */
  const place = useRef<{ last: ScoreScroll | null; start: ScoreScroll | null }>({
    last: null,
    start: saved,
  });

  // Another file or another saved place (a song opened again): restored afresh
  useEffect(() => {
    state.current = { saved, applied: false, until: 0 };
    place.current = { last: null, start: saved };
  }, [saved]);

  // Followed as it scrolls (a few numbers): still known once the view is gone from the page
  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    let settle: ReturnType<typeof setTimeout> | undefined;
    // Only the user's own scrolling (wheel, scroll bar, keys, a drag) and the view following
    // playback move the place kept. A page laid out again (the panel resized, the Home
    // opening) or the view jumping back to the cursor while stopped leaves it as it was
    let handUntil = 0;
    let handHeld = false;
    const byHand = () => {
      handUntil = performance.now() + HAND_MS;
    };
    const press = () => {
      handHeld = true;
      byHand();
    };
    const lift = () => {
      handHeld = false;
      byHand();
    };
    /** Until when a page laid out again (resize, zoom) may still make the view jump by itself */
    let guardUntil = 0;
    const putBack = () => {
      const kept = place.current.last ?? place.current.start;
      if (!kept || scroller.scrollHeight <= scroller.clientHeight) return;
      scroller.scrollTop = kept.top * scroller.scrollHeight;
      scroller.scrollLeft = kept.left * scroller.scrollWidth;
    };
    const onScroll = () => {
      const playing = usePlayerStore.getState().playing;
      if (!playing && !handHeld && performance.now() > handUntil) {
        // A jump of the view by itself just after a new layout (alphaTab back to the cursor
        // after a zoom): undone, the user stays where they were reading
        if (performance.now() < guardUntil) putBack();
        return;
      }
      place.current.last = {
        top: share(scroller.scrollTop, scroller.scrollHeight),
        left: share(scroller.scrollLeft, scroller.scrollWidth),
      };
      // Scrolled by hand and left still: saved with the song (the view following the playhead
      // is not: where playback stops is saved anyway)
      clearTimeout(settle);
      if (!playing) {
        settle = setTimeout(() => useScoreStore.getState().noteScrolled(), SETTLE_MS);
      }
    };
    // Ctrl + wheel zooms (useWheelZoom): no scroll by hand, the page is only drawn again
    const onWheel = (event: Event) => {
      if (!(event as WheelEvent).ctrlKey) byHand();
    };
    const inputs: [string, (event: Event) => void][] = [
      ["wheel", onWheel],
      ["keydown", byHand],
      ["touchmove", byHand],
      ["pointerdown", press],
      ["pointerup", lift],
      ["pointercancel", lift],
    ];
    for (const [name, handler] of inputs) {
      scroller.addEventListener(name, handler, { passive: true });
    }
    scroller.addEventListener("scroll", onScroll, { passive: true });
    // A jump of the playhead while stopped (Home, a click on the waveform or a bar) is the
    // user's too: the view following it to the cursor becomes the place kept. Not while the
    // saved place is still being put back (the song opening seeks to where it was left)
    const stopSeeks = usePlayerStore.subscribe((now, before) => {
      if (now.playing || now.anchorPosition === before.anchorPosition) return;
      const kept = state.current;
      const restoring = kept.saved !== null && (!kept.applied || performance.now() < kept.until);
      if (!restoring) byHand();
    });
    // The page laid out again (a wider or narrower panel, the Home opening over it): once it
    // has settled, the view goes back to the place kept, not to the same pixels of a page
    // grown or shrunk, nor where the view jumped by itself meanwhile
    let relayout: ReturnType<typeof setTimeout> | undefined;
    const sizes = new ResizeObserver(() => {
      guardUntil = performance.now() + GUARD_MS;
      clearTimeout(relayout);
      relayout = setTimeout(() => {
        const busy = usePlayerStore.getState().playing || handHeld || performance.now() < handUntil;
        if (!busy) putBack();
      }, RELAYOUT_MS);
    });
    sizes.observe(scroller);
    if (scroller.firstElementChild) sizes.observe(scroller.firstElementChild);
    const release = setScrollReader(
      file,
      () => place.current.last ?? place.current.start ?? { top: 0, left: 0 },
    );
    return () => {
      stopSeeks();
      sizes.disconnect();
      clearTimeout(relayout);
      clearTimeout(settle);
      for (const [name, handler] of inputs) scroller.removeEventListener(name, handler);
      scroller.removeEventListener("scroll", onScroll);
      release();
    };
  }, [scrollRef, file]);

  return useMemo(
    () => ({
      hold(): boolean {
        const kept = state.current;
        const scroller = scrollRef.current;
        if (!kept.saved || !scroller) return false;
        if (usePlayerStore.getState().playing || (kept.applied && performance.now() > kept.until)) {
          kept.saved = null;
          return false;
        }
        // Not laid out yet: the place is applied once there is something to scroll
        const empty = scroller.scrollHeight <= scroller.clientHeight;
        if (empty && kept.saved.top > 0) return true;
        scroller.scrollTop = kept.saved.top * scroller.scrollHeight;
        scroller.scrollLeft = kept.saved.left * scroller.scrollWidth;
        if (!kept.applied) {
          kept.applied = true;
          kept.until = performance.now() + HOLD_MS;
        }
        return true;
      },
    }),
    [scrollRef],
  );
}
