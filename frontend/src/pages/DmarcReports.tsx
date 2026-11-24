import { AnimatePresence, motion } from "motion/react";
import { FileUp, Loader2, Lock, ShieldAlert, ShieldCheck, Zap } from "lucide-react";
import { useRef, useState, type DragEvent } from "react";
import { Link } from "react-router-dom";
import { Badge, Card, Reveal, RiseText } from "../components/ui";
import { api, ApiError } from "../lib/api";
import type { Tone } from "../lib/format";
import type { DmarcReportSource, DmarcReportSummary } from "../lib/types";
import { usePageTitle } from "../lib/usePageTitle";

const MAX_BYTES = 1024 * 1024; // the API's request limit; compressed reports are far smaller
const EASE = [0.16, 1, 0.3, 1] as const;

const SAMPLES = [
  { file: "dmarc-sample-not-ready.xml", label: "Load sample (not ready)" },
  { file: "dmarc-sample-ready.xml", label: "Load sample (ready)" },
];

const CLASS: Record<DmarcReportSource["classification"], { label: string; tone: Tone }> = {
  pass: { label: "Passing", tone: "pass" },
  misaligned: { label: "Misaligned", tone: "warn" },
  yours_unauthenticated: { label: "Yours, unauthenticated", tone: "warn" },
  unauthenticated: { label: "Unauthenticated", tone: "fail" },
};

const day = (unix: number | null) => (unix == null ? "?" : new Date(unix * 1000).toISOString().slice(0, 10));

export default function DmarcReports() {
  usePageTitle("DMARC reports");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [report, setReport] = useState<{ data: DmarcReportSummary; sample: boolean } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const upload = async (file: File, sample = false) => {
    if (!/\.(xml|gz|zip)$/i.test(file.name)) return setError("Upload a .xml, .xml.gz or .zip DMARC aggregate report.");
    if (file.size > MAX_BYTES) return setError("That file is larger than 1 MB. Upload the compressed .gz or .zip the provider sent.");
    setBusy(true);
    setError(null);
    try {
      setReport({ data: await api.dmarcReport(file), sample });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Analysis failed. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const loadSample = async (name: string) => {
    try {
      const res = await fetch(`/samples/${name}`);
      if (!res.ok) throw new Error();
      await upload(new File([await res.blob()], name, { type: "text/xml" }), true);
    } catch {
      setError("Couldn't load the sample report.");
    }
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files?.[0];
    if (f) upload(f);
  };

  return (
    <div className="mx-auto max-w-[1440px] min-[1920px]:max-w-[1680px] px-4 pt-10 sm:px-6 lg:px-12">
      <section className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <motion.span
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="inline-flex flex-wrap items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.04] px-3 py-1 label-tech text-violet-soft"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-violet" /> Not stored · RFC 7489 aggregate reports · p=reject readiness
          </motion.span>
          <h1 className="split-rise mt-5 font-display text-[40px] font-bold leading-[1.05] tracking-[-0.03em] sm:text-[52px]">
            <RiseText by="char" flip parts={[["Read your ", "text-hero"], ["DMARC reports", "text-gradient"]]} />
          </h1>
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.15 }} className="mt-4 space-y-3 text-[16px] leading-relaxed text-ink-muted">
            <p>
              Mailbox providers send aggregate (rua) reports: daily XML files listing every server that sent mail as your domain, and whether it passed SPF,
              DKIM and DMARC. DNS can't tell you which senders are yours. These reports can, so they decide when it's safe to move to p=reject.
            </p>
            <p>
              To get them, add <code className="font-mono text-violet-soft">rua=mailto:dmarc@yourdomain.com</code> to your DMARC record.{" "}
              <Link to="/" className="text-violet-soft underline-offset-4 hover:underline">
                Scan your domain
              </Link>{" "}
              and the record generator writes one for you.
            </p>
          </motion.div>
        </div>
        <div className="flex flex-wrap gap-2">
          {SAMPLES.map((s) => (
            <button key={s.file} className="btn btn-glass h-10 px-4 text-[13px]" disabled={busy} onClick={() => loadSample(s.file)}>
              <Zap className="h-4 w-4 text-pink-soft" /> {s.label}
            </button>
          ))}
        </div>
      </section>

      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.15, ease: EASE }}>
        <Card className="mt-8 p-4 sm:p-8">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            disabled={busy}
            className={`flex w-full flex-col items-center justify-center gap-3 rounded-xl border border-dashed bg-white/[0.02] px-4 py-12 text-[14px] text-ink-muted transition-colors hover:border-violet/40 hover:text-white ${
              dragging ? "border-violet shadow-[0_0_0_2px_#6c63ff]" : "border-white/10"
            }`}
          >
            {busy ? <Loader2 className="h-6 w-6 animate-spin text-violet-soft" /> : <FileUp className="h-6 w-6 text-violet-soft" />}
            <span>
              {busy ? "Analyzing report…" : <>Drop a <code className="font-mono text-violet-soft">.xml</code>, <code className="font-mono text-violet-soft">.xml.gz</code> or <code className="font-mono text-violet-soft">.zip</code> report here, or click to browse</>}
            </span>
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".xml,.gz,.zip"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) upload(f);
              e.target.value = "";
            }}
          />
          {error && (
            <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} role="alert" className="mt-3 text-[13px] text-fail-ink">
              {error}
            </motion.p>
          )}
          <p className="mt-3 flex items-center gap-1.5 font-mono text-[11px] text-ink-dim">
            <Lock className="h-3.5 w-3.5" /> Files are analysed in memory and discarded, not stored.
          </p>
        </Card>
      </motion.div>

      <AnimatePresence mode="wait">{report && <ReportView key={report.data.metadata.report_id ?? ""} data={report.data} sample={report.sample} />}</AnimatePresence>
    </div>
  );
}

