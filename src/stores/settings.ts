import { create } from "zustand";
import {
  INSTRUMENTS,
  type Instrument,
  REFERENCE_PITCH,
  REFERENCE_TUNING_IDS,
  type ReferenceTuning,
} from "@/features/practice/reference";
import { t } from "@/i18n";
import { systemLanguage } from "@/i18n/system";
import type { ClickSound } from "@/lib/bindings";
import { readStored, writeStored } from "@/lib/storage";
import { clamp } from "@/lib/time";

export interface Settings {
  /** Language of the whole app (read at start: changing it reloads the window) */
  language: Language;
  /** Seconds moved by ← / → */
  seekStep: number;
  /** Seconds moved by Shift + ← / → */
  fineSeekStep: number;
  /** Speed change per + / −, as a fraction (0.05 = 5%) */
  speedStep: number;
  /** Scroll the detailed view with the playhead while playing */
  followPlayhead: boolean;
  /** Magnet: dragged loop edges, markers and sections stick to nearby points */
  snap: boolean;
  /** Stopping returns to where playback started (the last clicked point), like Reaper */
  returnToStart: boolean;
  /** Count-in before playback and before every loop repetition, switched like a DAW's key */
  countIn: boolean;
  /** Its length in bars, kept while it is off */
  countInBars: number;
  /** Click on every beat while playing */
  metronome: boolean;
  /** Volume of the track alone, 0..1: lower it to hear the clicks over a loud mix */
  trackVolume: number;
  /** Volume of the clicks, 0..1 */
  clickVolume: number;
  /** Track or clicks silenced, their volume kept for when they come back (the mixer's mute key) */
  trackMuted: boolean;
  clickMuted: boolean;
  /** Sound and level (0..1) of the first beat of a bar, and of the other beats, like Reaper */
  accentSound: ClickSound;
  accentLevel: number;
  beatSound: ClickSound;
  beatLevel: number;
  /** …of the clicks between beats (subdivisions, pulses inside a group) and of the cross rhythm */
  subSound: ClickSound;
  subLevel: number;
  crossSound: ClickSound;
  crossLevel: number;
  /** Imported sound used instead of the synthesised one for each kind ("" = none) */
  accentCustom: string;
  beatCustom: string;
  subCustom: string;
  crossCustom: string;
  /** Speed trainer: the loop starts at `trainerFrom` and speeds up by `trainerStep`… */
  trainer: boolean;
  trainerFrom: number;
  trainerTo: number;
  trainerStep: number;
  /** …every `trainerEvery` repetitions */
  trainerEvery: number;
  /** Synth playing the tab's notes over the recording, and its level (kept while off) */
  scoreSynth: boolean;
  scoreSynthLevel: number;
  /** Neck under the tab, lighting the notes being played */
  scoreNeck: boolean;
  /** Dark paper under the score (white ink on the theme's stage); off = light paper, black ink */
  scoreDark: boolean;
  /** The overview strip with the whole track above the sections; off leaves a thin strip to reopen it */
  showOverview: boolean;
  /** The lane of sound changes on one row for all the destinations a song uses */
  soundLaneFolded: boolean;
  /** What is folded in the lesson Home: course folders, and folder + newline + module name */
  lessonFolds: string[];
  /** Lessons of the Home showing their files (by lesson id) */
  lessonFilesOpen: string[];
  /** What the left of the Home shows: the course folders or the setlists */
  homeView: HomeView;
  /** The setlist open on the Home (its id; empty = the first one) */
  setlistOpen: string;
  /** Live mode: the whole songs, or only the changes between them (head and tail of each) */
  liveMode: LiveMode;
  /** Set mode: when a song ends the next one starts by itself (BandHelper's auto-advance) */
  setlistAutoAdvance: boolean;
  /** Seconds of each song played around a change in the «changes» Live mode */
  liveChangeSeconds: number;
  /** PDFs whose bars differ from their Guitar Pro twin and are fine as they are: file + ":" + bars */
  pdfBarsAccepted: string[];
  /** Media keys reach Looplab even while another program has the focus */
  globalMediaKeys: boolean;
  /** Beat and bar lines on the waveform (when the tempo is known); the magnet uses them */
  showGrid: boolean;
  /** Look of the waveform: min/max bars, only their outline, or the upper half (like Reaper's rectified view) */
  waveStyle: WaveStyle;
  /** Vertical zoom of the waveforms: quiet passages grow, peaks are cut at the edge */
  waveZoom: number;
  /** Thickness of the playhead line, in pixels */
  playheadWidth: number;
  /** Faint lines down the detailed view at every ruler label */
  rulerLines: boolean;
  /** The line through the middle of the detailed view */
  centerLine: boolean;
  /** While playing, a light shade from the start point to the playhead: where stopping returns */
  cueShade: boolean;
  /** A line at the foot of the window says what is under the pointer, like Ableton's Info View */
  infoBar: boolean;
  /** At start-up: the empty screen, or the last track opened (if it still exists) */
  startup: Startup;
  /** Plain wheel over the waveform: zoom (Shift scrolls), like Reaper, or the other way round */
  wheel: WheelAction;
  /** How fast the wheel zooms or scrolls, 1 = normal */
  wheelSpeed: number;
  /** Double-click on the waveform: nothing more than a click, or play from there */
  doubleClick: DoubleClick;
  /** Following the playhead: keep it in the middle, or turn the page at the edge like Reaper */
  followMode: FollowMode;
  /** What the detailed view shows when a track opens */
  openView: OpenView;
  /** Reopening a track puts the playhead back where it was, like Reaper's saved edit cursor */
  resumePosition: boolean;
  /** After dragging a new loop: the playhead stays, goes to the loop start, or plays from there */
  afterLoop: AfterLoop;
  /** Reference note: the A the strings are tuned from (Hz), its level 0..1, instrument and tuning */
  referencePitch: number;
  referenceLevel: number;
  referenceInstrument: Instrument;
  referenceTuning: ReferenceTuning;
}

