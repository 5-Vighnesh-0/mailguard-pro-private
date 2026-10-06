import { AnimatePresence, motion, Reorder, useDragControls, useReducedMotion } from "motion/react";
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  Check,
  ChevronDown,
  Download,
  GitCompareArrows,
  Hourglass,
  Info,
  Lock,
  RefreshCw,
  Route,
  Share2,
  ShieldCheck,
  GripHorizontal,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import LookupTree from "../components/results/LookupTree";
import MonitorDialog from "../components/results/MonitorDialog";
import Propagation from "../components/results/Propagation";
import SuggestedRecords from "../components/results/SuggestedRecords";
import { useSectionOrder } from "../lib/sectionOrder";
import { Badge, Bar, Card, CopyButton, ErrorPanel, Reveal, RiseText, ScoreRing, ScrambleNumber, SplitReveal, Tilt, useToast } from "../components/ui";
import {
  copyText,
  dmarcTone,
  downloadFile,
  gradeTone,
  postureLabel,
  scoreTone,
  severityTone,
  timeAgo,
  toCsv,
  toneText,
  type Tone,
} from "../lib/format";
import type { ComponentKey, Recommendation, ScanReport, Severity } from "../lib/types";
import { scrollToY, useLenis } from "../components/SmoothScroll";
import { usePageTitle } from "../lib/usePageTitle";
import { useScan } from "../lib/useScan";

const EASE = [0.16, 1, 0.3, 1] as const;

const LAYERS: { key: ComponentKey; name: string; desc: string }[] = [
  { key: "spf", name: "SPF", desc: "Sender Policy Framework" },
  { key: "dkim", name: "DKIM", desc: "Cryptographic signatures" },
  { key: "dmarc", name: "DMARC", desc: "Policy & reporting" },
  { key: "mx", name: "MX", desc: "Mail exchangers" },
  { key: "dnssec", name: "DNSSEC", desc: "Signed DNS zone" },
  { key: "tlsrpt", name: "TLS-RPT", desc: "SMTP TLS reporting" },
  { key: "bimi", name: "BIMI", desc: "Brand indicators" },
  { key: "mtasts", name: "MTA-STS / DANE", desc: "Enforced TLS for inbound mail" },
];

const SCAN_STEPS = ["SPF", "DKIM", "DMARC", "MX", "DNSSEC", "TLS-RPT", "BIMI", "MTA-STS", "DANE", "Reverse DNS (PTR)", "Blocklists"];

/* ------------------------------------------------------------------ */
/* Loading                                                            */
/* ------------------------------------------------------------------ */

function Scanning({ domain }: { domain: string }) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setStep((s) => Math.min(s + 1, SCAN_STEPS.length - 1)), 260);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="mx-auto max-w-2xl py-16">
      <Card className="relative overflow-hidden p-8 sm:p-10">
        <motion.div
          className="pointer-events-none absolute inset-x-0 h-24 bg-gradient-to-b from-transparent via-violet/15 to-transparent"
          animate={{ y: ["-30%", "420%"] }}
          transition={{ duration: 2.2, repeat: Infinity, ease: "linear" }}
        />
        <div className="relative text-center">
          <div className="mx-auto mb-6 grid h-16 w-16 place-items-center rounded-2xl border border-violet/30 bg-violet/10">
            <RefreshCw className="h-7 w-7 animate-spin text-violet-soft [animation-duration:2s]" />
          </div>
          <p className="label-tech text-ink-dim">Querying authoritative DNS</p>
          <h1 className="mt-2 break-all font-mono text-2xl text-white sm:text-3xl">
            <RiseText text={domain} by="char" />
          </h1>
        </div>
        <ul className="relative mt-8 grid grid-cols-1 gap-2 sm:grid-cols-3">
          {SCAN_STEPS.map((s, i) => {
            const done = i < step;
            const active = i === step;
            return (
              <li
                key={s}
                className={`flex items-center gap-2 rounded-lg border px-3 py-2 font-mono text-[12px] transition-colors duration-300 ${
                  done ? "border-pass/20 bg-pass/[0.06] text-pass" : active ? "border-violet/40 bg-violet/10 text-violet-soft" : "border-white/[0.05] text-ink-dim"
                }`}
              >
                {done ? <Check className="h-3.5 w-3.5" /> : <span className={`h-1.5 w-1.5 rounded-full ${active ? "animate-pulse bg-violet-soft" : "bg-white/20"}`} />}
                {s}
              </li>
            );
          })}
        </ul>
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Header                                                             */
/* ------------------------------------------------------------------ */

function exportCsv(r: ScanReport) {
  const rows = [
    ["priority", "severity", "source", "issue", "description", "fix", "effort"],
    ...r.recommendations.map((x) => [x.priority, x.severity, x.source, x.issue_type, x.description, x.fix, x.effort]),
  ];
  downloadFile(`mailguard-${r.domain}-fixes.csv`, toCsv(rows), "text/csv");
}

function ExportMenu({ report }: { report: ScanReport }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [open]);
  return (
    <div className="relative" ref={ref}>
      <button className="btn btn-primary h-10 px-4 text-[13px]" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-haspopup="menu">
        <Download className="h-4 w-4" /> Export <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18 }}
            className="glass-overlay absolute right-0 z-30 mt-2 w-52 overflow-hidden rounded-xl p-1"
          >
            <button
              role="menuitem"
              className="w-full rounded-lg px-3 py-2 text-left text-[13px] text-ink hover:bg-white/[0.07]"
              onClick={() => {
                downloadFile(`mailguard-${report.domain}.json`, JSON.stringify(report, null, 2));
                setOpen(false);
              }}
            >
              Full report (JSON)
            </button>
            <button
              role="menuitem"
              className="w-full rounded-lg px-3 py-2 text-left text-[13px] text-ink hover:bg-white/[0.07]"
              onClick={() => {
                exportCsv(report);
                setOpen(false);
              }}
            >
              Fix list (CSV)
            </button>
            <button
              role="menuitem"
              className="w-full rounded-lg px-3 py-2 text-left text-[13px] text-ink hover:bg-white/[0.07]"
              onClick={() => {
                setOpen(false);
                // Sections that load data on demand (Live DNS) fetch everything first; never wait over 10s
                const waitFor: Promise<unknown>[] = [];
                window.dispatchEvent(new CustomEvent("mg:print-request", { detail: { waitFor } }));
                Promise.race([Promise.allSettled(waitFor), new Promise((r) => setTimeout(r, 10_000))]).then(() => setTimeout(() => window.print(), 50));
              }}
            >
              PDF report (print)
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

const scannedOn = (r: ScanReport) =>
  `${new Date(r.scanned_at * 1000).toLocaleString()} via ${r.resolver?.mode === "public" ? r.resolver.providers.join(", ") || "public resolvers" : "the server's DNS resolver"}`;

