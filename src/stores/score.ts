import { create } from "zustand";
import type { AppError, ScoreFollow, ScoreKind, ScoreLayout, ScoreStaves } from "@/lib/bindings";
import { commands } from "@/lib/bindings";
import { readPrefs, writeStored } from "@/lib/storage";
import { clamp } from "@/lib/time";

/** Where a place of the score is heard: bar (0-based), pass through it, 0..1 in it, seconds. */
export interface SyncPoint {
  bar: number;
  occurrence: number;
  position: number;
  time: number;
}

/** The score linked to the open song, as its project keeps it (every number guaranteed). */
export interface ProjectScore {
  /** Name in the library's `spartiti` folder */
  file: string;
  /** Name of the user's original file */
  name: string;
  kind: ScoreKind;
  tracks: number[];
  staves: ScoreStaves;
  layout: ScoreLayout;
  follow: ScoreFollow;
  zoom: number;
  sync: SyncPoint[];
  /** PDF only: its bars, in reading order (found once, then as the user fixed them) */
  pdfBars: PdfBar[];
  /** Where the view was scrolled when last shown (shares of its size); null if never saved */
  scroll: ScoreScroll | null;
}

/** How far a score view is scrolled, as a share (0..1) of its full height and width. */
export interface ScoreScroll {
  top: number;
  left: number;
}

/** A bar on a page of a PDF: a box in 0..1 of the page (0-based page). */
export interface PdfBar {
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** "none": no score linked; "loading": being read and drawn; "ready"; "error". */
type ScoreStatus = "none" | "loading" | "ready" | "error";

/** A track (instrument) of the score. */
export interface ScoreTrack {
  index: number;
  name: string;
  /** Drums: drawn as percussion, never as tab */
  percussion: boolean;
}

/** Height of the docked panel, in CSS pixels. */
const SCORE_SIZE = { min: 160, max: 1400, default: 380 } as const;
export const SCORE_ZOOM = { min: 0.5, max: 2, step: 0.1, default: 1 } as const;

const PREFS_KEY = "looplab.score";

interface Prefs {
  size: number;
  collapsed: boolean;
}

/** Layout of the panel is a per-machine convenience (like the video's): in local storage. */
const loadPrefs = (): Prefs =>
  readPrefs<Prefs>(PREFS_KEY, { size: SCORE_SIZE.default, collapsed: false });

interface ScoreState extends Prefs {
  /** The song's linked score, as saved in its project */
  link: ProjectScore | null;
  /** The other scores used with the song, each with its own sync and view (never `link`) */
  shelf: ProjectScore[];
  status: ScoreStatus;
  error: AppError | null;
  /** Tracks of the loaded score */
  tracks: ScoreTrack[];
  /** Sync points found in the file itself (Guitar Pro 8), offered to the user */
  fileSync: SyncPoint[];
  /** Bars written in the score (the last index + 1) */
  barCount: number;
  /** A file is being copied into the library */
  linking: boolean;
  /** The empty panel ("link a score") is open, for a song with no score yet */
  asking: boolean;