/** The values of the settings that are a choice among a few, in menu order. */
export const SETTING_CHOICES = {
  language: ["it", "en"],
  waveStyle: ["filled", "outline", "half"],
  startup: ["empty", "last"],
  wheel: ["zoom", "scroll"],
  doubleClick: ["none", "play"],
  followMode: ["center", "page"],
  openView: ["start", "whole"],
  afterLoop: ["stay", "start", "play"],
  homeView: ["courses", "setlists"],
  liveMode: ["set", "changes"],
} as const;
export type Language = (typeof SETTING_CHOICES.language)[number];
type WaveStyle = (typeof SETTING_CHOICES.waveStyle)[number];
export type Startup = (typeof SETTING_CHOICES.startup)[number];
type WheelAction = (typeof SETTING_CHOICES.wheel)[number];
type DoubleClick = (typeof SETTING_CHOICES.doubleClick)[number];
type FollowMode = (typeof SETTING_CHOICES.followMode)[number];
type OpenView = (typeof SETTING_CHOICES.openView)[number];
type AfterLoop = (typeof SETTING_CHOICES.afterLoop)[number];
type HomeView = (typeof SETTING_CHOICES.homeView)[number];
type LiveMode = (typeof SETTING_CHOICES.liveMode)[number];
type ChoiceSetting = keyof typeof SETTING_CHOICES;

type NumericSetting = {
  [K in keyof Settings]: Settings[K] extends number ? K : never;
}[keyof Settings];

