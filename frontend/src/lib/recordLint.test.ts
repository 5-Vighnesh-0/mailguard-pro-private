import { describe, expect, it } from "vitest";
import { lintDmarc, lintSpf } from "./recordLint";

describe("lintSpf", () => {
  it("accepts a strict record", () => {
    const r = lintSpf("v=spf1 include:_spf.google.com ip4:192.0.2.0/24 -all");
    expect(r.lookups).toBe(1);
    expect(r.findings.filter((f) => f.level === "fail")).toHaveLength(0);
  });
  it("flags +all and bare all", () => {
    expect(lintSpf("v=spf1 +all").findings.some((f) => f.level === "fail")).toBe(true);
    expect(lintSpf("v=spf1 all").findings.some((f) => f.msg.includes("anyone"))).toBe(true);
  });
  it("counts lookups and flags more than 10", () => {
    const rec = "v=spf1 " + Array.from({ length: 11 }, (_, i) => `include:s${i}.example`).join(" ") + " -all";
    const r = lintSpf(rec);
    expect(r.lookups).toBe(11);
    expect(r.findings.some((f) => f.msg.includes("exceeds the limit"))).toBe(true);
  });
  it("requires the v=spf1 prefix", () => {
    expect(lintSpf("include:x.example -all").findings[0].level).toBe("fail");
  });
});

describe("lintDmarc", () => {
  it("passes an enforced record with reporting", () => {
    const r = lintDmarc("v=DMARC1; p=reject; rua=mailto:d@example.com");
    expect(r.findings.filter((f) => f.level !== "ok")).toHaveLength(0);
  });
  it("warns on p=none and missing rua", () => {
    const msgs = lintDmarc("v=DMARC1; p=none").findings.map((f) => f.msg).join(" ");
    expect(msgs).toContain("monitoring only");
    expect(msgs).toContain("No rua=");
  });
  it("rejects a record without p=", () => {
    expect(lintDmarc("v=DMARC1; rua=mailto:d@example.com").findings.some((f) => f.msg.includes("Missing required p="))).toBe(true);
  });
});
