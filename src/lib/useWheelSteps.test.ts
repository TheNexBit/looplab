import { describe, expect, it } from "vitest";
import { goesOnScrolling, WHEEL_GESTURE_MS } from "./useWheelSteps";

const tick = (at: number, stepped: boolean, scrolling: boolean) => ({ at, stepped, scrolling });

describe("the wheel over a value field", () => {
  it("keeps scrolling a list when the field slides under the pointer", () => {
    expect(goesOnScrolling(tick(1000, false, false), 1050)).toBe(true);
    // Still the same scroll, tick after tick, even over the field
    expect(goesOnScrolling(tick(1050, false, true), 1100)).toBe(true);
  });

  it("turns the field when the wheel starts over it, and keeps turning it", () => {
    expect(goesOnScrolling(tick(1000, false, false), 1000 + WHEEL_GESTURE_MS + 1)).toBe(false);
    expect(goesOnScrolling(tick(1000, true, false), 1050)).toBe(false);
  });
});