function ReportView({ data, sample }: { data: DmarcReportSummary; sample: boolean }) {
  const { metadata: m, policy: p, readiness: r } = data;
  const stats = [
    { label: "Messages", value: data.total_messages.toLocaleString() },
    { label: "DMARC pass rate", value: `${data.dmarc_pass_rate}%` },
    { label: "Sources", value: data.sources.length },
    { label: "Failing sources", value: data.failing_sources },
  ];
  const n = r.blocked.length;
  return (
    <motion.section initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.5, ease: EASE }} className="mt-8 space-y-6">
      <Card className="p-6 sm:p-7">
        <div className="flex flex-wrap items-center gap-2">
          {sample && <Badge tone="pink">Synthetic sample</Badge>}
          <Badge tone="violet" keepCase>
            p={p.p ?? "?"}
            {p.pct != null && p.pct !== 100 ? ` pct=${p.pct}` : ""}
          </Badge>
        </div>
        <dl className="mt-4 grid gap-4 text-[14px] sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["Reported by", m.org_name ?? "Unknown provider"],
            ["Period (UTC)", `${day(m.begin)} to ${day(m.end)}`],
            ["Domain", p.domain ?? "?"],
            ["Alignment", `SPF ${p.aspf === "s" ? "strict" : "relaxed"} · DKIM ${p.adkim === "s" ? "strict" : "relaxed"}`],
          ].map(([k, v]) => (
            <div key={k}>
              <dt className="label-tech text-ink-dim">{k}</dt>
              <dd className="mt-1 text-white">{v}</dd>
            </div>
          ))}
        </dl>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((s, i) => (
          <Reveal key={s.label} delay={i * 0.05}>
            <Card className="p-5">
              <p className="label-tech text-ink-dim">{s.label}</p>
              <p className="mt-2 font-display text-[32px] font-bold text-white">{s.value}</p>
            </Card>
          </Reveal>
        ))}
      </div>

      <Card className={`p-6 sm:p-8 ${r.ready ? "border-pass/30" : "border-warn/30"}`}>
        <div className="flex items-start gap-4">
          <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-2xl ${r.ready ? "bg-pass/15 text-pass" : "bg-warn/15 text-warn"}`}>
            {r.ready ? <ShieldCheck className="h-6 w-6" /> : <ShieldAlert className="h-6 w-6" />}
          </span>
          <div>
            <h2 className="font-display text-[24px] font-bold text-white sm:text-[28px]">
              {r.ready ? "Ready for p=reject in this report" : `Not ready: ${n} legitimate source${n === 1 ? "" : "s"} would be blocked`}
            </h2>
            <p className="mt-2 max-w-3xl text-[14.5px] leading-relaxed text-ink-muted">{r.summary}</p>
            {r.spoofing_stopped.length > 0 && (
              <p className="mt-2 text-[13.5px] text-ink-muted">
                p=reject would stop {r.spoofing_stopped.length} unauthenticated source{r.spoofing_stopped.length === 1 ? "" : "s"}: {r.spoofing_stopped.join(", ")}.
              </p>
            )}
          </div>
        </div>
      </Card>

      <Card className="p-4 sm:p-7">
        <h2 className="font-display text-[17px] font-semibold text-white">Sending sources</h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-[13.5px]">
            <caption className="sr-only">Every server that sent mail as {p.domain} in this report, busiest first</caption>
            <thead>
              <tr className="border-b border-white/[0.06] label-tech text-ink-dim">
                {["Source IP", "Messages", "Aligned SPF", "Aligned DKIM", "DMARC", "Classification"].map((h) => (
                  <th key={h} scope="col" className="px-3 py-2 font-normal">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.sources.map((s) => {
                const c = CLASS[s.classification];
                const passing = [...s.auth_results.spf.map((a) => ({ ...a, kind: "SPF" })), ...s.auth_results.dkim.map((a) => ({ ...a, kind: "DKIM" }))].filter((a) => a.result === "pass");
                return (
                  <tr key={s.source_ip} className="border-b border-white/[0.04] align-top">
                    <th scope="row" className="px-3 py-3 font-mono font-normal text-white">
                      {s.source_ip}
                      {passing.length > 0 && <div className="mt-1 text-[11px] text-ink-dim">{passing.map((a) => `${a.kind} pass: ${a.domain}`).join(" · ")}</div>}
                    </th>
                    <td className="px-3 py-3 font-mono text-white">{s.count.toLocaleString()}</td>
                    <td className="px-3 py-3 font-mono text-ink-muted">{s.spf_aligned_pass.toLocaleString()}</td>
                    <td className="px-3 py-3 font-mono text-ink-muted">{s.dkim_aligned_pass.toLocaleString()}</td>
                    <td className="px-3 py-3 font-mono">
                      <span className="text-pass">{s.dmarc_pass.toLocaleString()} pass</span>
                      {s.dmarc_fail > 0 && <span className="block text-fail-ink">{s.dmarc_fail.toLocaleString()} fail</span>}
                    </td>
                    <td className="max-w-[380px] px-3 py-3">
                      <Badge tone={c.tone}>{c.label}</Badge>
                      <p className="mt-2 text-[12.5px] leading-relaxed text-ink-muted">{s.explanation}</p>
                      {s.fix && <p className="mt-1.5 text-[12.5px] leading-relaxed text-white">Fix: {s.fix}</p>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </motion.section>
  );
}
