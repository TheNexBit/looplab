import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/bindings", () => ({ commands: {}, events: {} }));

const { cuesOf, laneShown, soundsAt, usedDestinations } = await import("./cues");

const amp = {
  id: "amp",
  name: "Amp",
  port: "loopMIDI Port",
  channel: 2,
  lead: 100,
  firstProgram: 1,
  sounds: [
    { id: "clean", name: "Clean", color: 0, program: 0, bank: null, controls: [] },
    { id: "lead", name: "Lead", color: 1, program: 8, bank: null, controls: [] },
  ],
};

describe("rows of the lane of sound changes", () => {
  it("go only to the destinations the song uses, however many are set up", () => {
    const many = Array.from({ length: 100 }, (_, i) => ({ ...amp, id: `plug-${i}` }));
    const changes = [
      { id: "1", time: 5, destination: "plug-7", sound: "lead" },
      { id: "2", time: 9, destination: "plug-42", sound: "clean" },
    ];
    expect(usedDestinations(many, changes).map((d) => d.id)).toEqual(["plug-7", "plug-42"]);
    expect(usedDestinations(many, [])).toEqual([]);
  });

  it("the lane shows once there is a sound to use, or a change in the song", () => {
    const empty = { ...amp, id: "keys", sounds: [] };
    expect(laneShown([amp], [])).toBe(true);
    expect(laneShown([empty], [])).toBe(false);
    expect(laneShown([empty], [{ id: "1", time: 1, destination: "keys", sound: "x" }])).toBe(true);
  });
});

describe("cues handed to the follower", () => {
  it("carry the port and the messages, sent ahead by the lead", () => {
    const cues = cuesOf([{ id: "1", time: 30, destination: "amp", sound: "lead" }], [amp], 1);
    expect(cues).toEqual([
      {
        at: 29.9,
        destination: "amp",
        port: "loopMIDI Port",
        messages: [{ kind: "program", channel: 2, program: 8, bank: null }],
      },
    ]);
  });

  it("the lead is real time: at half speed it covers half as much of the track", () => {
    const [cue] = cuesOf([{ id: "1", time: 30, destination: "amp", sound: "lead" }], [amp], 0.5);
    expect(cue?.at).toBeCloseTo(29.95, 6);
  });

  it("leave out what cannot be sent: no port, a deleted sound or destination", () => {
    const changes = [
      { id: "1", time: 1, destination: "amp", sound: "gone" },
      { id: "2", time: 2, destination: "gone", sound: "lead" },
      { id: "3", time: 3, destination: "amp", sound: "clean" },
    ];
    expect(cuesOf(changes, [amp], 1).map((c) => c.at)).toEqual([2.9]);
    expect(cuesOf(changes, [{ ...amp, port: "" }], 1)).toEqual([]);
  });
});

describe("sounds shown on stage", () => {
  const changes = [
    { id: "1", time: 0, destination: "amp", sound: "clean" },
    { id: "2", time: 40, destination: "amp", sound: "lead" },
  ];

  it("the sound valid now and the next one, with the real time to it", () => {
    expect(soundsAt(changes, [amp], 30, 0.5)).toEqual([
      {
        destination: "amp",
        name: "Amp",
        sound: { name: "Clean", color: 0 },
        next: { name: "Lead", left: 20 },
      },
    ]);
  });

  it("after the last change nothing follows; a destination without changes is left out", () => {
    const [row] = soundsAt(changes, [amp, { ...amp, id: "keys" }], 40, 1);
    expect(row?.sound?.name).toBe("Lead");
    expect(row?.next).toBeNull();
    expect(soundsAt(changes, [amp, { ...amp, id: "keys" }], 40, 1)).toHaveLength(1);
  });
});
