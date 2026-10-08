import { describe, expect, it } from "vitest";
import { sanitizeOrder } from "./sectionOrder";

const D = ["a", "b", "c"];

describe("sanitizeOrder", () => {
  it("keeps a valid saved order", () => expect(sanitizeOrder(["c", "a", "b"], D)).toEqual(["c", "a", "b"]));
  it("drops unknown and duplicate ids, appends missing ones", () => expect(sanitizeOrder(["x", "b", "b"], D)).toEqual(["b", "a", "c"]));
  it("falls back to defaults for junk", () => expect(sanitizeOrder({ nope: 1 }, D)).toEqual(D));
});
