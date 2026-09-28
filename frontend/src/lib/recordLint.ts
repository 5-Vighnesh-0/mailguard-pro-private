// Browser-side SPF / DMARC record checks used by the Learn playground.

export type Lint = { ok: boolean; level: "ok" | "warn" | "fail"; msg: string };

export function lintSpf(rec: string): { lookups: number; findings: Lint[] } {
  const r = rec.trim().replace(/^"|"$/g, "");
  const terms = r.split(/\s+/).filter(Boolean);
  const findings: Lint[] = [];
  if (!/^v=spf1$/i.test(terms[0] ?? "")) findings.push({ ok: false, level: "fail", msg: "Record must start with v=spf1" });
  let lookups = 0;
  let allCount = 0;
  for (const t of terms.slice(1)) {
    const mech = t.replace(/^[+\-~?]/, "").split(/[:=/]/)[0].toLowerCase();
    if (["include", "a", "mx", "ptr", "exists", "redirect"].includes(mech)) lookups++;
    if (mech === "ptr") findings.push({ ok: false, level: "warn", msg: "ptr is deprecated (RFC 7208 § 5.5)" });
    if (mech === "all") {
      allCount++;
      if (t.startsWith("+") || t === "all") findings.push({ ok: false, level: "fail", msg: `${t} lets anyone send as your domain` });
      else if (t.startsWith("~")) findings.push({ ok: false, level: "warn", msg: "~all is SoftFail. Move to -all when ready." });
      else if (t.startsWith("?")) findings.push({ ok: false, level: "warn", msg: "?all is Neutral and gives no protection" });
      else findings.push({ ok: true, level: "ok", msg: "-all hard-fails unlisted senders" });
    }
    if (!["include", "a", "mx", "ptr", "exists", "redirect", "ip4", "ip6", "all", "exp", "v"].includes(mech)) findings.push({ ok: false, level: "fail", msg: `Unknown mechanism: ${t}` });
  }
  if (allCount === 0 && !terms.some((t) => t.startsWith("redirect="))) findings.push({ ok: false, level: "warn", msg: "No all mechanism. Unlisted senders get Neutral." });
  if (allCount > 1) findings.push({ ok: false, level: "fail", msg: "More than one all mechanism" });
  if (r.length > 255) findings.push({ ok: false, level: "warn", msg: `${r.length} chars: must be split into ≤255-byte strings` });
  if (lookups > 10) findings.push({ ok: false, level: "fail", msg: `${lookups} top-level lookups: exceeds the limit of 10` });
  return { lookups, findings };
}

export function lintDmarc(rec: string): { findings: Lint[] } {
  const r = rec.trim().replace(/^"|"$/g, "");
  const tags = Object.fromEntries(
    r
      .split(";")
      .map((s) => s.trim())
      .filter(Boolean)
      .map((kv) => {
        const [k, ...v] = kv.split("=");
        return [k.trim().toLowerCase(), v.join("=").trim()];
      }),
  );
  const f: Lint[] = [];
  if (!/^v=DMARC1/i.test(r)) f.push({ ok: false, level: "fail", msg: "Record must start with v=DMARC1" });
  const p = tags.p?.toLowerCase();
  if (!p) f.push({ ok: false, level: "fail", msg: "Missing required p= tag" });
  else if (!["none", "quarantine", "reject"].includes(p)) f.push({ ok: false, level: "fail", msg: `Invalid policy p=${p}` });
  else if (p === "reject") f.push({ ok: true, level: "ok", msg: "p=reject: spoofed mail is rejected" });
  else if (p === "quarantine") f.push({ ok: false, level: "warn", msg: "p=quarantine: move to reject when ready" });
  else f.push({ ok: false, level: "warn", msg: "p=none: monitoring only, nothing is blocked" });
  if (!tags.rua) f.push({ ok: false, level: "warn", msg: "No rua= address: you won't receive reports" });
  else f.push({ ok: true, level: "ok", msg: "Aggregate reporting enabled" });
  if (tags.pct && tags.pct !== "100") f.push({ ok: false, level: "warn", msg: `pct=${tags.pct}: policy applies to only part of your mail` });
  if (!tags.sp && p !== "reject") f.push({ ok: false, level: "warn", msg: "No sp=: subdomains inherit the weaker p=" });
  return { findings: f };
}
