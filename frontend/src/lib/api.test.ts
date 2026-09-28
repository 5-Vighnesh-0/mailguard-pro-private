import { describe, expect, it } from "vitest";
import { looksLikeDomain, normalizeDomain } from "./api";

describe("normalizeDomain", () => {
  it.each([
    ["https://www.Stripe.com/pricing?x=1", "stripe.com"],
    ["user@Example.org", "example.org"],
    ["example.com.", "example.com"],
    ["mail.example.co.uk:25", "mail.example.co.uk"],
    ["www.example", "www.example"], // don't strip www. when nothing is left
  ])("%s -> %s", (input, expected) => {
    expect(normalizeDomain(input)).toBe(expected);
  });
});

describe("looksLikeDomain", () => {
  it("accepts real domains and rejects junk", () => {
    expect(looksLikeDomain("example.com")).toBe(true);
    expect(looksLikeDomain("sub.example.co.uk")).toBe(true);
    expect(looksLikeDomain("not a domain")).toBe(false);
    expect(looksLikeDomain("localhost")).toBe(false);
    expect(looksLikeDomain("-bad.example.com")).toBe(false);
  });
});