export const SETTING_LIMITS = {
  liveChangeSeconds: { min: 5, max: 30, step: 5 },
  seekStep: { min: 1, max: 30, step: 1 },
  fineSeekStep: { min: 0.1, max: 5, step: 0.1 },
  speedStep: { min: 0.01, max: 0.25, step: 0.01 },
  countInBars: { min: 1, max: 4, step: 1 },
  trackVolume: { min: 0, max: 1, step: 0.05 },
  clickVolume: { min: 0, max: 1, step: 0.05 },
  accentLevel: { min: 0, max: 1, step: 0.05 },
  beatLevel: { min: 0, max: 1, step: 0.05 },
  subLevel: { min: 0, max: 1, step: 0.05 },
  crossLevel: { min: 0, max: 1, step: 0.05 },
  trainerFrom: { min: 0.25, max: 2, step: 0.01 },
  trainerTo: { min: 0.25, max: 2, step: 0.01 },
  trainerStep: { min: 0.01, max: 0.25, step: 0.01 },
  trainerEvery: { min: 1, max: 20, step: 1 },
  scoreSynthLevel: { min: 0.05, max: 1, step: 0.05 },
  waveZoom: { min: 1, max: 4, step: 0.5 },
  playheadWidth: { min: 1, max: 3, step: 1 },
  wheelSpeed: { min: 0.5, max: 2, step: 0.25 },
  referencePitch: REFERENCE_PITCH,
  referenceLevel: { min: 0.05, max: 1, step: 0.05 },
} as const satisfies Record<NumericSetting, { min: number; max: number; step: number }>;

/** The factory values: what a first start shows (docs/VALORI-DI-FABBRICA.md lists them). */
export const SETTINGS_DEFAULTS: Settings = {
  // Follows Windows: Italian on an Italian system, English elsewhere
  language: systemLanguage(),
  seekStep: 5,
  fineSeekStep: 1,
  speedStep: 0.05,
  followPlayhead: true,
  snap: true,
  returnToStart: true,
  resumePosition: true,
  countIn: false,
  countInBars: 1,
  metronome: false,
  trackVolume: 1,
  // As loud as the metronome on its own (user's choice)
  clickVolume: 0.8,
  trackMuted: false,
  clickMuted: false,
  // The classic click: a high beep on the first beat, a lower one on the others
  accentSound: "beepHigh",
  accentLevel: 1,
  beatSound: "beepLow",
  beatLevel: 1,
  // Softer than the beats, so the pulse stays clear; the cross rhythm lower, to follow it against them
  subSound: "woodLow",
  subLevel: 0.45,
  crossSound: "cowbell",
  crossLevel: 0.7,
  accentCustom: "",
  beatCustom: "",
  subCustom: "",
  crossCustom: "",
  trainer: false,
  trainerFrom: 0.6,
  trainerTo: 1,
  trainerStep: 0.05,
  trainerEvery: 2,
  scoreSynth: false,
  scoreSynthLevel: 0.5,
  scoreNeck: false,
  scoreDark: false,
  showOverview: true,
  soundLaneFolded: false,
  lessonFolds: [],
  pdfBarsAccepted: [],
  lessonFilesOpen: [],
  homeView: "courses",
  setlistOpen: "",
  liveMode: "set",
  liveChangeSeconds: 10,
  setlistAutoAdvance: true,
  globalMediaKeys: false,
  showGrid: true,
  waveStyle: "filled",
  waveZoom: 1,
  playheadWidth: 1,
  rulerLines: true,
  centerLine: true,
  // Off: on very colourful tracks it tires the eyes
  cueShade: false,
  infoBar: false,
  startup: "empty",
  wheel: "zoom",
  wheelSpeed: 1,
  doubleClick: "none",
  // Page by page, as in Reaper (user's choice): the waveform stays still while reading it
  followMode: "page",
  openView: "start",
  // A loop is made to be played: start from its beginning, and stopping returns there
  afterLoop: "start",
  referencePitch: REFERENCE_PITCH.default,
  referenceLevel: 0.5,
  referenceInstrument: "guitar",
  referenceTuning: "standard",
};
const KEY = "looplab.settings";

/**
 * Every metronome sound, in menu order. The names in `i18n` must cover the engine's
 * `ClickSound` exactly (checked by TypeScript), so this list can never miss one.
 */
