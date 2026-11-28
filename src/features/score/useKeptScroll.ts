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

  // Another file or another saved place (a song opened again): restored afresh
  useEffect(() => {
    state.current = { saved, applied: false, until: 0 };
  }, [saved]);

  // Followed as it scrolls (a few numbers): still known once the view is gone from the page
  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    let last: ScoreScroll | null = null;
    let settle: ReturnType<typeof setTimeout> | undefined;
    // The layout the last place was read in: a scroll event with the same scrollTop but a
    // page of another height is the layout changing (the panel resized), not the user
    let measured = { top: scroller.scrollTop, height: scroller.scrollHeight };
    const onScroll = () => {
      const moved = Math.abs(scroller.scrollTop - measured.top) >= 1;
      if (!moved && scroller.scrollHeight !== measured.height) return;
      measured = { top: scroller.scrollTop, height: scroller.scrollHeight };
      last = {
        top: share(scroller.scrollTop, scroller.scrollHeight),
        left: share(scroller.scrollLeft, scroller.scrollWidth),
      };
      // Scrolled by hand and left still: saved with the song (the view following the playhead
      // is not: where playback stops is saved anyway)
      clearTimeout(settle);
      if (!usePlayerStore.getState().playing) {
        settle = setTimeout(() => useScoreStore.getState().noteScrolled(), SETTLE_MS);
      }
    };
    scroller.addEventListener("scroll", onScroll, { passive: true });
    // A wider or narrower panel scales the pages: the same place is shown again (it stays the
    // place read before), instead of the same pixels of a page grown or shrunk
    let width = scroller.clientWidth;
    const resized = new ResizeObserver(() => {
      if (scroller.clientWidth === width) return;
      width = scroller.clientWidth;
      if (last && !usePlayerStore.getState().playing) {
        scroller.scrollTop = last.top * scroller.scrollHeight;
        scroller.scrollLeft = last.left * scroller.scrollWidth;
      }
      measured = { top: scroller.scrollTop, height: scroller.scrollHeight };
    });
    resized.observe(scroller);
    const release = setScrollReader(file, () => last ?? state.current.saved ?? { top: 0, left: 0 });
    return () => {
      resized.disconnect();
      clearTimeout(settle);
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
