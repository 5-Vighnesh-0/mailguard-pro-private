import { motion } from "motion/react";
import { CheckCircle2, ExternalLink, Loader2, MapPin, RefreshCw, Sparkles, XCircle } from "lucide-react";
import { useState } from "react";
import { guideFor, nameFieldValue } from "../../data/dnsHosts";
import { api, ApiError } from "../../lib/api";
import type { GeneratedRecord, ScanReport } from "../../lib/types";
import { Badge, Card, CopyButton, Reveal, SplitReveal, pillSpring } from "../ui";

/** How the record looks in a BIND zone file (long TXT split into quoted strings). */
function zoneLine(r: GeneratedRecord, domain: string) {
  const host = r.host === "@" ? `${domain}.` : `${r.host}.`;
  return `${host} 3600 IN TXT ${r.strings.map((s) => `"${s.replace(/"/g, '\\"')}"`).join(" ")}`;
}

/** Providers reformat TXT values (spacing, case, a trailing ;), so compare a canonical form */
const canon = (v: string) => v.replace(/^"|"$/g, "").replace(/\s+/g, "").replace(/;$/, "").toLowerCase();

/** "Fixed ✓": ask the domain's own DNS server whether the suggested record is now published */
function CheckLive({ record, domain }: { record: GeneratedRecord; domain: string }) {
  const [state, setState] = useState<{ busy: boolean; live?: boolean; seenBy?: number; of?: number; current?: string; error?: string }>({ busy: false });
  if (record.id !== "spf" && record.id !== "dmarc") return null;
  // An inherited DMARC record lives at the policy domain, not the scanned one
  const target = record.id === "dmarc" ? record.host.replace(/^_dmarc\./, "") : domain;
  const check = async () => {
    setState({ busy: true });
    try {
      const r = await api.propagation(target, record.id);
      const want = canon(record.value);
      const live = r.authoritative.answers.some((a) => canon(a) === want);
      const seen = r.resolvers.filter((x) => x.answers.some((a) => canon(a) === want)).length;
      setState({ busy: false, live, seenBy: seen, of: r.resolvers.length, current: r.authoritative.answers[0] });
    } catch (e) {
      setState({ busy: false, error: e instanceof ApiError ? e.message : "Check failed. Try again in a moment." });
    }
  };
  return (
    <div className="mt-3 border-t border-white/[0.06] pt-3">
      <button type="button" onClick={check} disabled={state.busy} className="btn btn-secondary h-8 px-3 text-[12px]">
        {state.busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />} Check if it's live
      </button>
      <p role="status" className="mt-2 text-[12.5px] leading-relaxed">
        {state.error && <span className="text-fail-ink">{state.error}</span>}
        {state.live === true && (
          <span className="flex items-start gap-1.5 text-pass">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> Fixed: your DNS server publishes it. {state.seenBy} of {state.of} public resolvers see it already; the rest update within the record's TTL. Rescan to update your score.
          </span>
        )}
        {state.live === false && (
          <span className="flex items-start gap-1.5 text-ink-muted">
            <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-warn-ink" />
            <span>Not live yet. {state.current ? <>Your DNS server still answers <code className="break-all font-mono text-[11.5px]">{state.current.length > 120 ? `${state.current.slice(0, 120)}…` : state.current}</code>.</> : "Your DNS server has no such record yet."} Some hosts take a few minutes; check again.</span>
          </span>
        )}
      </p>
    </div>
  );
}

/** "Your DNS is at Cloudflare": the host's own steps for publishing, and a link to its DNS page */
function HostGuide({ dnsHost }: { dnsHost: NonNullable<ScanReport["dns_host"]> }) {
  const host = dnsHost.host;
  const guide = guideFor(host?.id);
  return (
    <Card className="mb-4 rounded-2xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-[14px] text-white">
          <MapPin className="h-4 w-4 text-violet-soft" />
          {host ? <>DNS for <span className="font-mono">{dnsHost.zone}</span> is hosted at <strong>{host.name}</strong></> : <>Where to publish these records</>}
        </p>
        {host && (
          <a href={host.dns_url} target="_blank" rel="noreferrer" className="btn btn-secondary h-9 px-3 text-[12.5px]">
            Open {host.name} <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )}
      </div>
      <ol className="mt-3 flex list-decimal flex-col gap-1.5 pl-5 text-[13px] leading-relaxed text-ink-muted marker:text-ink-dim">
        {guide.steps.map((s) => <li key={s}>{s}</li>)}
      </ol>
      {!host && dnsHost.nameservers.length > 0 && (
        <p className="mt-3 break-all font-mono text-[11.5px] text-ink-dim">Nameservers: {dnsHost.nameservers.join(", ")}</p>
      )}
    </Card>
  );
}

