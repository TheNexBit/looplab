import { beforeEach, describe, expect, it, vi } from "vitest";

// No engine in tests: every command succeeds and does nothing
vi.mock("@/lib/bindings", () => ({
  commands: new Proxy({}, { get: () => () => Promise.resolve({ status: "ok", data: null }) }),
  events: {},
}));

const { readStored, startStorage } = await import("@/lib/storage");
const { soundMessages, useMidiOutStore } = await import("./midiOut");

const store = () => useMidiOutStore.getState();
const first = () => {
  const destination = store().destinations[0];
  if (!destination) throw new Error("no destination");
  return destination;
};

describe("MIDI destinations", () => {
  beforeEach(() => {
    startStorage({}, () => {});
    useMidiOutStore.setState({ destinations: [], ports: [] });
  });

  it("a new one takes the first connected port no other one uses", () => {
    const store = useMidiOutStore.getState();
    store.setPorts(["loopMIDI Port", "Pedalboard"]);
    store.add();
    store.add();
    const [first, second] = useMidiOutStore.getState().destinations;
    expect(first).toMatchObject({ port: "loopMIDI Port", channel: 1, lead: 0, sounds: [] });
    expect(second?.port).toBe("Pedalboard");
    expect(first?.id).not.toBe(second?.id);
  });

  it("has no port when none is connected, and takes one later", () => {
    useMidiOutStore.getState().add();
    const [added] = useMidiOutStore.getState().destinations;
    expect(added?.port).toBe("");
    useMidiOutStore.getState().change(added?.id ?? "", { port: "Synth", channel: 10 });
    expect(useMidiOutStore.getState().destinations[0]).toMatchObject({
      port: "Synth",
      channel: 10,
    });
  });

  it("is kept with the preferences, and gone from them once removed", () => {
    useMidiOutStore.getState().add();
    const [added] = useMidiOutStore.getState().destinations;
    expect(readStored("looplab.midiOut")).toEqual([added]);
    useMidiOutStore.getState().remove(added?.id ?? "");
    expect(readStored("looplab.midiOut")).toEqual([]);
  });
});

describe("sounds of a MIDI destination", () => {
  beforeEach(() => {
    startStorage({}, () => {});
    useMidiOutStore.setState({ destinations: [], ports: [], learning: null });
    store().add();
  });

  it("a new sound takes the program after the last one", () => {
    store().addSound(first().id);
    store().addSound(first().id);
    expect(first().sounds.map((s) => s.program)).toEqual([0, 1]);
    expect(first().sounds[0]?.color).not.toBe(first().sounds[1]?.color);
  });

  it("a copy of a sound stands right after it, with its numbers and another name", () => {
    const id = store().addSound(first().id) ?? "";
    store().addSound(first().id);
    store().changeSound(first().id, id, { program: 9, controls: [{ controller: 69, value: 1 }] });
    store().duplicateSound(first().id, id);
    const [source, copy] = first().sounds;
    expect(first().sounds).toHaveLength(3);
    expect(copy).toMatchObject({ program: 9, controls: [{ controller: 69, value: 1 }] });
    expect(copy?.id).not.toBe(source?.id);
    expect(copy?.name).not.toBe(source?.name);
  });

  it("is called up by bank and program, then its controllers, on the channel of the destination", () => {
    store().change(first().id, { channel: 3 });
    const id = store().addSound(first().id) ?? "";
    store().changeSound(first().id, id, {
      program: 4,
      bank: 2,
      controls: [{ controller: 80, value: 127 }],
    });
    const [sound] = first().sounds;
    if (!sound) throw new Error("no sound");
    expect(soundMessages(first(), sound)).toEqual([
      { kind: "program", channel: 3, program: 4, bank: 2 },
      { kind: "cc", channel: 3, controller: 80, value: 127 },
    ]);
  });

  it("learns its program from a pedal, once", () => {
    const id = store().addSound(first().id) ?? "";
    const pedal = { kind: "program", channel: 1, number: 42, value: 0 } as const;
    // Not learning: the pedal is for the actions
    expect(store().learned(pedal)).toBe(false);
    store().learn({ destination: first().id, sound: id });
    // A note is never a sound
    expect(store().learned({ kind: "note", channel: 1, number: 60, value: 90 })).toBe(false);
    expect(store().learned(pedal)).toBe(true);
    expect(first().sounds[0]?.program).toBe(42);
    expect(store().learning).toBeNull();
    expect(store().learned(pedal)).toBe(false);
  });

  it("learns a controller: added, then its value updated", () => {
    const id = store().addSound(first().id) ?? "";
    const target = { destination: first().id, sound: id };
    store().learn(target);
    store().learned({ kind: "cc", channel: 1, number: 80, value: 127 });
    store().learn(target);
    store().learned({ kind: "cc", channel: 1, number: 80, value: 100 });
    expect(first().sounds[0]?.controls).toEqual([{ controller: 80, value: 100 }]);
  });

  it("stops learning when its sound is deleted", () => {
    const id = store().addSound(first().id) ?? "";
    store().learn({ destination: first().id, sound: id });
    store().removeSound(first().id, id);
    expect(store().learning).toBeNull();
  });
});

describe("stored MIDI destinations", () => {
  it("come back with damaged numbers inside their range", async () => {
    // The store reads the preferences when it is created: both modules start afresh
    vi.resetModules();
    const storage = await import("@/lib/storage");
    storage.startStorage(
      {
        "looplab.midiOut": JSON.stringify([
          {
            id: "d",
            name: "Amp",
            port: "p",
            channel: 99,
            sounds: [{ id: "s", name: "Lead", program: 400, bank: null, controls: [{}] }, null],
          },
          { name: "no id" },
        ]),
      },
      () => {},
    );
    const fresh = await import("./midiOut");
    expect(fresh.useMidiOutStore.getState().destinations).toEqual([
      {
        id: "d",
        name: "Amp",
        port: "p",
        channel: 16,
        lead: 0,
        // Not saved: programs shown from 0, the number MIDI sends
        firstProgram: 0,
        sounds: [
          {
            id: "s",
            name: "Lead",
            color: 0,
            program: 127,
            bank: null,
            controls: [{ controller: 0, value: 0 }],
          },
        ],
      },
    ]);
  });
});
