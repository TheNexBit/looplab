import { create } from "zustand";
import { clamp } from "@/lib/time";

/**
 * A change of sound along the open song: at `time` the destination gets one of its sounds.
 * Both are ids of the MIDI preferences (`stores/midiOut.ts`).
 */
export interface SoundChangeData {
  id: string;
  /** Seconds */
  time: number;
  destination: string;
  sound: string;
}

/**
 * Two changes of a destination closer than this are the same place: the new one replaces the
 * old.
 */
const SAME_PLACE = 0.02;

const sorted = (changes: SoundChangeData[]) => [...changes].sort((a, b) => a.time - b.time);

/** `changes` without the ones of `destination` sitting at `time` (but `keep`). */
const clearPlace = (changes: SoundChangeData[], destination: string, time: number, keep?: string) =>
  changes.filter(
    (c) => c.id === keep || c.destination !== destination || Math.abs(c.time - time) >= SAME_PLACE,
  );

/** `time` kept inside a song `duration` seconds long. */
const inSong = (time: number, duration: number) => clamp(time, 0, duration);

interface SoundChangesState {
  /** Sorted by time */
  changes: SoundChangeData[];
  /** A song's changes, as its project has them */
  replace: (changes: SoundChangeData[]) => void;
  add: (time: number, destination: string, sound: string, duration: number) => void;
  move: (id: string, time: number, duration: number) => void;
  setSound: (id: string, sound: string) => void;
  remove: (id: string) => void;
  /** Every change of the song */
  clear: () => void;
}

/** Sound changes of the open song (saved in its project, undone with Ctrl+Z). */
export const useSoundChangesStore = create<SoundChangesState>((set, get) => ({
  changes: [],
  replace: (changes) => set({ changes: sorted(changes) }),
  add: (time, destination, sound, duration) => {
    const at = inSong(time, duration);
    set({
      changes: sorted([
        ...clearPlace(get().changes, destination, at),
        { id: crypto.randomUUID(), time: at, destination, sound },
      ]),
    });
  },
  move: (id, time, duration) => {
    const moved = get().changes.find((c) => c.id === id);
    if (!moved) return;
    const at = inSong(time, duration);
    if (at === moved.time) return;
    set({
      changes: sorted(
        clearPlace(get().changes, moved.destination, at, id).map((c) =>
          c.id === id ? { ...c, time: at } : c,
        ),
      ),
    });
  },
  setSound: (id, sound) =>
    set({ changes: get().changes.map((c) => (c.id === id ? { ...c, sound } : c)) }),
  remove: (id) => set({ changes: get().changes.filter((c) => c.id !== id) }),
  clear: () => {
    if (get().changes.length > 0) set({ changes: [] });
  },
}));