export default function SuggestedRecords({ records, domain, dnsHost }: { records: GeneratedRecord[]; domain: string; dnsHost?: ScanReport["dns_host"] }) {
  const [format, setFormat] = useState<"value" | "zone">("value");
  if (!records.length) return null;
  const guide = guideFor(dnsHost?.host?.id);

  return (
    <section className="mt-14">
      <Reveal>
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-3 font-display text-[28px] font-semibold tracking-tight text-white">
              <Sparkles className="h-6 w-6 text-pink-soft" />
              <SplitReveal text="Suggested records" />
            </h2>
            <p className="mt-1 max-w-2xl text-[14px] text-ink-muted">
              Built from what {domain} publishes today. Review before publishing: nothing is changed automatically, and DKIM keys must be created by your mail provider.
            </p>
          </div>
          <div className="flex rounded-xl border border-white/[0.06] bg-black/30 p-1">
            {(
              [
                ["value", "DNS panel value"],
                ["zone", "Zone file"],
              ] as const
            ).map(([k, label]) => (
              <button key={k} onClick={() => setFormat(k)} className={`press relative rounded-lg px-3 py-1.5 text-[12.5px] font-medium ${format === k ? "text-white" : "text-ink-muted hover:text-white"}`}>
                {format === k && <motion.span layoutId="rec-format" className="seg-pill absolute inset-0 rounded-lg" transition={pillSpring} />}
                <span className="relative">{label}</span>
              </button>
            ))}
          </div>
        </div>
      </Reveal>

      {dnsHost && <HostGuide dnsHost={dnsHost} />}

      <div className="grid gap-4 lg:grid-cols-2">
        {records.map((r, i) => {
          const text = format === "value" ? r.value : zoneLine(r, domain);
          return (
            <Reveal key={r.id} delay={Math.min(i, 3) * 0.05} from="scale">
              <Card hover className="flex h-full flex-col rounded-2xl p-5 print:break-inside-avoid">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="flex items-center gap-2 font-display text-[16px] font-semibold text-white">
                    {r.title}
                  </h3>
                  <div className="flex gap-1.5">
                    {typeof r.lookups === "number" && <Badge tone={r.lookups <= 8 ? "pass" : "warn"}>{r.lookups}/10 lookups</Badge>}
                    <Badge tone={r.status === "new" ? "violet" : r.status === "manual" ? "warn" : "info"}>{r.status === "new" ? "add" : r.status}</Badge>
                  </div>
                </div>
                <div className="mt-3 flex items-center gap-2 text-[12px]">
                  <span className="label-tech text-ink-dim">{r.type} host</span>
                  <code className="min-w-0 break-all font-mono text-sky-soft">{r.host}</code>
                </div>
                {dnsHost && (
                  <div className="mt-1.5 flex items-center gap-2 text-[12px]">
                    <span className="label-tech text-ink-dim">{guide.nameField} box</span>
                    <code className="min-w-0 break-all font-mono text-white">{nameFieldValue(r.host, domain, dnsHost.zone, guide)}</code>
                  </div>
                )}
                <div className="relative mt-3">
                  <pre className="code-shell scrollbar-thin max-h-56 overflow-auto whitespace-pre-wrap break-all p-3 pr-10 font-mono text-[12px] leading-5 text-pass" data-lenis-prevent>
                    {text}
                  </pre>
                  <CopyButton text={text} label="" toast={`${r.title} copied`} className="absolute right-1.5 top-1.5 !px-1.5" />
                </div>
                {r.current && (
                  <p className="mt-2 break-all font-mono text-[11px] text-ink-dim">
                    <span className="text-ink-dim/80">Current: </span>
                    {r.current.length > 160 ? `${r.current.slice(0, 160)}…` : r.current}
                  </p>
                )}
                <ul className="mt-3 flex flex-1 flex-col gap-1.5">
                  {r.notes.map((n) => (
                    <li key={n} className="flex gap-2 text-[12.5px] leading-relaxed text-ink-muted">
                      <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-violet-soft" />
                      {n}
                    </li>
                  ))}
                </ul>
                <CheckLive record={r} domain={domain} />
              </Card>
            </Reveal>
          );
        })}
      </div>
    </section>
  );
}
