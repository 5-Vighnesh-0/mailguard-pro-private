import { describe, expect, it } from "vitest";
import { guideFor, nameFieldValue } from "./dnsHosts";

describe("nameFieldValue", () => {
  const cf = guideFor("cloudflare");
  it("strips the zone so the provider can add it back", () => {
    expect(nameFieldValue("_dmarc.example.com", "example.com", "example.com", cf)).toBe("_dmarc");
    expect(nameFieldValue("selector1._domainkey.example.co.uk.", "example.co.uk", "example.co.uk", cf)).toBe("selector1._domainkey");
  });
  it("writes the root the way each host expects", () => {
    expect(nameFieldValue("@", "example.com", "example.com", cf)).toBe("@");
    expect(nameFieldValue("@", "example.com", "example.com", guideFor("route53"))).toBe("(leave empty)");
  });
  it("treats @ on a subdomain scan as that subdomain", () => {
    expect(nameFieldValue("@", "mail.example.com", "example.com", cf)).toBe("mail");
    expect(nameFieldValue("_dmarc.mail.example.com", "mail.example.com", "example.com", cf)).toBe("_dmarc.mail");
  });
  it("falls back to generic steps for unknown hosts", () => {
    expect(guideFor(undefined).steps.length).toBeGreaterThan(2);
    expect(guideFor("nope")).toEqual(guideFor(undefined));
  });
});
