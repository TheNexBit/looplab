import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The engine is not there in tests: every command succeeds and does nothing
vi.mock("@/lib/bindings", () => ({
  commands: new Proxy({}, { get: () => () => Promise.resolve({ status: "ok", data: null }) }),
}));

const { useLoopStore } = await import("./loop");
const { currentPosition, playbackClock, usePlayerStore } = await import("./player");
const { usePracticeStore } = await import("./practice");
const { useSettingsStore } = await import("./settings");

describe("playhead during a count-in between repetitions", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["performance", "Date"] });
    usePlayerStore.setState({
      track: {
        path: "x",
        name: "x",
        duration: 60,
        sourceSampleRate: 48_000,
        complete: true,
        ready: 60,
      },
      playing: true,
      speed: 1,
      anchorPosition: 13,
      anchorTime: performance.now(),
      holdUntil: 0,
    });
    useLoopStore.setState({ start: 10, end: 14, enabled: true, leadIn: 0, gap: 0 });
    // One bar of 4/4 at 120 BPM: a 2 s count-in before every repetition
    usePracticeStore.getState().setBpm(120);
    usePracticeStore.getState().setTimeSignature(4, 4);
    useSettingsStore.getState().update({ countIn: true, countInBars: 1, trainer: false });
  });
  afterEach(() => vi.useRealTimers());

  const status = (position: number) => ({
    position,
    playing: true,
    loops: 1,
    deviceLost: false,
    metronomeRunning: false,
    metronomePulses: 0,
  });

  it("waits at the loop start while the beats are counted", () => {
    vi.advanceTimersByTime(1_500); // 1 s to the loop end, then 0.5 s into the count-in
    expect(currentPosition()).toBe(10);
  });

  it("keeps waiting when the engine reports in the middle of it", () => {
    vi.advanceTimersByTime(1_500);
    usePlayerStore.getState().applyStatus(status(10));
    vi.advanceTimersByTime(400);
    expect(currentPosition()).toBe(10);
    // 1 s to the loop end + 2 s of count-in: from 3 s after the anchor the repetition plays on
    vi.advanceTimersByTime(2_100);
    expect(currentPosition()).toBeCloseTo(11, 5);
  });

  it("tells the video to hold still during the count-in, then to play", () => {
    vi.advanceTimersByTime(1_500);
    const waiting = playbackClock();
    expect(waiting.playing).toBe(false);
    expect(waiting.position).toBe(10);
    expect(waiting.wait).toBeCloseTo(1.5, 5);
    vi.advanceTimersByTime(2_000);
    expect(playbackClock().playing).toBe(true);
    expect(playbackClock().wait).toBe(0);
  });

  it("keeps waiting when the speed changes in the middle of it (speed trainer)", () => {
    vi.advanceTimersByTime(1_500);
    usePlayerStore.getState().setSpeed(0.5);
    vi.advanceTimersByTime(2_000);
    // 1.5 s of count-in left in track time lasts 3 s at half speed
    expect(currentPosition()).toBe(10);
    vi.advanceTimersByTime(3_000);
    expect(currentPosition()).toBeCloseTo(11, 5);
  });
});

describe("stop with «return to start point»", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["performance", "Date"] });
    useLoopStore.getState().clear();
    useSettingsStore.setState({ returnToStart: true, countIn: false });
    usePlayerStore.setState({
      track: {
        path: "x",
        name: "x",
        duration: 60,
        sourceSampleRate: 48_000,
        complete: true,
        ready: 60,
      },
      playing: true,
      speed: 1,
      cue: 5,
      anchorPosition: 20,
      anchorTime: performance.now(),
      holdUntil: 0,
    });
  });
  afterEach(() => vi.useRealTimers());

  it("leaves the playhead where the music got to, then plays again from the start point", () => {
    usePlayerStore.getState().togglePlay();
    expect(usePlayerStore.getState().playing).toBe(false);
    expect(currentPosition()).toBeCloseTo(20);
    usePlayerStore.getState().togglePlay();
    expect(usePlayerStore.getState().playing).toBe(true);
    expect(currentPosition()).toBeCloseTo(5);
  });

  it("plays on from where it stopped when the option is off", () => {
    useSettingsStore.setState({ returnToStart: false });
    usePlayerStore.getState().togglePlay();
    expect(currentPosition()).toBeCloseTo(20);
    usePlayerStore.getState().togglePlay();
    expect(currentPosition()).toBeCloseTo(20);
  });
});

describe("engine reports while another file loads", () => {
  it("keeps the open track's playhead (it is saved as where that track was left)", () => {
    usePlayerStore.setState({
      track: {
        path: "a",
        name: "a",
        duration: 240,
        sourceSampleRate: 48_000,
        complete: true,
        ready: 240,
      },
      playing: false,
      anchorPosition: 150,
      holdUntil: 0,
      load: { kind: "loading", path: "b", progress: 0 },
    });
    usePlayerStore.getState().applyStatus({
      position: 0,
      playing: false,
      loops: 0,
      deviceLost: false,
      metronomeRunning: false,
      metronomePulses: 0,
    });
    expect(usePlayerStore.getState().anchorPosition).toBe(150);
  });
});