/** PDF report page 1 (print only): what this is, when it was taken, and what matters most. */
function PrintSummary({ report }: { report: ScanReport }) {
  const o = report.overall;
  const posture = postureLabel(o.grade);
  const sev = report.severity_counts;
  const top = report.recommendations.slice(0, 3);
  return (
    <div className="hidden print:block print:break-after-page">
      <p className="label-tech">MailGuard Pro · Email authentication report</p>
      <p className="mt-2 font-display text-[28px] font-bold">
        {report.domain} · {o.overall_score}/100 ({o.grade})
      </p>
      <p className="text-[12px]">Scanned {scannedOn(report)}</p>

      <h2 className="mt-10 font-display text-[20px] font-semibold">Executive summary</h2>
      <p className="mt-2 text-[14px] leading-relaxed">
        <b>{posture.label}.</b> {posture.blurb}
      </p>
      <p className="mt-2 text-[13px]">
        {sev.critical} critical · {sev.high} high · {sev.medium} medium · {sev.low} low-severity issues in the 11 checks.
      </p>
      {o.caps.length > 0 && (
        <p className="mt-2 text-[13px]">
          The grade is capped at {Math.min(...o.caps.map((c) => c.max))}: {o.caps.map((c) => c.reason).join(" ")}
        </p>
      )}

      <h3 className="mt-8 label-tech">Top risks</h3>
      {top.length ? (
        <ol data-testid="print-top-risks" className="mt-2 list-decimal space-y-2 pl-5 text-[13.5px]">
          {top.map((r, i) => (
            <li key={i}>
              {r.description} <span className="text-ink-dim">({r.severity}, {r.effort} to fix)</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-2 text-[13.5px]">No issues found. This domain passes every check MailGuard runs.</p>
      )}
      <p className="mt-8 text-[12px] text-ink-dim">
        The pages that follow cover the score breakdown, every fix with the exact DNS record to publish, a DMARC rollout plan, suggested records,
        protocol-by-protocol detail, and how the score is calculated.
      </p>
    </div>
  );
}

/** PDF report appendix (print only): how to read the score. */
function PrintAppendix({ report }: { report: ScanReport }) {
  const o = report.overall;
  return (
    <section className="hidden print:block print:break-before-page">
      <h2 className="font-display text-[22px] font-semibold">How the score works</h2>
      <p className="mt-2 text-[13px] leading-relaxed">
        Each check earns points up to its weight. A check that couldn't be completed is left out and its weight is shared across the others, so a
        network error never lowers the grade. Some serious gaps cap the grade whatever the points add up to.
      </p>
      <table className="mt-4 w-full text-left text-[12.5px]">
        <thead>
          <tr className="label-tech">
            <th className="py-1">Check</th>
            <th className="py-1">Points</th>
          </tr>
        </thead>
        <tbody>
          {Object.entries(o.components).map(([k, c]) => (
            <tr key={k} className="border-t border-white/[0.08]">
              <td className="py-1 font-mono uppercase">{k}</td>
              <td className="py-1 font-mono">
                {c.score} / {c.max_score}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-4 text-[13px]">Grades: A 90–100 · B 80–89 · C 70–79 · D 60–69 · F below 60</p>
      {o.caps.length > 0 && (
        <ul className="mt-2 list-disc pl-5 text-[13px]">
          {o.caps.map((c) => (
            <li key={c.id}>
              Capped at {c.max}: {c.reason}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-6 text-[12px]">
        Generated from public DNS on {scannedOn(report)}. DNS changes after this date aren't reflected. MailGuard reads public records only; it has no
        access to mailboxes or mail flow.
      </p>
    </section>
  );
}

function Header({ report, onRescan, rescanning }: { report: ScanReport; onRescan: () => void; rescanning: boolean }) {
  const push = useToast();
  const [monitorOpen, setMonitorOpen] = useState(false);
  return (
    // relative z-20: the glass header is its own stacking context, so without a z-index the
    // cards below paint over its Export dropdown
    <Card className="relative z-20 flex flex-col gap-5 p-4 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <div className="flex min-w-0 items-center gap-3 rounded-xl border border-white/[0.08] bg-black/30 px-4 py-2.5">
          <ShieldCheck className="h-5 w-5 shrink-0 text-violet-soft" />
          <h1 className="truncate font-mono text-xl text-white sm:text-[28px]">
            <RiseText text={report.domain} by="char" />
          </h1>
        </div>
        <Badge tone="pink" dot>
          Public DNS audit
        </Badge>
        <Badge tone="info" dot>
          {report.cached ? `Scanned ${timeAgo(report.scanned_at)}` : `Analyzed in ${report.analysis_time}s`}
        </Badge>
        {report.resolver?.mode === "public" && (
          <Badge tone="violet" dot>
            via {report.resolver.providers[0]}
          </Badge>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <button className="btn btn-glass h-10 px-4 text-[13px]" onClick={onRescan} disabled={rescanning}>
          <RefreshCw className={`h-4 w-4 ${rescanning ? "animate-spin" : ""}`} /> {rescanning ? "Rescanning…" : "Rescan"}
        </button>
        <button className="btn btn-glass h-10 px-4 text-[13px]" onClick={() => setMonitorOpen(true)}>
          <BellRing className="h-4 w-4 text-violet-soft" /> Monitor
        </button>
        <MonitorDialog domain={report.domain} open={monitorOpen} onClose={() => setMonitorOpen(false)} />
        <Link to={`/compare?d=${encodeURIComponent(report.domain)}`} className="btn btn-glass h-10 px-4 text-[13px]">
          <GitCompareArrows className="h-4 w-4" /> Compare
        </Link>
        <button
          className="btn btn-glass h-10 px-4 text-[13px]"
          onClick={async () => {
            const url = `${window.location.origin}/results/${report.domain}`;
            if (navigator.share) {
              try {
                await navigator.share({ title: `MailGuard report for ${report.domain}`, url });
                return;
              } catch {
                /* cancelled; fall back to copy */
              }
            }
            if (await copyText(url)) push("Report link copied");
          }}
        >
          <Share2 className="h-4 w-4" /> Share
        </button>
        <ExportMenu report={report} />
      </div>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Score + breakdown                                                  */
/* ------------------------------------------------------------------ */

function ScorePanel({ report }: { report: ScanReport }) {
  const { overall_score, grade } = report.overall;
  const tone = gradeTone(grade);
  const posture = postureLabel(grade);
  const spf = report.results.spf.analysis;
  const dmarc = report.results.dmarc;
  const lookups = spf.lookup_count ?? 0;
  const limit = spf.lookup_limit ?? 10;

  return (
    // print:block: Chromium won't split a stretched flex column across pages, so on paper this
    // card jumped to page 2 and left page 1 blank
    <Card className="flex h-full flex-col p-6 sm:p-9 print:block">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="label-tech text-ink-dim">Overall domain score</p>
          <h2 className="mt-1.5 font-display text-xl font-semibold text-white">Email protection score</h2>
        </div>
        <Badge tone="pink">Grade {grade}</Badge>
      </div>

      <div className="my-8 flex justify-center">
        <ScoreRing score={overall_score} tone={tone} size={216}>
          <div>
            <div className="flex items-baseline justify-center">
              <ScrambleNumber value={overall_score} duration={1.2} className="font-display text-6xl font-bold tracking-tight text-white" />
              <span className="ml-1 font-mono text-sm text-ink-dim">/100</span>
            </div>
            <div className={`font-mono text-2xl font-bold ${toneText[tone]}`}>{grade}</div>
          </div>
        </ScoreRing>
      </div>

      <div className="text-center">
        <Badge tone={tone} dot className="!h-7 !px-3 !text-[12px] !normal-case !tracking-normal !font-sans">
          {posture.label}
        </Badge>
        <p className="mx-auto mt-3 max-w-sm text-[13px] leading-relaxed text-ink-muted">{posture.blurb}</p>
      </div>

      {report.overall.incomplete && (
        <div className="mt-5 rounded-xl border border-sky/30 bg-sky/[0.07] px-4 py-3 text-[12.5px] leading-relaxed text-ink-muted">
          <p className="font-semibold text-sky-soft">Partial score</p>
          {(report.overall.excluded ?? []).filter((k) => k !== "dkim" || !report.overall.dkim_unverified).map((k) => k.toUpperCase()).join(", ")}{" "}
          couldn't be checked (DNS didn't answer), so this grade is based on the other checks. Rescan to get a complete score.
        </div>
      )}

      {report.overall.caps?.length > 0 && (
        <div className="mt-5 rounded-xl border border-warn/30 bg-warn/[0.07] px-4 py-3 text-[12.5px] leading-relaxed">
          <p className="flex items-center gap-2 font-semibold text-warn">
            <AlertTriangle className="h-4 w-4" />
            {report.overall.capped_by
              ? `Grade capped at ${overall_score} (would be ${report.overall.uncapped_score})`
              : `Can't score above ${Math.min(...report.overall.caps.map((c) => c.max))} until fixed`}
          </p>
          <ul className="mt-1.5 flex flex-col gap-1 text-ink-muted">
            {report.overall.caps.map((c) => (
              <li key={c.id}>
                • {c.reason} <span className="font-mono text-ink-dim">(max {c.max})</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <PointsToGain report={report} />

      <div className="mt-auto grid grid-cols-3 divide-x divide-white/[0.08] rounded-xl border border-white/[0.06] bg-black/25 pt-0 [&>div]:px-3 [&>div]:py-3 sm:[&>div]:px-4">
        <div>
          <p className="label-tech text-ink-dim">SPF lookups</p>
          <p className={`mt-1 font-mono text-[13px] sm:text-[15px] ${lookups >= limit ? "text-fail-ink" : lookups >= 8 ? "text-warn" : "text-ink"}`}>
            {report.results.spf.exists ? `${lookups} / ${limit}` : "none"}
          </p>
        </div>
        <div>
          <p className="label-tech text-ink-dim">DMARC</p>
          <p className={`mt-1 break-all font-mono text-[13px] sm:text-[15px] ${toneText[dmarcTone(dmarc.exists ? dmarc.analysis.policy : null)]}`}>
            {dmarc.exists ? dmarc.analysis.policy : "missing"}
          </p>
        </div>
        <div>
          <p className="label-tech text-ink-dim">DNSSEC</p>
          <p className={`mt-1 font-mono text-[13px] sm:text-[15px] ${report.results.dnssec.analysis.validation === "bogus" ? "!text-fail-ink" : ""} ${report.results.dnssec.exists ? "text-pass" : "text-ink-dim"}`}>
            {report.results.dnssec.analysis.validation === "bogus"
              ? "BOGUS"
              : report.results.dnssec.analysis.validation === "secure"
                ? "Validated"
                : report.results.dnssec.exists
                  ? "Signed"
                  : "Inactive"}
          </p>
        </div>
      </div>
    </Card>
  );
}

/** Open a deep-inspection panel and glide to it. */
function useInspectJump() {
  const lenis = useLenis();
  return (key: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    window.dispatchEvent(new CustomEvent("mg:inspect", { detail: key }));
    history.replaceState(null, "", `#inspect-${key}`);
    const el = document.getElementById(`inspect-${key}`);
    if (!el) return;
    // The section's scroll-mt-24 already keeps it clear of the sticky header.
    scrollToY(lenis, el);
    // Near the bottom the page is too short until the panel finishes
    // expanding (~400ms), so the scroll gets clamped; re-measure and re-aim.
    setTimeout(() => {
      lenis?.resize();
      scrollToY(lenis, el);
    }, 450);
  };
}

type Row = {
  key: string;
  name: string;
  desc: string;
  pct: number;
  /** Right-hand label, e.g. "20 / 20 pts" */
  value: string;
  /** Short status shown in place of desc when the check isn't passing */
  state?: { text: string; cls: string };
  dot: string;
  tone: Tone;
  /** Counts toward "N of M passing" */
  ok: boolean;
};

const dotFor = (pct: number, tone: Tone) =>
  pct <= 0 ? "bg-ink-dim" : tone === "pass" ? "bg-pass" : tone === "info" ? "bg-sky" : "bg-warn";

function buildRows(report: ScanReport): { scored: Row[]; health: Row[] } {
  const comps = report.overall.components;
  const res = report.results;
  const breakdown = report.overall.breakdown;
  const excluded = report.overall.excluded ?? [];
  const pctOf = (r?: { score: number; max_score: number }) => (r && r.max_score ? (r.score / r.max_score) * 100 : 0);

  const scored: Row[] = [];
  for (const l of LAYERS) {
    const unverified = l.key === "dkim" && report.overall.dkim_unverified;
    const unavailable = !unverified && excluded.includes(l.key);
    const pts = unverified ? "Unverified" : unavailable ? "Unavailable" : breakdown ? `${breakdown[l.key].earned} / ${breakdown[l.key].weight} pts` : `${Math.round(comps[l.key].percentage)}%`;
    const state = unverified
      ? { text: "Selector not found", cls: "text-sky-soft" }
      : unavailable
        ? { text: "Check didn't complete", cls: "text-warn-ink" }
        : { text: "Not configured", cls: "text-fail-ink/90" };

    if (l.key !== "mtasts") {
      const pct = comps[l.key].percentage;
      const tone = scoreTone(pct);
      scored.push({ key: l.key, name: l.name, desc: l.desc, pct, value: pts, state: pct > 0 ? undefined : state, dot: dotFor(pct, tone), tone, ok: pct > 0 });
      continue;
    }

    // MTA-STS and DANE share one 5-point slot; the stronger one earns it
    const mts = pctOf(res.mtasts);
    const dane = pctOf(res.dane);
    const winner = dane > mts ? "dane" : "mtasts";
    for (const [key, name, desc, pct, rfc] of [
      ["mtasts", "MTA-STS", "Enforced TLS via HTTPS policy", mts, "RFC 8461"],
      ["dane", "DANE", "Enforced TLS via DNSSEC TLSA", dane, "RFC 7672"],
    ] as const) {
      const tone = scoreTone(pct);
      const shared = key !== winner && comps.mtasts.percentage > 0;
      scored.push({
        key,
        name,
        desc: `${desc} · ${rfc}`,
        pct,
        value: unavailable ? "Unavailable" : key === winner ? pts : shared ? "slot via " + (winner === "dane" ? "DANE" : "MTA-STS") : `0 / ${breakdown?.mtasts.weight ?? 5} pts`,
        state: pct > 0 ? undefined : unavailable ? state : { text: "Not configured", cls: shared ? "text-ink-dim" : "text-fail-ink/90" },
        dot: dotFor(pct, tone),
        tone,
        ok: pct > 0,
      });
    }
  }

  const health: Row[] = [];
  const bl = res.blacklist;
  if (bl) {
    const listed = bl.analysis.blacklisted?.length ?? 0;
    const err = !!bl.analysis.error;
    // A listing fills the bar in red: it's a finding, not an empty slot
    const pct = err ? 0 : 100;
    health.push({
      key: "blacklist",
      name: "Blocklists",
      desc: `${bl.analysis.ips_checked ?? 0} MX IPs vs ${bl.analysis.lists_checked?.length ?? 4} DNSBLs`,
      pct,
      value: err ? "Unavailable" : listed ? `Listed (${listed}) · caps grade` : "Clean",
      state: err ? { text: "Check didn't complete", cls: "text-warn-ink" } : listed ? { text: "Mail server on a blocklist", cls: "text-fail-ink" } : undefined,
      dot: err ? "bg-ink-dim" : listed ? "bg-fail" : "bg-pass",
      tone: listed ? "fail" : "pass",
      ok: !err && !listed,
    });
  }
  const ptr = res.ptr;
  if (ptr) {
    const err = !!ptr.analysis.error;
    const pct = err || !ptr.exists ? 0 : pctOf(ptr);
    const tone = scoreTone(pct);
    health.push({
      key: "ptr",
      name: "PTR",
      desc: "Reverse DNS for mail servers",
      pct,
      value: err ? "Unavailable" : !ptr.exists ? "No MX IPs" : `${ptr.score} / ${ptr.max_score} confirmed`,
      state: err ? { text: "Check didn't complete", cls: "text-warn-ink" } : !ptr.exists ? { text: "Not applicable", cls: "text-ink-dim" } : pct < 100 ? { text: "Reverse DNS doesn't match", cls: "text-warn-ink" } : undefined,
      dot: dotFor(pct, tone),
      tone,
      ok: pct > 0,
    });
  }
  return { scored, health };
}

function LayerRow({ row, i, onClick }: { row: Row; i: number; onClick: (e: React.MouseEvent) => void }) {
  return (
    <a
      href={`#inspect-${row.key}`}
      onClick={onClick}
      className="group rounded-xl border border-white/[0.05] bg-black/20 px-3.5 py-3 transition-colors hover:border-white/[0.12] hover:bg-white/[0.03]"
    >
      <div className="mb-2 flex items-center justify-between gap-3 text-[12.5px]">
        <span className="flex min-w-0 items-center gap-2">
          <span className={`h-2 w-2 shrink-0 rounded-full ${row.dot}`} />
          <span className="shrink-0 font-mono font-semibold text-white">{row.name}</span>
          <span className="truncate text-ink-dim">· {row.state ? <span className={row.state.cls}>{row.state.text}</span> : row.desc}</span>
        </span>
        <span className={`shrink-0 font-mono ${row.pct > 0 ? toneText[row.tone] : "text-ink-dim"}`}>
          {/* each row lands a little after the one above, so the points tick down the list */}
          <ScrambleNumber value={row.value} duration={0.5 + 0.12 * i} />
        </span>
      </div>
      <Bar pct={row.pct} tone={row.tone} delay={0.05 * i} />
    </a>
  );
}

/** The scored layers still missing points, biggest gain first. */
function PointsToGain({ report }: { report: ScanReport }) {
  const jump = useInspectJump();
  const { breakdown, excluded = [] } = report.overall;
  if (!breakdown) return null;
  const gaps = LAYERS.filter((l) => !excluded.includes(l.key))
    .map((l) => ({ ...l, gain: Math.round((breakdown[l.key].weight - breakdown[l.key].earned) * 10) / 10 }))
    .filter((l) => l.gain >= 0.5)
    .sort((a, b) => b.gain - a.gain);
  const total = Math.round(gaps.reduce((n, g) => n + g.gain, 0));

  return (
    <div className="mb-6 mt-7">
      <div className="flex items-baseline justify-between gap-3">
        <p className="label-tech text-ink-dim">Points left on the table</p>
        {gaps.length > 0 && <span className="font-mono text-[12px] text-violet-soft">+{total} possible</span>}
      </div>
      {gaps.length === 0 ? (
        <p className="mt-3 rounded-xl border border-pass/20 bg-pass/[0.06] px-4 py-3 text-[13px] text-ink-muted">
          Every scored layer is maxed out. Nothing left to gain.
        </p>
      ) : (
        <ul className="mt-3 flex flex-col gap-2">
          {gaps.slice(0, 5).map((g) => (
            <li key={g.key}>
              <a
                href={`#inspect-${g.key}`}
                onClick={jump(g.key)}
                className="group flex items-center justify-between gap-3 rounded-lg border border-white/[0.05] bg-black/20 px-3.5 py-2.5 text-[13px] transition-colors hover:border-violet/30 hover:bg-white/[0.03]"
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <span className="font-mono font-semibold text-white">{g.name}</span>
                  <span className="truncate text-ink-dim">{breakdown[g.key].earned > 0 ? "partly configured" : "not configured"}</span>
                </span>
                <span className="flex shrink-0 items-center gap-1.5 font-mono text-violet-soft">
                  +{g.gain} pts
                  <ArrowRight className="h-3.5 w-3.5 -translate-x-1 opacity-0 transition-all group-hover:translate-x-0 group-hover:opacity-100" />
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Breakdown({ report }: { report: ScanReport }) {
  const jump = useInspectJump();
  const { scored, health } = useMemo(() => buildRows(report), [report]);
  const all = [...scored, ...health];
  const passing = all.filter((r) => r.ok).length;
  return (
    <Card className="h-full p-6 sm:p-9">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="label-tech text-ink-dim">Protocol breakdown</p>
          <h2 className="mt-1.5 font-display text-xl font-semibold text-white">Scored layers</h2>
        </div>
        <span className="label-tech text-violet-soft">
          {passing} of {all.length} passing
        </span>
      </div>
      <div className="mt-6 flex flex-col gap-3">
        {scored.map((row, i) => (
          <LayerRow key={row.key} row={row} i={i} onClick={jump(row.key)} />
        ))}
      </div>
      {health.length > 0 && (
        <>
          <div className="mt-7 flex items-baseline justify-between gap-3">
            <h3 className="font-display text-[15px] font-semibold text-white">Health checks</h3>
            <span className="label-tech text-ink-dim">Not weighted · a listing caps the grade</span>
          </div>
          <div className="mt-3 flex flex-col gap-3">
            {health.map((row, i) => (
              <LayerRow key={row.key} row={row} i={scored.length + i} onClick={jump(row.key)} />
            ))}
          </div>
        </>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Fixes                                                              */
/* ------------------------------------------------------------------ */

const SEVERITIES: Severity[] = ["critical", "high", "medium", "low"];

function SeverityStrip({ report }: { report: ScanReport }) {
  const total = report.recommendations.length;
  return (
    <Card className="flex flex-col gap-3 rounded-2xl px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-wrap gap-2">
        {SEVERITIES.map((s) => {
          const n = report.severity_counts[s];
          return (
            <Badge key={s} tone={n ? severityTone[s] : "neutral"} dot className="capitalize">
              {n} {s}
            </Badge>
          );
        })}
      </div>
      <p className="flex items-center gap-2 text-[13px] text-ink-muted">
        <Info className="h-4 w-4 text-ink-dim" />
        {total === 0 ? "No issues found across 11 checks" : `${total} issue${total === 1 ? "" : "s"} found across 11 checks`}
      </p>
    </Card>
  );
}

const effortTone: Record<Recommendation["effort"], Tone> = { easy: "info", medium: "neutral", hard: "pink" };

function FixCard({ rec, index }: { rec: Recommendation; index: number }) {
  const sevTone = severityTone[rec.severity];
  const numberCls =
    sevTone === "fail" ? "border-fail/40 bg-fail/10 text-fail-ink" : sevTone === "warn" ? "border-warn/30 bg-warn/10 text-warn" : "border-sky/30 bg-sky/10 text-sky";
  const reduce = useReducedMotion();
  const pulse = sevTone === "fail" ? "border-fail shadow-[0_0_28px_var(--color-fail)]" : sevTone === "warn" ? "border-warn shadow-[0_0_28px_var(--color-warn)]" : "border-sky shadow-[0_0_28px_var(--color-sky)]";
  return (
    <motion.div
      layout
      className="relative"
      initial={{ opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-30px" }}
      transition={{ duration: 0.5, ease: EASE, delay: Math.min(index, 4) * 0.05 }}
    >
      <Card hover className="flex flex-col gap-4 rounded-2xl p-5 sm:flex-row sm:items-center sm:p-6 print:break-inside-avoid">
        <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl border font-display text-lg font-semibold ${numberCls}`}>{rec.priority}</span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={sevTone}>{rec.severity === "high" ? "high risk" : rec.severity}</Badge>
            <Badge tone="neutral">{rec.source}</Badge>
          </div>
          <p className="mt-2 text-[15px] font-medium text-white">{rec.description}</p>
          <div className="mt-3 flex items-center gap-2 rounded-lg border border-white/[0.06] bg-black/40 px-3 py-2">
            <code className="min-w-0 flex-1 break-words font-mono text-[12.5px] text-sky-soft">{rec.fix}</code>
            <CopyButton text={rec.fix} label="" toast="Fix copied" className="!px-1.5" />
          </div>
        </div>
        <Badge tone={effortTone[rec.effort]} className="self-start !normal-case !tracking-normal !font-sans !text-[12px] sm:self-center">
          Effort: {rec.effort}
        </Badge>
      </Card>
      {/* brief flash in the severity colour as the card arrives; opacity isn't a transform, so skip it for reduced motion */}
      {!reduce && (
        <motion.span
          aria-hidden
          className={`pointer-events-none absolute inset-0 rounded-2xl border-2 print:hidden ${pulse}`}
          initial={{ opacity: 0 }}
          whileInView={{ opacity: [0, 1, 0] }}
          viewport={{ once: true, margin: "-30px" }}
          transition={{ duration: 1.1, delay: Math.min(index, 4) * 0.05 + 0.2, times: [0, 0.3, 1] }}
        />
      )}
    </motion.div>
  );
}

function Fixes({ report }: { report: ScanReport }) {
  const [showAll, setShowAll] = useState(false);
  const recs = report.recommendations;
  const target = report.overall.grade === "A" ? null : "A";

  return (
    <section className="mt-14">
      <Reveal>
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-3 font-display text-[28px] font-semibold tracking-tight text-white">
              Priority fixes <Badge tone="violet">Work queue</Badge>
            </h2>
            <p className="mt-1 text-[14px] text-ink-muted">
              {recs.length ? "Sorted by severity. Work from the top down." : "Nothing to fix. This domain passes every check we run."}
            </p>
          </div>
          {target && recs.length > 0 && (
            <span className="rounded-lg border border-sky/25 bg-sky/10 px-3 py-1.5 text-[12.5px] text-sky-soft">
              Grade {report.overall.grade} → {target} path
            </span>
          )}
        </div>
      </Reveal>
      <div className="flex flex-col gap-3">
        {/* All fixes are rendered so the PDF report has every one; past 5 they're print-only until "Show all" */}
        {recs.map((rec, i) => (
          <div key={`${rec.source}-${rec.issue_type}-${i}`} className={i >= 5 && !showAll ? "hidden print:block" : undefined}>
            <FixCard rec={rec} index={i} />
          </div>
        ))}
      </div>
      {recs.length > 5 && (
        <div className="mt-4 flex justify-center print:hidden">
          <button className="btn btn-glass h-10 px-5 text-[13px]" onClick={() => setShowAll((v) => !v)}>
            {showAll ? "Show fewer" : `Show all ${recs.length} fixes`}
            <ChevronDown className={`h-4 w-4 transition-transform ${showAll ? "rotate-180" : ""}`} />
          </button>
        </div>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Rollout                                                            */
/* ------------------------------------------------------------------ */

function Rollout({ report }: { report: ScanReport }) {
  const plan = report.rollout_plan;
  if (!plan.length) return null;
  return (
    <Reveal className="mt-14">
      <Card className="p-6 sm:p-9">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <Route className="mt-1 h-6 w-6 text-violet-soft" />
            <div>
              <h2 className="font-display text-xl font-semibold text-white">Recommended DMARC rollout</h2>
              <p className="text-[13px] text-ink-muted">Tighten the policy step by step so legitimate senders don't get blocked.</p>
            </div>
          </div>
          <span className="label-tech text-pink-soft">
            Stage 1 of {plan.length}
          </span>
        </div>
        <div className={`mt-7 grid gap-5 ${plan.length === 1 ? "" : plan.length === 2 ? "md:grid-cols-2" : "md:grid-cols-3"}`}>
          {plan.map((p, i) => (
            <motion.div
              key={i}
              initial={{ opacity: 0, y: 12 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.1, duration: 0.5, ease: EASE }}
              className={`relative rounded-2xl border p-5 print:break-inside-avoid ${i === 0 ? "border-pink/25 bg-white/[0.04]" : "border-white/[0.06] bg-black/25"}`}
            >
              <div className="flex items-center justify-between gap-2">
                <Badge tone={i === 0 ? "pink" : i === plan.length - 1 ? "violet" : "neutral"}>{i === 0 ? "Current phase" : i === plan.length - 1 ? "Target phase" : "Next phase"}</Badge>
                <span className="font-mono text-[11px] text-ink-dim">Phase {p.phase ?? i + 1}</span>
              </div>
              <h3 className="mt-4 font-display text-[16px] font-semibold text-white">{p.action}</h3>
              <p className="mt-2 text-[13.5px] leading-relaxed text-ink-muted">{p.goal}</p>
              <p className="mt-4 flex items-center gap-2 font-mono text-[11px] text-ink-dim">
                {i === 0 ? <Hourglass className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                {i === 0 ? "Watch your aggregate (rua) reports" : "Unlocks stronger spoofing protection"}
              </p>
            </motion.div>
          ))}
        </div>
      </Card>
    </Reveal>
  );
}

/* ------------------------------------------------------------------ */
/* Deep inspection                                                    */
/* ------------------------------------------------------------------ */

function SpfRecord({ record }: { record: string }) {
  return (
    <code className="block break-all font-mono text-[13px] leading-6">
      <span className="mr-2 text-ink-dim">&gt;</span>
      {record.split(/\s+/).map((tok, i) => {
        let cls = "text-white";
        if (/^v=/i.test(tok)) cls = "text-violet-soft font-semibold";
        else if (/^-all$/.test(tok)) cls = "text-pass font-semibold";
        else if (/^[~?+]all$/.test(tok)) cls = "text-warn font-semibold";
        const m = tok.match(/^([+\-~?]?[a-z0-9]+[:=])(.*)$/i);
        return (
          <span key={i}>
            {m ? (
              <>
                <span className="text-sky">{m[1]}</span>
                <span className="text-ink">{m[2]}</span>
              </>
            ) : (
              <span className={cls}>{tok}</span>
            )}{" "}
          </span>
        );
      })}
    </code>
  );
}

const QUALIFIER: Record<string, { label: string; tone: Tone }> = {
  "+": { label: "+ Pass", tone: "info" },
  "-": { label: "- Fail", tone: "fail" },
  "~": { label: "~ SoftFail", tone: "warn" },
  "?": { label: "? Neutral", tone: "neutral" },
};
const LOOKUP_MECHS = new Set(["include", "a", "mx", "ptr", "exists", "redirect"]);

function KV({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="grid gap-px overflow-hidden rounded-xl border border-white/[0.06] bg-white/[0.04] sm:grid-cols-2">
      {rows.map(([k, v]) => (
        <div key={k} className="flex items-center justify-between gap-4 bg-[#111117] px-4 py-3">
          <dt className="label-tech text-ink-dim">{k}</dt>
          <dd className="text-right font-mono text-[13px] text-ink">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function RawRecord({ label, record, children }: { label: string; record: string; children?: ReactNode }) {
  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <span className="label-tech text-ink-dim">{label}</span>
        <CopyButton text={record} label="Copy record" />
      </div>
      <div className="code-shell scrollbar-thin overflow-x-auto px-4 py-3">{children ?? <code className="break-all font-mono text-[13px] text-ink">{record}</code>}</div>
    </div>
  );
}

function IssuesList({ issues }: { issues: { severity: Severity; description: string }[] }) {
  if (!issues.length)
    return (
      <p className="flex items-center gap-2 text-[13px] text-pass">
        <Check className="h-4 w-4" /> No issues on this layer.
      </p>
    );
  return (
    <ul className="flex flex-col gap-2">
      {issues.map((i, k) => (
        <li key={k} className="flex items-start gap-2.5 text-[13.5px] text-ink-muted">
          <AlertTriangle className={`mt-0.5 h-4 w-4 shrink-0 ${toneText[severityTone[i.severity]]}`} />
          {i.description}
        </li>
      ))}
    </ul>
  );
}

function SpfDetail({ report }: { report: ScanReport }) {
  const spf = report.results.spf;
  const a = spf.analysis;
  if (!spf.exists) return <IssuesList issues={spf.issues} />;
  const lookups = a.lookup_count ?? 0;
  const limit = a.lookup_limit ?? 10;
  const atLimit = lookups >= limit;
  const near = lookups >= 8;
  return (
    <div className="flex flex-col gap-6">
      <RawRecord label="Published TXT record (host: @)" record={spf.raw_record}>
        <SpfRecord record={spf.raw_record} />
      </RawRecord>
      <div className={`rounded-xl border p-4 ${atLimit ? "border-fail/35 bg-fail/[0.08]" : near ? "border-warn/30 bg-warn/[0.06]" : "border-white/[0.06] bg-black/25"}`}>
        <div className="mb-3 flex items-center justify-between">
          <span className={`flex items-center gap-2 label-tech ${atLimit ? "text-fail-ink" : near ? "text-warn" : "text-ink-muted"}`}>
            {(atLimit || near) && <AlertTriangle className="h-3.5 w-3.5" />} DNS lookup budget
          </span>
          <span className={`font-mono text-[12px] ${atLimit ? "text-fail-ink" : "text-ink"}`}>
            {lookups} / {limit} {atLimit ? "(at limit)" : ""}
          </span>
        </div>
        <Bar pct={(lookups / limit) * 100} tone={atLimit ? "fail" : near ? "warn" : "pass"} className="h-2" />
        <p className="mt-3 text-[12.5px] text-ink-muted">
          {a.exceeds_lookup_limit
            ? "Over the RFC 7208 limit. Receivers will return PermError and SPF will fail for all mail."
            : atLimit
              ? "At the RFC 7208 ceiling. Adding one more include: or mx will cause PermError for all outbound mail."
              : near
                ? "Close to the limit of 10. Flatten includes before adding new senders."
                : "Comfortably within the RFC 7208 limit of 10 DNS lookups."}
        </p>
      </div>
      {a.lookup_tree && a.lookup_tree.children.length > 0 && <LookupTree tree={a.lookup_tree} />}
      {!!a.mechanisms?.length && (
        <div className="scrollbar-thin overflow-x-auto rounded-xl border border-white/[0.06]">
          <table className="w-full min-w-[560px] text-left">
            <thead className="bg-white/[0.03]">
              <tr className="label-tech text-ink-dim">
                <th className="px-4 py-3 font-medium">Qualifier</th>
                <th className="px-4 py-3 font-medium">Mechanism</th>
                <th className="px-4 py-3 font-medium">Value</th>
                <th className="px-4 py-3 font-medium">Lookup cost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04] font-mono text-[12.5px]">
              {a.mechanisms.map((m, i) => {
                const q = QUALIFIER[m.qualifier] ?? QUALIFIER["+"];
                return (
                  <tr key={i} className="bg-black/20 transition-colors hover:bg-white/[0.03]">
                    <td className={`px-4 py-2.5 ${toneText[q.tone]}`}>{q.label}</td>
                    <td className="px-4 py-2.5 text-white">{m.type}</td>
                    <td className="max-w-[320px] truncate px-4 py-2.5 text-sky-soft" title={m.value}>
                      {m.value || (m.type === "all" ? "everything else" : "—")}
                    </td>
                    <td className="px-4 py-2.5 text-ink-muted">{LOOKUP_MECHS.has(m.type) ? (m.type === "include" ? "1 + nested" : "1") : "0"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <IssuesList issues={spf.issues} />
    </div>
  );
}

function SelectorForm({ report }: { report: ScanReport }) {
  const [, setParams] = useSearchParams();
  const [value, setValue] = useState(report.dkim_selectors?.join(", ") ?? "");
  return (
    <form
      className="rounded-xl border border-white/[0.06] bg-black/25 p-4 print:hidden"
      onSubmit={(e) => {
        e.preventDefault();
        const list = value
          .split(/[\s,]+/)
          .map((x) => x.trim().toLowerCase())
          .filter(Boolean)
          .slice(0, 5);
        setParams(list.length ? { selector: list.join(",") } : {}, { replace: false });
      }}
    >
      <label className="label-tech text-ink-dim" htmlFor="dkim-selector">
        Check your own DKIM selector
      </label>
      <p className="mt-1 text-[12.5px] text-ink-muted">
        Find it in any email you sent: the <code className="font-mono text-sky-soft">s=</code> value in the <code className="font-mono text-sky-soft">DKIM-Signature</code> header. Up to 5, comma-separated.
      </p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input id="dkim-selector" value={value} onChange={(e) => setValue(e.target.value)} placeholder="e.g. 20251104, mailjet, k2" spellCheck={false} className="input h-10 px-3 font-mono text-[13px]" />
        <button className="btn btn-primary h-10 px-4 text-[13px]">Scan with selector</button>
      </div>
    </form>
  );
}

function DkimDetail({ report }: { report: ScanReport }) {
  const d = report.results.dkim;
  const a = d.analysis;
  return (
    <div className="flex flex-col gap-6">
      {d.exists && (
        <KV
          rows={[
            ["Selectors found", a.selectors_found?.join(", ") || "—"],
            ["Selectors probed", a.selectors_checked ?? "—"],
            ["Strongest key", a.best_key_length ? `${a.best_key_length}-bit ${a.key_type?.toUpperCase() ?? ""}` : "—"],
            ["Hash algorithm", a.hash_algorithms ?? "—"],
            ["Testing mode", a.any_testing_mode ? <span className="text-warn">t=y enabled</span> : "off"],
            ["Records", a.total_records ?? "—"],
          ]}
        />
      )}
      {d.exists && d.raw_record && <RawRecord label={`${a.strongest_selector ?? "selector"}._domainkey TXT`} record={d.raw_record} />}
      {!d.exists && (
        <p className="text-[13px] text-ink-muted">
          {a.revoked_selectors?.length
            ? `Only revoked keys were found (${a.revoked_selectors.join(", ")}). `
            : "No DKIM key was found on the selectors we probe. "}
          Your mail may still be signed with a selector we can't guess. Enter it below.
        </p>
      )}
      <IssuesList issues={d.issues} />
      <SelectorForm report={report} />
    </div>
  );
}

function DmarcDetail({ report }: { report: ScanReport }) {
  const d = report.results.dmarc;
  const a = d.analysis;
  return (
    <div className="flex flex-col gap-6">
      {d.exists && a.inherited && (
        <p className="flex items-start gap-2 rounded-lg border border-sky/25 bg-sky/[0.07] px-3 py-2.5 text-[13px] text-sky-soft">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          No record at {report.domain}, so receivers apply the policy published by {a.policy_domain}
          {a.tags?.sp ? " (its sp= subdomain policy)" : ""}.
        </p>
      )}
      {d.exists && <RawRecord label={`_dmarc${a.inherited ? `.${a.policy_domain}` : ""} TXT record`} record={d.raw_record} />}
      {d.exists && (
        <KV
          rows={[
            ["Policy (p)", <span className={toneText[dmarcTone(a.policy)]}>{a.policy}</span>],
            ["Subdomains (sp)", a.subdomain_policy ?? "inherits p"],
            ["Coverage (pct)", `${a.percentage ?? 100}%`],
            ["Alignment", `SPF ${a.aspf === "s" ? "strict" : "relaxed"} · DKIM ${a.adkim === "s" ? "strict" : "relaxed"}`],
            ["Aggregate reports", a.rua?.length ? a.rua.join(", ").replace(/mailto:/g, "") : <span className="text-warn">not configured</span>],
            ["Forensic reports", a.ruf?.length ? a.ruf.join(", ").replace(/mailto:/g, "") : "—"],
          ]}
        />
      )}
      <IssuesList issues={d.issues} />
    </div>
  );
}

function MxDetail({ report }: { report: ScanReport }) {
  const d = report.results.mx;
  const servers = d.analysis.mx_servers ?? [];
  return (
    <div className="flex flex-col gap-6">
      {servers.length > 0 && (
        <div className="scrollbar-thin overflow-x-auto rounded-xl border border-white/[0.06]">
          <table className="w-full min-w-[520px] text-left">
            <thead className="bg-white/[0.03]">
              <tr className="label-tech text-ink-dim">
                <th className="px-4 py-3 font-medium">Priority</th>
                <th className="px-4 py-3 font-medium">Host</th>
                <th className="px-4 py-3 font-medium">Addresses</th>
                <th className="px-4 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04] font-mono text-[12.5px]">
              {servers.map((s) => (
                <tr key={s.server} className="bg-black/20">
                  <td className="px-4 py-2.5 text-ink-muted">{s.priority}</td>
                  <td className="px-4 py-2.5 text-white">{s.server}</td>
                  <td className="px-4 py-2.5 text-ink-muted">{s.ips.length ? `${s.ips[0]}${s.ips.length > 1 ? ` +${s.ips.length - 1}` : ""}` : "—"}</td>
                  <td className="px-4 py-2.5">
                    <Badge tone={s.reachable ? "pass" : "fail"} dot>
                      {s.reachable ? "resolves" : "unreachable"}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <IssuesList issues={d.issues} />
    </div>
  );
}

function MtastsDetail({ report }: { report: ScanReport }) {
  const d = report.results.mtasts;
  const a = d.analysis;
  return (
    <div className="flex flex-col gap-6">
      {d.exists && (
        <KV
          rows={[
            ["Mode", <span className={a.mode === "enforce" ? "text-pass" : a.mode === "testing" ? "text-warn" : "text-fail-ink"}>{a.mode ?? "policy unreachable"}</span>],
            ["Policy id", a.policy_id ?? "—"],
            ["max_age", a.max_age ? `${a.max_age}s (${Math.round(a.max_age / 86400)} days)` : "—"],
            ["MX coverage", a.mx_hosts ? (a.mx_uncovered?.length ? <span className="text-fail-ink">{a.mx_uncovered.length} host(s) not covered</span> : <span className="text-pass">all {a.mx_hosts.length} covered</span>) : "—"],
          ]}
        />
      )}
      {a.mx_patterns && a.mx_patterns.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {a.mx_patterns.map((m) => (
            <span key={m} className="rounded-md border border-white/[0.06] bg-white/[0.03] px-2 py-1 font-mono text-[12px] text-sky-soft">
              mx: {m}
            </span>
          ))}
        </div>
      )}
      {a.policy && <RawRecord label={`https://mta-sts.${report.domain}/.well-known/mta-sts.txt`} record={a.policy}><pre className="whitespace-pre-wrap font-mono text-[12.5px] text-ink">{a.policy}</pre></RawRecord>}
      {!d.exists && (
        <p className="text-[13px] text-ink-muted">
          Without MTA-STS, an attacker on the network path can strip STARTTLS and read inbound mail in plain text. A starter policy for your MX hosts is in Suggested records above.
        </p>
      )}
      <IssuesList issues={d.issues} />
    </div>
  );
}

function DaneDetail({ report }: { report: ScanReport }) {
  const d = report.results.dane;
  const hosts = d?.analysis?.hosts ?? [];
  return (
    <div className="flex flex-col gap-4">
      {hosts.length > 0 ? (
        <div className="scrollbar-thin overflow-x-auto rounded-xl border border-white/[0.06]">
          <table className="w-full min-w-[520px] text-left">
            <thead className="bg-white/[0.03]">
              <tr className="label-tech text-ink-dim">
                <th className="px-4 py-3 font-medium">MX host</th>
                <th className="px-4 py-3 font-medium">TLSA (_25._tcp)</th>
                <th className="px-4 py-3 font-medium">DNSSEC</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04] font-mono text-[12.5px]">
              {hosts.map((h) => (
                <tr key={h.host} className="bg-black/20">
                  <td className="px-4 py-2.5 text-white">{h.host}</td>
                  <td className="max-w-[280px] truncate px-4 py-2.5 text-ink-muted">{h.tlsa[0] ?? "—"}</td>
                  <td className="px-4 py-2.5">
                    <Badge tone={h.validated ? "pass" : h.tlsa.length ? "warn" : "neutral"} dot>
                      {h.validated ? "validated" : h.tlsa.length ? "not validated" : "no TLSA"}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-[13px] text-ink-muted">No MX hosts to check.</p>
      )}
      <p className="text-[12.5px] text-ink-dim">
        DANE (RFC 7672) pins each mail server's TLS certificate in DNSSEC-signed TLSA records. It's the DNSSEC-based alternative to MTA-STS: either one earns the transport-security points.
      </p>
      <IssuesList issues={d?.issues ?? []} />
    </div>
  );
}

function PtrDetail({ report }: { report: ScanReport }) {
  const d = report.results.ptr;
  const hosts = d?.analysis?.hosts ?? [];
  const tone = { match: "pass", mismatch: "warn", missing: "fail" } as const;
  const label = { match: "forward-confirmed", mismatch: "doesn't resolve back", missing: "no PTR" };
  return (
    <div className="flex flex-col gap-4">
      {hosts.length > 0 ? (
        <div className="scrollbar-thin overflow-x-auto rounded-xl border border-white/[0.06]">
          <table className="w-full min-w-[520px] text-left">
            <thead className="bg-white/[0.03]">
              <tr className="label-tech text-ink-dim">
                <th className="px-4 py-3 font-medium">MX host</th>
                <th className="px-4 py-3 font-medium">IP</th>
                <th className="px-4 py-3 font-medium">PTR</th>
                <th className="px-4 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04] font-mono text-[12.5px]">
              {hosts.map((h) => (
                <tr key={h.ip} className="bg-black/20">
                  <td className="px-4 py-2.5 text-white">{h.host}</td>
                  <td className="px-4 py-2.5 tabular-nums text-ink-muted">{h.ip}</td>
                  <td className="max-w-[240px] truncate px-4 py-2.5 text-ink-muted">{h.ptr ?? "—"}</td>
                  <td className="px-4 py-2.5">
                    <Badge tone={tone[h.status]} dot>{label[h.status]}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-[13px] text-ink-muted">{d?.analysis?.error ? "The reverse DNS check didn't complete. Rescan to retry." : "No MX hosts to check."}</p>
      )}
      <p className="text-[12.5px] text-ink-dim">
        Receivers look up the PTR of the connecting IP and check that the name resolves back to the same IP (forward-confirmed reverse DNS). It matters most for servers that also send mail. The IP's owner, usually your host or ISP, sets the PTR.
      </p>
      <IssuesList issues={d?.issues ?? []} />
    </div>
  );
}

function DnssecDetail({ report }: { report: ScanReport }) {
  const d = report.results.dnssec;
  const a = d.analysis;
  const label = { secure: "Validated (AD flag set)", insecure: "Not validated", bogus: "BOGUS: fails validation", error: "Validator unreachable" }[a.validation ?? "error"];
  return (
    <div className="flex flex-col gap-6">
      <KV
        rows={[
          ["Chain of trust", <span className={a.validation === "secure" ? "text-pass" : a.validation === "bogus" ? "text-fail-ink" : "text-ink-muted"}>{label}</span>],
          ["Checked by", a.validator ?? "—"],
          ["DNSKEY records", a.dnskey_count ?? 0],
          ["DS at parent", d.exists && d.raw_record ? "present" : "none"],
        ]}
      />
      {d.raw_record && <RawRecord label="DS record" record={d.raw_record} />}
      <IssuesList issues={d.issues} />
    </div>
  );
}

function SimpleDetail({ report, k, missing }: { report: ScanReport; k: "dnssec" | "tlsrpt" | "bimi"; missing: string }) {
  const d = report.results[k];
  return (
    <div className="flex flex-col gap-6">
      {d.exists && d.raw_record ? <RawRecord label="Record" record={d.raw_record} /> : !d.exists && <p className="text-[13px] text-ink-muted">{missing}</p>}
      <IssuesList issues={d.issues} />
    </div>
  );
}

function BlacklistDetail({ report }: { report: ScanReport }) {
  const d = report.results.blacklist;
  const a = d.analysis;
  const ptr = report.results.ptr?.analysis;
  return (
    <div className="flex flex-col gap-6">
      <KV
        rows={[
          ["Mail servers checked", a.servers_checked?.length ?? 0],
          ["IP addresses checked", a.ips_checked ?? 0],
          ["Listings found", <span className={a.blacklisted?.length ? "text-fail-ink" : "text-pass"}>{a.blacklisted?.length ?? 0}</span>],
          ["Lists queried", a.lists_checked?.length ? a.lists_checked.map((l) => l.split(".").slice(-2, -1)[0]).join(", ") : "—"],
          ["Reverse DNS (PTR)", !ptr || ptr.error ? "—" : ptr.hosts.every((h) => h.status === "match") ? <span className="text-pass">forward-confirmed</span> : <span className="text-warn">{ptr.hosts.filter((h) => h.status !== "match").length} issue(s), see PTR</span>],
        ]}
      />
      <IssuesList issues={d.issues} />
    </div>
  );
}

type Section = {
  key: string;
  title: string;
  sub: string;
  score: number | null;
  status: { tone: Tone; text: string };
  body: ReactNode;
};

function buildSections(r: ScanReport): Section[] {
  const c = r.overall.components;
  const res = r.results;
  const pct = (k: ComponentKey) => Math.round(c[k].percentage);
  const statusFor = (exists: boolean, p: number, okText: string, missing = "Not detected"): Section["status"] =>
    !exists ? { tone: "neutral", text: missing } : p >= 85 ? { tone: "pass", text: okText } : p >= 60 ? { tone: "info", text: okText } : { tone: "warn", text: "Warning" };

  const listed = res.blacklist.analysis.blacklisted?.length ?? 0;
  return [
    {
      key: "spf",
      title: "SPF — Sender Policy Framework",
      sub: res.spf.exists ? `RFC 7208 · ${res.spf.analysis.lookup_count ?? 0} of 10 DNS lookups used` : "No SPF record published",
      score: pct("spf"),
      status:
        res.spf.exists && (res.spf.analysis.lookup_count ?? 0) >= (res.spf.analysis.lookup_limit ?? 10)
          ? { tone: "warn", text: "At lookup limit" }
          : statusFor(res.spf.exists, pct("spf"), "Valid", "Missing"),
      body: <SpfDetail report={r} />,
    },
    {
      key: "dkim",
      title: "DKIM — DomainKeys Identified Mail",
      sub: res.dkim.exists
        ? `${res.dkim.analysis.selectors_found?.length ?? 0} selector(s) · ${res.dkim.analysis.best_key_length ?? "?"}-bit key`
        : "No key found on common selectors",
      score: pct("dkim"),
      status: statusFor(res.dkim.exists, pct("dkim"), "Valid key"),
      body: <DkimDetail report={r} />,
    },
    {
      key: "dmarc",
      title: "DMARC — Policy & Reporting",
      sub: res.dmarc.exists ? `RFC 7489 · p=${res.dmarc.analysis.policy}${res.dmarc.analysis.has_reporting ? " · reports enabled" : ""}` : "No DMARC record published",
      score: pct("dmarc"),
      status: res.dmarc.exists ? { tone: dmarcTone(res.dmarc.analysis.policy), text: res.dmarc.analysis.policy ?? "?" } : { tone: "fail", text: "Missing" },
      body: <DmarcDetail report={r} />,
    },
    {
      key: "mx",
      title: "MX — Mail Exchangers",
      sub: res.mx.analysis.null_mx ? "Null MX (RFC 7505): declares no inbound mail" : res.mx.exists ? `${res.mx.analysis.server_count ?? 0} host(s)${res.mx.analysis.redundant ? " · redundant" : ""}` : "No MX records",
      score: pct("mx"),
      status: statusFor(res.mx.exists, pct("mx"), "Healthy", "Missing"),
      body: <MxDetail report={r} />,
    },
    {
      key: "dnssec",
      title: "DNSSEC — Signed DNS zone",
      sub: res.dnssec.analysis.validation === "secure" ? "Chain of trust validates to the DNS root" : res.dnssec.exists ? "DS records present in the parent zone" : "No DS records published in the parent zone",
      score: pct("dnssec"),
      status:
        res.dnssec.analysis.validation === "bogus"
          ? { tone: "fail", text: "Bogus" }
          : res.dnssec.analysis.validation === "secure"
            ? { tone: "pass", text: "Validated" }
            : res.dnssec.exists
              ? { tone: "info", text: "Signed" }
              : { tone: "fail", text: "Unsigned" },
      body: <DnssecDetail report={r} />,
    },
    {
      key: "tlsrpt",
      title: "TLS-RPT — SMTP TLS Reporting",
      sub: "RFC 8460 transport reporting policy",
      score: pct("tlsrpt"),
      status: res.tlsrpt.exists ? { tone: "pass", text: "Enabled" } : { tone: "neutral", text: "Not detected" },
      body: <SimpleDetail report={r} k="tlsrpt" missing="Publish a TXT record at _smtp._tls to receive daily reports about failed TLS connections to your MX hosts." />,
    },
    {
      key: "bimi",
      title: "BIMI — Brand Indicators",
      sub: "Logo display in supporting inboxes",
      score: pct("bimi"),
      status: res.bimi.exists ? { tone: "pass", text: "Published" } : { tone: "neutral", text: "Not detected" },
      body: <SimpleDetail report={r} k="bimi" missing="BIMI lets Gmail, Apple Mail and Yahoo show your logo next to authenticated messages. It requires DMARC at quarantine or reject." />,
    },
    {
      key: "mtasts",
      title: "MTA-STS — Enforced inbound TLS",
      sub: res.mtasts.exists ? `RFC 8461 · mode ${res.mtasts.analysis.mode ?? "unknown"}` : "RFC 8461 · no policy published",
      score: pct("mtasts"),
      status: !res.mtasts.exists
        ? { tone: "neutral", text: "Not detected" }
        : res.mtasts.analysis.mode === "enforce" && !res.mtasts.analysis.mx_uncovered?.length
          ? { tone: "pass", text: "Enforced" }
          : { tone: "warn", text: res.mtasts.analysis.mode ?? "Broken" },
      body: <MtastsDetail report={r} />,
    },
    {
      key: "dane",
      title: "DANE — TLSA for mail servers",
      sub: res.dane?.exists ? `RFC 7672 · ${res.dane.analysis.hosts.filter((h) => h.validated).length} of ${res.dane.analysis.hosts.length} MX hosts validated` : "RFC 7672 · no TLSA records",
      score: res.dane ? Math.round((res.dane.score / Math.max(res.dane.max_score, 1)) * 100) : null,
      status: !res.dane?.exists ? { tone: "neutral", text: "Not detected" } : res.dane.score === 5 ? { tone: "pass", text: "Enforced" } : { tone: "warn", text: "Partial" },
      body: <DaneDetail report={r} />,
    },
    ...(res.ptr
      ? [
          {
            key: "ptr",
            title: "PTR — Reverse DNS for mail servers",
            sub: res.ptr.exists ? `${res.ptr.score} of ${res.ptr.max_score} MX IPs forward-confirmed` : "No MX IPs to check",
            score: null,
            status: res.ptr.analysis.error
              ? { tone: "neutral" as Tone, text: "Unavailable" }
              : !res.ptr.exists
                ? { tone: "neutral" as Tone, text: "Not applicable" }
                : res.ptr.score === res.ptr.max_score
                  ? { tone: "pass" as Tone, text: "Matches" }
                  : { tone: "warn" as Tone, text: `${res.ptr.max_score - res.ptr.score} issue(s)` },
            body: <PtrDetail report={r} />,
          },
        ]
      : []),
    {
      key: "blacklist",
      title: "Reputation & blocklists",
      sub: `${res.blacklist.analysis.ips_checked ?? 0} MX IPs checked against DNS blocklists`,
      score: null,
      status: listed ? { tone: "fail", text: `Listed (${listed})` } : { tone: "info", text: "Clean" },
      body: <BlacklistDetail report={r} />,
    },
  ];
}

function Inspection({ report }: { report: ScanReport }) {
  const sections = useMemo(() => buildSections(report), [report]);
  const [open, setOpen] = useState<Set<string>>(() => new Set(["spf"]));
  const allOpen = open.size === sections.length;

  useEffect(() => {
    const openFromHash = () => {
      const m = window.location.hash.match(/^#inspect-(\w+)/);
      if (m) setOpen((s) => new Set(s).add(m[1]));
    };
    const openFromEvent = (e: Event) => setOpen((s) => new Set(s).add((e as CustomEvent<string>).detail));
    openFromHash();
    window.addEventListener("hashchange", openFromHash);
    window.addEventListener("mg:inspect", openFromEvent);
    return () => {
      window.removeEventListener("hashchange", openFromHash);
      window.removeEventListener("mg:inspect", openFromEvent);
    };
  }, []);

  return (
    <section className="mt-14">
      <Reveal>
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-[28px] font-semibold tracking-tight text-white">
              <SplitReveal text="Deep protocol inspection" />
            </h2>
            <p className="mt-1 text-[14px] text-ink-muted">Parsed records, SPF mechanism tree, DKIM keys and mail server health.</p>
          </div>
          <button
            className="text-[13px] font-medium text-violet-soft hover:text-white print:hidden"
            onClick={() => setOpen(allOpen ? new Set() : new Set(sections.map((s) => s.key)))}
          >
            {allOpen ? "Collapse all" : "Expand all"}
          </button>
        </div>
      </Reveal>
      <div className="flex flex-col gap-3">
        {sections.map((s) => {
          const isOpen = open.has(s.key);
          const scoreCls = s.score === null ? "" : s.score >= 85 ? "text-pass" : s.score >= 60 ? "text-sky" : s.score > 0 ? "text-pink-soft" : "text-ink-dim";
          const dot = s.status.tone === "pass" ? "bg-pass" : s.status.tone === "info" ? "bg-sky" : s.status.tone === "warn" ? "bg-warn" : s.status.tone === "fail" ? "bg-fail-ink" : "bg-ink-dim";
          return (
            <Reveal key={s.key}>
              <div id={`inspect-${s.key}`} className="glass scroll-mt-24 overflow-hidden rounded-2xl">
                <button
                  className="flex w-full items-center gap-4 px-5 py-5 text-left transition-colors hover:bg-white/[0.02] sm:px-7"
                  onClick={() =>
                    setOpen((prev) => {
                      const next = new Set(prev);
                      if (next.has(s.key)) next.delete(s.key);
                      else next.add(s.key);
                      return next;
                    })
                  }
                  aria-expanded={isOpen}
                >
                  <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${dot} shadow-[0_0_10px_currentColor]`} />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2.5">
                      <span className="font-display text-[16px] font-semibold text-white">{s.title}</span>
                      <Badge tone={s.status.tone}>{s.status.text}</Badge>
                    </span>
                    <span className="mt-1 block truncate text-[12.5px] text-ink-dim">{s.sub}</span>
                  </span>
                  {s.score !== null && <span className={`hidden font-mono text-lg sm:block ${scoreCls}`}>{s.score}/100</span>}
                  <ChevronDown className={`h-5 w-5 shrink-0 text-ink-muted transition-transform duration-300 print:hidden ${isOpen ? "rotate-180" : ""}`} />
                </button>
                {/* perspective lives on the parent so the settled panel carries no transform */}
                <div className="[perspective:900px] print:![perspective:none]">
                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div
                      initial={{ height: 0, opacity: 0, rotateX: -15 }}
                      animate={{ height: "auto", opacity: 1, rotateX: 0 }}
                      exit={{ height: 0, opacity: 0, rotateX: -15 }}
                      transition={{ duration: 0.5, ease: EASE }}
                      style={{ transformOrigin: "top" }}
                      className="overflow-hidden print:!transform-none"
                    >
                      <div data-inspect-body className="border-t border-white/[0.05] bg-black/20 px-5 py-6 sm:px-7">
                        {s.body}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
                </div>
                {/* Collapsed on screen, but the PDF report shows every protocol's detail */}
                {!isOpen && (
                  <div data-inspect-body className="hidden border-t border-white/[0.05] bg-black/20 px-5 py-6 sm:px-7 print:block">
                    {s.body}
                  </div>
                )}
              </div>
            </Reveal>
          );
        })}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                               */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/* Movable sections                                                   */
/* ------------------------------------------------------------------ */

const SECTIONS = {
  overview: "Score and breakdown",
  severity: "Issue summary",
  fixes: "Priority fixes",
  rollout: "DMARC rollout",
  records: "Suggested records",
  inspection: "Protocol inspection",
  live: "Live DNS check",
} as const;
type SectionId = keyof typeof SECTIONS;
const SECTION_IDS = Object.keys(SECTIONS) as SectionId[];

/** A report section the reader can drag by its handle, or move with ↑/↓ on the focused handle. */
function SectionItem({ id, onMove, className = "", children }: { id: SectionId; onMove: (by: number) => void; className?: string; children: ReactNode }) {
  const controls = useDragControls();
  return (
    // flow-root keeps the section's top margin inside the item, which is where the handle sits
    <Reorder.Item as="div" value={id} dragListener={false} dragControls={controls} data-section={id} className={`relative flow-root ${className}`}>
      <button
        type="button"
        aria-label={`Move ${SECTIONS[id]}`}
        title="Drag to move, or focus and press ↑ / ↓"
        onPointerDown={(e) => controls.start(e)}
        onKeyDown={(e) => {
          if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
          e.preventDefault();
          onMove(e.key === "ArrowUp" ? -1 : 1);
        }}
        className="absolute right-0 top-0 z-10 grid h-6 w-9 cursor-grab touch-none place-items-center rounded-md text-ink-dim transition-colors hover:bg-white/5 hover:text-white active:cursor-grabbing print:hidden"
      >
        <GripHorizontal className="h-4 w-4" />
      </button>
      {children}
    </Reorder.Item>
  );
}

export default function Results() {
  const { domain = "" } = useParams();
  const [params] = useSearchParams();
  const d = decodeURIComponent(domain).toLowerCase();
  const selectors = useMemo(
    () =>
      (params.get("selector") ?? "")
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean),
    [params],
  );
  const { data, error, loading, rescan } = useScan(d, selectors);
  const navigate = useNavigate();
  const push = useToast();
  const wasLoading = useRef(false);
  const layout = useSectionOrder(SECTION_IDS);
  const moveSection = (id: SectionId, by: number) => {
    layout.move(id, by);
    // Reordering moves the DOM node, which drops focus; keep it on the handle for the next key press
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-section="${id}"] > button`)?.focus());
  };
  usePageTitle(data ? `${data.domain} — ${data.overall.overall_score}/100` : d);

  useEffect(() => {
    if (wasLoading.current && !loading && data && !error) push(`Rescanned ${data.domain}`);
    wasLoading.current = loading && !!data;
  }, [loading, data, error, push]);

  if (error && !data) {
    return (
      <div className="px-4 py-20">
        <ErrorPanel
          title={error.status === 429 ? "Slow down a little" : error.status === 400 ? "That domain can't be scanned" : "Scan failed"}
          message={error.message}
          action={
            <>
              <button className="btn btn-glass h-10 px-4 text-[13px]" onClick={() => navigate("/")}>
                Try another domain
              </button>
              {error.status !== 400 && (
                <button className="btn btn-primary h-10 px-4 text-[13px]" onClick={rescan}>
                  Retry <ArrowRight className="h-4 w-4" />
                </button>
              )}
            </>
          }
        />
      </div>
    );
  }

  if (!data) return <Scanning domain={d} />;

  return (
    <div key={data.domain} className="mx-auto max-w-[1440px] min-[1920px]:max-w-[1680px] px-4 pt-8 sm:px-6 lg:px-12">
      <PrintSummary report={data} />
      <Header report={data} onRescan={rescan} rescanning={loading} />
      {error && <p className="mt-3 text-center text-[13px] text-fail-ink">Rescan failed: {error.message}</p>}

      {layout.customised && (
        <div className="mt-3 flex print:hidden">
          {/* Left side: the top section's drag handle sits on the right */}
          <button type="button" onClick={layout.reset} className="label-tech text-ink-dim hover:text-white">
            Reset layout
          </button>
        </div>
      )}

      <Reorder.Group as="div" axis="y" values={layout.order} onReorder={layout.setOrder}>
        {layout.order.map((id) => {
          const move = (by: number) => moveSection(id as SectionId, by);
          switch (id as SectionId) {
            case "overview":
              return (
                <SectionItem key={id} id="overview" onMove={move}>
                  {/* print:block: Firefox moves a whole grid to the next page instead of splitting it */}
                  <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] print:block print:space-y-6">
                    <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: EASE }}>
                      <Tilt max={4} className="h-full">
                        <ScorePanel report={data} />
                      </Tilt>
                    </motion.div>
                    <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: EASE, delay: 0.08 }}>
                      <Tilt max={3} className="h-full">
                        <Breakdown report={data} />
                      </Tilt>
                    </motion.div>
                  </div>
                </SectionItem>
              );
            case "severity":
              return (
                <SectionItem key={id} id="severity" onMove={move}>
                  <motion.div className="mt-8" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.25 }}>
                    <SeverityStrip report={data} />
                  </motion.div>
                </SectionItem>
              );
            case "fixes":
              return (
                <SectionItem key={id} id="fixes" onMove={move}>
                  <Tilt max={1}>
                    <Fixes report={data} />
                  </Tilt>
                </SectionItem>
              );
            case "rollout":
              return (
                <SectionItem key={id} id="rollout" onMove={move}>
                  <Tilt max={2}>
                    <Rollout report={data} />
                  </Tilt>
                </SectionItem>
              );
            case "records":
              return (
                <SectionItem key={id} id="records" onMove={move}>
                  <Tilt max={2}>
                    <SuggestedRecords records={data.generated_records ?? []} domain={data.domain} />
                  </Tilt>
                </SectionItem>
              );
            case "inspection":
              return (
                <SectionItem key={id} id="inspection" onMove={move}>
                  <Inspection report={data} />
                </SectionItem>
              );
            case "live":
              return (
                <SectionItem key={id} id="live" onMove={move}>
                  <Propagation domain={data.domain} selector={data.results.dkim.analysis.strongest_selector ?? selectors[0]} />
                </SectionItem>
              );
          }
        })}
      </Reorder.Group>
      <PrintAppendix report={data} />
    </div>
  );
}