  /** Replaces the link and the scores used before (a song opened): only projectSync calls it. */
  restore: (link: ProjectScore | null, shelf?: ProjectScore[]) => void;
  /** A problem to tell over the score shown (it stays on screen), shown a few seconds */
  notice: AppError | null;
  /** Shows a problem: as a notice over the score if one is shown, else in the empty panel. */
  fail: (error: AppError) => void;
  clearNotice: () => void;
  /** Copies `path` into the library and links it to the open song. */
  linkFile: (path: string) => Promise<void>;
  unlink: () => void;
  /** Shows a score kept on the shelf (by its library file), the one shown going there. */
  swapTo: (file: string) => void;
  setStatus: (status: ScoreStatus, error?: AppError | null) => void;
  setLoaded: (tracks: ScoreTrack[], barCount: number, fileSync: SyncPoint[]) => void;
  setTracks: (tracks: number[]) => void;
  setStaves: (staves: ScoreStaves) => void;
  setLayout: (layout: ScoreLayout) => void;
  setFollow: (follow: ScoreFollow) => void;
  zoomBy: (steps: number) => void;
  setSync: (sync: SyncPoint[]) => void;
  /** PDF: its bars (found, or fixed by the user) and the sync that goes with them. */
  setPdfBars: (bars: PdfBar[], sync?: SyncPoint[]) => void;
  /**
   * PDF: its bars found again from the pages (an older finder may have missed some). The sync
   * goes with them, as it named the old bars; an undo brings both back.
   */
  findPdfBarsAgain: () => void;
  /** Adds a sync point, replacing one at the same place of the score. */
  putSync: (point: SyncPoint) => void;
  /** Moves sync point `index` (in `link.sync`) to `time`. */
  moveSync: (index: number, time: number) => void;
  removeSync: (index: number) => void;
  /** Removes the sync points at `index` and every one after it in the recording. */
  removeSyncFrom: (index: number) => void;
  /** Moves every sync point by `seconds` (never before 0). */
  shiftSync: (seconds: number) => void;
  /** PDF: pages scanned for bars so far, while it is first opened */
  detecting: { done: number; of: number } | null;
  /** Automatic sync from the notes under way: how far (0..1), null when not running */
  aligning: number | null;
  setAligning: (progress: number | null) => void;
  /** A good outcome to tell over the score (a few seconds), like `notice` for problems */
  info: string | null;
  setInfo: (info: string | null) => void;
  /** Tap mode: the bar pass (playback order) the next `T` pins, or null when off */
  tapping: number | null;
  setTapping: (next: number | null) => void;
  /** Goes up when the user stops scrolling a score view: the song's project is saved */
  scrolled: number;
  noteScrolled: () => void;
  /** Where the view of `file` was left (it went off screen), kept on its score. */
  keepScroll: (file: string, scroll: ScoreScroll) => void;
  /** Goes up each time the score's bars are placed again in the recording (for overlays) */
  timing: number;
  bumpTiming: () => void;
  setSize: (size: number) => void;
  toggleCollapsed: () => void;
  /** The top bar's Score key: shows or hides the panel (the empty one with no score). */
  toggleShown: () => void;
}

/** The score view on screen, asked where it is scrolled when saving (not on every pixel). */
let scrollReader: { file: string; read: () => ScoreScroll } | null = null;

/** Called by the view showing `file`; returns the function that lets go. */
export function setScrollReader(file: string, read: () => ScoreScroll): () => void {
  const reader = { file, read };
  scrollReader = reader;
  return () => {
    if (scrollReader !== reader) return;
    scrollReader = null;
    // The view goes (the Home, the panel closed, the next song loading): its place stays with
    // its score, so a view shown again without the project being read finds it, and the save
    // of the song being left has it
    useScoreStore.getState().keepScroll(file, read());
  };
}

/** `link` with where its view is scrolled now, when it is on screen. */
export function withScroll(link: ProjectScore | null): ProjectScore | null {
  if (!link || scrollReader?.file !== link.file) return link;
  return { ...link, scroll: scrollReader.read() };
}

const sameScroll = (a: ScoreScroll | null, b: ScoreScroll) =>
  a !== null && Math.abs(a.top - b.top) < 1e-6 && Math.abs(a.left - b.left) < 1e-6;

const samePlace = (a: SyncPoint, b: SyncPoint) =>
  a.bar === b.bar && a.occurrence === b.occurrence && Math.abs(a.position - b.position) < 1e-6;

export const useScoreStore = create<ScoreState>((set, get) => {
  const prefs = (patch: Partial<Prefs>) => {
    set(patch);
    const { size, collapsed } = get();
    writeStored(PREFS_KEY, { size, collapsed });
  };
  const edit = (patch: Partial<ProjectScore>) => {
    const link = get().link;
    if (link) set({ link: { ...link, ...patch } });
  };
  return {
    ...loadPrefs(),
    link: null,
    shelf: [],
    status: "none",
    error: null,
    tracks: [],
    fileSync: [],
    barCount: 0,
    linking: false,
    asking: false,
    notice: null,

    scrolled: 0,
    noteScrolled: () => set({ scrolled: get().scrolled + 1 }),
    keepScroll: (file, scroll) => {
      const { link, shelf } = get();
      const put = (score: ProjectScore) =>
        score.file === file && !sameScroll(score.scroll, scroll) ? { ...score, scroll } : score;
      const nextLink = link && put(link);
      const nextShelf = shelf.map(put);
      if (nextLink !== link || nextShelf.some((score, i) => score !== shelf[i])) {
        set({ link: nextLink, shelf: nextShelf });
      }
    },

    restore: (link, shelf = []) => {
      set({
        asking: false,
        notice: null,
        info: null,
        tapping: null,
        link,
        shelf,
        status: link ? "loading" : "none",
        error: null,
        tracks: [],
        fileSync: [],
        barCount: 0,
      });
    },

    fail: (error) => {
      // With a score on screen it stays: the problem shows as a notice over it
      if (get().link) set({ notice: error });
      // With none, the empty panel opens with the message (a drop gives no other sign)
      else set({ status: "error", error, asking: true });
    },
    clearNotice: () => set({ notice: null }),

    linkFile: async (path) => {
      set({ linking: true, notice: null });
      const result = await commands.importScore(path);
      // A file alphaTab cannot read is not linked (its copy goes at the next clean-up)
      const readable =
        result.status === "ok" &&
        (await import("@/features/score/checkScore").then((m) => m.isReadable(result.data.file)));
      set({ linking: false });
      if (result.status === "error") {
        get().fail(result.error);
        return;
      }
      if (!readable) {
        // "pdf" or "score": what to tell the user to try depends on the kind of file
        get().fail({
          kind: "corruptFile",
          detail: path.toLowerCase().endsWith(".pdf") ? "pdf" : "score",
        });
        return;
      }
      const { file, name, kind } = result.data;
      const previous = withScroll(get().link);
      // Same file again: keep its sync and view
      if (previous?.file === file) {
        set({ asking: false });
        return;
      }
      // Another file: the one shown goes on the shelf, and a file used before comes back as
      // it was left (sync, bars, view); a new one starts fresh
      const shelf = get().shelf;
      const kept = shelf.find((score) => score.file === file);
      const others = shelf.filter((score) => score.file !== file);
      set({
        link: kept ?? {
          file,
          name,
          kind,
          tracks: [],
          staves: "both",
          layout: "page",
          follow: "continuous",
          zoom: SCORE_ZOOM.default,
          sync: [],
          pdfBars: [],
          scroll: null,
        },
        shelf: previous ? [previous, ...others] : others,
        status: "loading",
        error: null,
        tracks: [],
        fileSync: [],
        barCount: 0,
        asking: false,
      });
      prefs({ collapsed: false });
    },

    swapTo: (file) => {
      const { shelf } = get();
      const link = withScroll(get().link);
      const kept = shelf.find((score) => score.file === file);
      if (!kept || link?.file === file) return;
      const others = shelf.filter((score) => score.file !== file);
      set({
        link: kept,
        shelf: link ? [link, ...others] : others,
        status: "loading",
        error: null,
        tracks: [],
        fileSync: [],
        barCount: 0,
        tapping: null,
        notice: null,
      });
    },

    // The tab taken away is kept on the shelf: linking it again finds its sync
    unlink: () => {
      const { shelf } = get();
      const link = withScroll(get().link);
      set({
        link: null,
        shelf: link ? [link, ...shelf.filter((score) => score.file !== link.file)] : shelf,
        status: "none",
        error: null,
        tracks: [],
        fileSync: [],
        tapping: null,
      });
    },
    setStatus: (status, error = null) => set({ status, error }),
    setLoaded: (tracks, barCount, fileSync) => set({ tracks, barCount, fileSync, status: "ready" }),
    setTracks: (tracks) => edit({ tracks }),
    setStaves: (staves) => edit({ staves }),
    setLayout: (layout) => edit({ layout }),
    setFollow: (follow) => edit({ follow }),
    zoomBy: (steps) => {
      const zoom = get().link?.zoom ?? SCORE_ZOOM.default;
      const next =
        Math.round(clamp(zoom + steps * SCORE_ZOOM.step, SCORE_ZOOM.min, SCORE_ZOOM.max) * 10) / 10;
      edit({ zoom: next });
    },
    setSync: (sync) => edit({ sync }),
    setPdfBars: (pdfBars, sync) => edit(sync ? { pdfBars, sync } : { pdfBars }),
    findPdfBarsAgain: () => {
      if (get().link?.kind === "pdf") edit({ pdfBars: [], sync: [] });
    },
    moveSync: (index, time) => {
      const sync = get().link?.sync ?? [];
      const point = sync[index];
      if (point) edit({ sync: sync.map((p, i) => (i === index ? { ...p, time } : p)) });
    },
    removeSync: (index) => edit({ sync: (get().link?.sync ?? []).filter((_, i) => i !== index) }),
    removeSyncFrom: (index) => {
      const sync = get().link?.sync ?? [];
      const from = sync[index]?.time;
      if (from !== undefined) edit({ sync: sync.filter((p) => p.time < from) });
    },
    shiftSync: (seconds) => {
      const sync = get().link?.sync ?? [];
      if (sync.length === 0) return;
      // The earliest point stops at 0: all move by the same amount, so the spacing stays
      const delta = Math.max(seconds, -Math.min(...sync.map((p) => p.time)));
      edit({ sync: sync.map((p) => ({ ...p, time: p.time + delta })) });
    },
    detecting: null,
    aligning: null,
    setAligning: (aligning) => set({ aligning }),
    info: null,
    setInfo: (info) => set({ info }),
    tapping: null,
    setTapping: (tapping) => set({ tapping }),
    timing: 0,
    bumpTiming: () => set({ timing: get().timing + 1 }),
    putSync: (point) => {
      const sync = get().link?.sync ?? [];
      edit({ sync: [...sync.filter((p) => !samePlace(p, point)), point] });
    },
    setSize: (size) => prefs({ size: Math.round(clamp(size, SCORE_SIZE.min, SCORE_SIZE.max)) }),
    toggleCollapsed: () => prefs({ collapsed: !get().collapsed }),
    toggleShown: () => {
      if (get().link) prefs({ collapsed: !get().collapsed });
      else set({ asking: !get().asking, status: "none", error: null });
    },
  };
});