export const CLICK_SOUNDS = Object.keys(t.practice.sounds) as ClickSound[];
const isClickSound = (value: unknown): value is ClickSound =>
  CLICK_SOUNDS.includes(value as ClickSound);

/** The strings of a stored list (anything else, or no list, is dropped). */
const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];

/** Keeps numbers inside their limits and drops values of the wrong type (e.g. an old file). */
export function sanitize(values: Partial<Settings>): Settings {
  const result = { ...SETTINGS_DEFAULTS };
  for (const key of Object.keys(SETTINGS_DEFAULTS) as (keyof Settings)[]) {
    const value = values[key];
    if (typeof value !== typeof SETTINGS_DEFAULTS[key]) continue;
    if (typeof value === "number") {
      const limits = SETTING_LIMITS[key as NumericSetting];
      (result as Record<string, unknown>)[key] = limits
        ? clamp(value, limits.min, limits.max)
        : value;
    } else {
      (result as Record<string, unknown>)[key] = value;
    }
  }
  // Lists of strings only (an old or damaged file may hold anything)
  result.lessonFolds = strings(values.lessonFolds);
  result.pdfBarsAccepted = strings(values.pdfBarsAccepted);
  result.lessonFilesOpen = strings(values.lessonFilesOpen);
  // Before the on/off key, 0 bars meant off: keep an existing count-in on
  if (typeof values.countIn !== "boolean" && typeof values.countInBars === "number") {
    result.countIn = values.countInBars > 0;
  }
  // A sound removed in a later version falls back to the classic click
  if (!isClickSound(result.accentSound)) result.accentSound = SETTINGS_DEFAULTS.accentSound;
  if (!isClickSound(result.beatSound)) result.beatSound = SETTINGS_DEFAULTS.beatSound;
  if (!isClickSound(result.subSound)) result.subSound = SETTINGS_DEFAULTS.subSound;
  if (!isClickSound(result.crossSound)) result.crossSound = SETTINGS_DEFAULTS.crossSound;
  if (!INSTRUMENTS.includes(result.referenceInstrument)) {
    result.referenceInstrument = SETTINGS_DEFAULTS.referenceInstrument;
  }
  if (!REFERENCE_TUNING_IDS.includes(result.referenceTuning)) {
    result.referenceTuning = SETTINGS_DEFAULTS.referenceTuning;
  }
  for (const key of Object.keys(SETTING_CHOICES) as ChoiceSetting[]) {
    const allowed: readonly string[] = SETTING_CHOICES[key];
    if (!allowed.includes(result[key]))
      (result as Record<string, unknown>)[key] = SETTINGS_DEFAULTS[key];
  }
  return result;
}

/** Preferences of this PC: kept in the WebView's local storage, so they survive updates. */
function load(): Settings {
  const stored = readStored(KEY);
  const settings =
    stored && typeof stored === "object"
      ? sanitize(stored as Partial<Settings>)
      : SETTINGS_DEFAULTS;
  // A first start writes the language it picked from Windows: the library reads it to name
  // the folders and files it creates (exported tracks), and it must not change later
  if ((stored as Partial<Settings> | undefined)?.language === undefined) persist(settings);
  return settings;
}

function persist(settings: Settings) {
  writeStored(KEY, settings);
}

interface SettingsState extends Settings {
  update: (patch: Partial<Settings>) => void;
  reset: () => void;
  /** Only `keys` back to their default (the "Default values" key of one settings tab) */
  resetSome: (keys: readonly (keyof Settings)[]) => void;
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  ...load(),
  update: (patch) => {
    const next = sanitize({ ...get(), ...patch });
    set(next);
    persist(next);
  },
  reset: () => {
    set(SETTINGS_DEFAULTS);
    persist(SETTINGS_DEFAULTS);
  },
  resetSome: (keys) => {
    const patch: Partial<Settings> = {};
    for (const key of keys) (patch as Record<string, unknown>)[key] = SETTINGS_DEFAULTS[key];
    get().update(patch);
  },
}));
