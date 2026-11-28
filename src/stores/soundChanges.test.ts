import { beforeEach, describe, expect, it } from "vitest";
import { useSoundChangesStore } from "./soundChanges";

const store = () => useSoundChangesStore.getState();
const places = () => store().changes.map((c) => [c.time, c.destination, c.sound]);

describe("sound changes of a song", () => {
  beforeEach(() => store().replace([]));

  it("stay sorted by time, inside the track", () => {
    store().add(30, "amp", "lead", 100);
    store().add(10, "amp", "clean", 100);
    store().add(500, "amp", "crunch", 100);
    store().add(-3, "fx", "delay", 100);
    expect(places()).toEqual([
      [0, "fx", "delay"],
      [10, "amp", "clean"],
      [30, "amp", "lead"],
      [100, "amp", "crunch"],
    ]);
  });

  it("a change put where the destination already has one replaces it", () => {
    store().add(10, "amp", "clean", 100);
    store().add(10.01, "amp", "lead", 100);
    // Another destination at the same place keeps its own
    store().add(10, "fx", "delay", 100);
    expect(places()).toEqual([
      [10, "fx", "delay"],
      [10.01, "amp", "lead"],
    ]);
  });

  it("a change dragged onto another of its destination takes its place", () => {
    store().add(10, "amp", "clean", 100);
    store().add(40, "amp", "lead", 100);
    const lead = store().changes[1];
    store().move(lead?.id ?? "", 10, 100);
    expect(places()).toEqual([[10, "amp", "lead"]]);
  });

  it("changes sound, and goes", () => {
    store().add(10, "amp", "clean", 100);
    const id = store().changes[0]?.id ?? "";
    store().setSound(id, "crunch");
    expect(places()).toEqual([[10, "amp", "crunch"]]);
    store().remove(id);
    expect(places()).toEqual([]);
  });
});
