import { describe, expect, it } from "vitest";
import { dmarcPasses, dmarcPolicy, forgeryOutcome, gates, nextStep, RECORDED, spfForUnlisted } from "./forgery";

const ex = (d: string) => RECORDED.find((r) => r.domain === d)!;

describe("forgery test", () => {
  it("reads the SPF qualifier for an unlisted server", () => {
    expect(spfForUnlisted("v=spf1 -all")).toBe("fail");
    expect(spfForUnlisted("v=spf1 include:_spf.google.com ~all")).toBe("softfail");
    expect(spfForUnlisted("v=spf1 a mx")).toBe("neutral");
    expect(spfForUnlisted("v=spf1 +all")).toBe("pass");
  });
  it("parses DMARC policies and rejects malformed records", () => {
    expect(dmarcPolicy("v=DMARC1; p=Reject; pct=50")).toBe("reject");
    expect(dmarcPolicy("v=DMARC1; p=bogus")).toBeNull();
    expect(dmarcPolicy("p=reject")).toBeNull();
  });
  it("matches what the recorded scans showed", () => {
    expect(forgeryOutcome(ex("github.com").dmarc)).toBe("spam");
    expect(forgeryOutcome(ex("stripe.com").dmarc)).toBe("rejected");
    expect(spfForUnlisted(ex("github.com").spf)).toBe("softfail");
    expect(spfForUnlisted(ex("stripe.com").spf)).toBe("softfail");
    expect(forgeryOutcome("v=DMARC1; p=none")).toBe("inbox");
  });
  it("passes DMARC on aligned SPF or aligned DKIM, never on neither", () => {
    expect(dmarcPasses(true, false)).toBe(true);
    expect(dmarcPasses(false, true)).toBe(true);
    expect(dmarcPasses(false, false)).toBe(false);
  });
  it("walks the rollout ladder in order", () => {
    expect(nextStep("none")).toBe(1);
    expect(nextStep("quarantine")).toBe(2);
    expect(nextStep("reject")).toBe(-1);
  });
  it("stamps the checkpoints: forger fails all three, forwarded mail passes DMARC on DKIM alone", () => {
    expect(gates(ex("github.com"), "forger")).toEqual({ spf: "softfail", dkim: "none", dmarc: false, outcome: "spam" });
    expect(gates(ex("stripe.com"), "forger").outcome).toBe("rejected");
    expect(gates(ex("stripe.com"), "forwarded")).toEqual({ spf: "softfail", dkim: "pass", dmarc: true, outcome: "inbox" });
  });
});
