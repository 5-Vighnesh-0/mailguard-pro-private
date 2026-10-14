import { describe, expect, it } from "vitest";
import { pageTemplate } from "./usage";

describe("pageTemplate", () => {
  it("never keeps the domain or token in the path", () => {
    expect(pageTemplate("/results/stripe.com")).toBe("/results/:domain");
    expect(pageTemplate("/monitor/abc123")).toBe("/monitor/:token");
    expect(pageTemplate("/learn/spf")).toBe("/learn/:protocol");
  });
  it("keeps known pages and folds anything else into 404", () => {
    expect(pageTemplate("/")).toBe("/");
    expect(pageTemplate("/compare/")).toBe("/compare");
    expect(pageTemplate("/wp-admin")).toBe("404");
  });
});
