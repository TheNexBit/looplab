import { beforeEach, describe, expect, it } from "vitest";
import {
  forgetAllBut,
  readPrefs,
  readStored,
  startStorage,
  writeStored,
  saved as written,
} from "./storage";

const saved: [string, string | null][] = [];
beforeEach(() => {
  saved.length = 0;
  startStorage({ bad: "{not json", number: "300" }, (key, json) => void saved.push([key, json]));
});

describe("stored preferences", () => {
  it("round-trips JSON and fills missing fields from the defaults", () => {
    writeStored("p", { a: 2 });
    expect(readStored("p")).toEqual({ a: 2 });
    expect(readPrefs("p", { a: 1, b: true })).toEqual({ a: 2, b: true });
    expect(saved).toEqual([["p", '{"a":2}']]);
  });

  it("falls back on missing or damaged values", () => {
    expect(readStored("none")).toBeUndefined();
    expect(readPrefs("bad", { a: 1 })).toEqual({ a: 1 });
    expect(readPrefs("number", { a: 1 })).toEqual({ a: 1 });
  });

  it("sends only real changes to the library", async () => {
    writeStored("number", 300);
    writeStored("x", true);
    writeStored("x", true);
    writeStored("x", undefined);
    writeStored("x", undefined);
    await written();
    expect(saved).toEqual([
      ["x", "true"],
      ["x", null],
    ]);
  });

  it("quick changes of one preference reach the library in their order", async () => {
    // The library answers the first write late, as when its threads are busy
    const arrived: string[] = [];
    startStorage({}, (_key, json) => {
      const slow = arrived.length === 0 && json === "1";
      return new Promise<void>((done) =>
        setTimeout(
          () => {
            arrived.push(json ?? "null");
            done();
          },
          slow ? 20 : 0,
        ),
      );
    });
    writeStored("wheel", 1);
    writeStored("wheel", 2);
    writeStored("other", 9);
    await written();
    expect(arrived.filter((json) => json !== "9")).toEqual(["1", "2"]);
    expect(arrived).toContain("9");
  });

  it("a factory reset forgets every preference but those kept, in the library too", async () => {
    writeStored("looplab.settings", { a: 1 });
    writeStored("looplab.metronomeLibrary", [1]);
    saved.length = 0;
    await forgetAllBut(new Set(["looplab.metronomeLibrary"]));
    expect(readStored("looplab.settings")).toBeUndefined();
    expect(readStored("number")).toBeUndefined();
    expect(readStored("looplab.metronomeLibrary")).toEqual([1]);
    expect(saved).toContainEqual(["looplab.settings", null]);
    expect(saved).not.toContainEqual(["looplab.metronomeLibrary", null]);
  });
});
