import { GAP, LEAD_IN, SPEED } from "@/features/player/limits";
import { BEATS_PER_BAR, sanitizeTempoMap, type TempoMap } from "@/features/practice/tempo";
import type { ChannelMode, Project_Deserialize, Project_Serialize, StemFile } from "@/lib/bindings";
import { type EqData, eqFromFile, eqToRust } from "@/stores/eq";
import type { LoopOptions } from "@/stores/loop";
import { type MarkerData, type SectionData, withEnds } from "@/stores/markers";
import type { PlaylistStepData } from "@/stores/playlist";
import type { SavedLoopData } from "@/stores/savedLoops";
import { type ProjectScore, SCORE_ZOOM } from "@/stores/score";
import type { SoundChangeData } from "@/stores/soundChanges";
import type { StemChannelData } from "@/stores/stems";

/** Project contents with every number guaranteed (JSON turns NaN into null). */
export interface ProjectData {
  markers: MarkerData[];
  sections: SectionData[];
  loop: LoopOptions & { start: number | null; end: number | null };
  loops: SavedLoopData[];
  playlist: PlaylistStepData[];
  /** Where the sound of a plug-in or device changes */
  soundChanges: SoundChangeData[];
  /** Seconds: where the playhead was */
  position: number;
  /** The part of the track the detailed waveform showed (zoom and scroll); null if never saved */
  view: { start: number; span: number } | null;
  bpm: number | null;
  beatOffset: number | null;
  beatsPerBar: number;
  beatUnit: number;
  /** Where tempo and meter change; the four fields above repeat its first marker (or the draft) */
  tempoMap: TempoMap;
  speed: number;
  semitones: number;
  cents: number;
  eq: EqData;
  channels: ChannelMode;
  /** Levels, Mute and Solo of the separated tracks */
  stemMix: StemChannelData[];
  /** Stems from files (the track own lane first), with their shifts and mix */
  stemFiles: StemFile[];
  /** The linked score (tab, notation or PDF) */
  score: ProjectScore | null;
  /** The other scores used with the track, each with its own sync and view */
  otherScores: ProjectScore[];
}

const num = (value: number | null | undefined, fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;

/**
 * Reads a project from Rust; defaults come from Rust too (`default_project`). `duration` ends
 * the last section of files that kept only where sections start.
 */
export function fromFile(file: Project_Serialize, duration = 0): ProjectData {
  return {
    markers: file.markers.map((m) => ({ ...m, time: num(m.time, 0) })),
    sections: withEnds(
      file.sections.map((s) => ({
        ...s,
        start: num(s.start, 0),
        end: typeof s.end === "number" ? s.end : null,
      })),
      duration,
    ),
    loop: {
      enabled: file.loop.enabled,
      start: file.loop.start ?? null,
      end: file.loop.end ?? null,
      leadIn: num(file.loop.leadIn, LEAD_IN.default),
      gap: num(file.loop.gap, GAP.default),
    },
    loops: file.loops
      .map((l) => ({ ...l, start: num(l.start, 0), end: num(l.end, 0) }))
      .filter((l) => l.end > l.start),
    playlist: (file.playlist ?? []).filter((step) => step.repeats > 0),
    // Older files have none; one without a place in time is left out
    soundChanges: (file.soundChanges ?? []).flatMap((change) =>
      typeof change.time === "number" && Number.isFinite(change.time) && change.time >= 0
        ? [{ ...change, time: change.time }]
        : [],
    ),
    position: Math.max(0, num(file.position, 0)),
    view: viewOf(file.view),
    bpm: typeof file.bpm === "number" && file.bpm > 0 ? file.bpm : null,
    beatOffset: typeof file.beatOffset === "number" ? file.beatOffset : null,
    beatsPerBar: file.beatsPerBar > 0 ? file.beatsPerBar : BEATS_PER_BAR.default,
    beatUnit: file.beatUnit > 0 ? file.beatUnit : 4,
    tempoMap: tempoMapOf(file),
    speed: num(file.speed, SPEED.default),
    semitones: file.semitones,
    cents: file.cents,
    eq: eqFromFile(file.eq),
    channels: file.channels,
    stemMix: (file.stemMix ?? []).map((c) => ({ ...c, level: num(c.level, 1) })),
    stemFiles: (file.stemFiles ?? []).map((l) => ({
      ...l,
      shift: num(l.shift, 0),
      level: num(l.level, 1),
    })),
    score: scoreOf(file.score),
    // Older files have none; a damaged entry is left out
    otherScores: (file.otherScores ?? []).flatMap((score) => scoreOf(score) ?? []),
  };
}

/** A saved waveform view, or null when missing or damaged. */
function viewOf(view: Project_Serialize["view"]): ProjectData["view"] {
  const start = num(view?.start, Number.NaN);
  const span = num(view?.span, Number.NaN);
  return start >= 0 && span > 0 ? { start, span } : null;
}

/** A score of a file, with every number guaranteed and broken sync points left out. */
function scoreOf(score: Project_Serialize["score"]): ProjectScore | null {
  if (!score?.file) return null;
  return {
    ...score,
    zoom: num(score.zoom, SCORE_ZOOM.default),
    sync: score.sync
      .map((p) => ({
        bar: p.bar,
        occurrence: p.occurrence,
        position: num(p.position, 0),
        time: num(p.time, Number.NaN),
      }))
      .filter((p) => Number.isFinite(p.time)),
    pdfBars: (score.pdfBars ?? [])
      .map((b) => ({
        page: b.page,
        x: num(b.x, -1),
        y: num(b.y, -1),
        w: num(b.w, 0),
        h: num(b.h, 0),
      }))
      .filter((b) => b.x >= 0 && b.y >= 0 && b.w > 0 && b.h > 0),
    scroll: score.scroll
      ? {
          top: Math.min(1, Math.max(0, num(score.scroll.top, 0))),
          left: Math.min(1, Math.max(0, num(score.scroll.left, 0))),
        }
      : null,
  };
}

/**
 * The tempo map of a file. Files from before tempo maps kept a single tempo: that is their map,
 * one marker on their first beat.
 */
function tempoMapOf(file: Project_Serialize): TempoMap {
  const saved = sanitizeTempoMap(
    (file.tempoMap ?? []).map((m) => ({
      time: m.time ?? Number.NaN,
      bpm: m.bpm ?? Number.NaN,
      beatsPerBar: m.beatsPerBar,
      beatUnit: m.beatUnit,
    })),
  );
  if (saved.length > 0) return saved;
  if (typeof file.bpm !== "number" || file.bpm <= 0) return [];
  return sanitizeTempoMap([
    {
      time: typeof file.beatOffset === "number" ? file.beatOffset : 0,
      bpm: file.bpm,
      beatsPerBar: file.beatsPerBar > 0 ? file.beatsPerBar : BEATS_PER_BAR.default,
      beatUnit: file.beatUnit > 0 ? file.beatUnit : 4,
    },
  ]);
}

export function toFile(data: ProjectData): Project_Deserialize {
  return { version: 1, ...data, eq: eqToRust(data.eq) };
}
