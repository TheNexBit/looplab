import { describe, expect, it } from "vitest";
import { splitEnd } from "./KeepEnd";

describe("splitEnd", () => {
  it("keeps the last word whole", () => {
    expect(splitEnd("Ambient Pop Lick 04")).toEqual(["Ambient Pop Lick", " 04"]);
  });

  it("keeps the ending of a long name without spaces", () => {
    expect(splitEnd("AmbientPopLick04.mp4")).toEqual(["AmbientPopLick", "04.mp4"]);
  });

  it("does not split a short name", () => {
    expect(splitEnd("lezione")).toEqual(["lezione", ""]);
    expect(splitEnd("prova.wav")).toEqual(["prova.wav", ""]);
    expect(splitEnd("A 04")).toEqual(["A 04", ""]);
  });
});
