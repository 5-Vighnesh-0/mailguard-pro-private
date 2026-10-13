import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Crown,
  Download,
  Info,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Share2,
  SquareTerminal,
  Wrench,
  X,
  XCircle,
} from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import PageHero, { HERO_TITLE } from "../components/PageHero";
import { Badge, Card, CopyButton, CountUp, DoneIcon, Reveal, RiseText, Skeleton, Tilt, useToast, pillSpring, useFlash } from "../components/ui";
import heroPhoto from "../assets/pages/compare.webp";
import { ApiError, looksLikeDomain, normalizeDomain } from "../lib/api";
import { copyText, dmarcTone, downloadFile, gradeTone, initials, toCsv, toneHex, toneText, type Tone } from "../lib/format";
import type { ScanReport } from "../lib/types";
import { usePageTitle } from "../lib/usePageTitle";
import { fetchScan, peekScan } from "../lib/useScan";

const MAX = 4;
const EASE = [0.16, 1, 0.3, 1] as const;

const PRESETS = [
  { label: "Payments", domains: ["stripe.com", "paypal.com", "adobe.com"] },
  { label: "Dev platforms", domains: ["github.com", "discord.com", "slack.com"] },
  { label: "Big tech", domains: ["google.com", "microsoft.com", "apple.com", "amazon.com"] },
];

type Entry = { data?: ScanReport; error?: ApiError };
type Cell = { text: string; tone: Tone; note?: string; ok: boolean | null };

function rows(r: ScanReport): Record<string, Cell> {
  const res = r.results;
  const spf = res.spf.analysis;
  const lookups = spf.lookup_count ?? 0;
  const limit = spf.lookup_limit ?? 10;
  const pol = res.dmarc.analysis.policy;
  const bl = res.blacklist?.analysis;
  const listed = bl?.blacklisted?.length ?? 0;
  return {
    spf: !res.spf.exists
      ? { text: "Missing", tone: "fail", ok: false, note: "No SPF record published." }
      : {
          text: `${lookups} / ${limit}${lookups >= limit ? " max" : ""}`,
          tone: lookups >= limit ? "fail" : lookups >= 8 ? "warn" : "pass",
          ok: lookups < limit,
          note: res.spf.raw_record.length > 70 ? `${res.spf.raw_record.slice(0, 70)}…` : res.spf.raw_record,
        },
    dmarc: !res.dmarc.exists
      ? { text: "Missing", tone: "fail", ok: false, note: "Anyone can spoof this domain." }
      : { text: `p=${pol}${res.dmarc.analysis.percentage !== 100 ? ` pct=${res.dmarc.analysis.percentage}` : ""}`, tone: dmarcTone(pol), ok: pol === "reject", note: pol === "reject" ? "Spoofed mail is rejected." : pol === "quarantine" ? "Spoofed mail goes to junk." : "Monitoring only. Nothing is blocked." },
    dkim: !res.dkim.exists
      ? { text: "Not found", tone: "neutral", ok: false, note: "No key on common selectors." }
      : { text: `${res.dkim.analysis.best_key_length ?? "?"}-bit ${(res.dkim.analysis.key_type ?? "").toUpperCase()}`, tone: (res.dkim.analysis.best_key_length ?? 0) >= 2048 ? "info" : "warn", ok: (res.dkim.analysis.best_key_length ?? 0) >= 2048, note: `selector: ${res.dkim.analysis.strongest_selector ?? "?"}` },
    mx: !res.mx.exists
      ? { text: "No MX", tone: "fail", ok: false }
      : { text: `${res.mx.analysis.server_count ?? 0} host${res.mx.analysis.server_count === 1 ? "" : "s"}`, tone: res.mx.analysis.redundant ? "info" : "warn", ok: !!res.mx.analysis.redundant, note: res.mx.analysis.mx_servers?.[0]?.server },
    blacklist: !bl || bl.error
      ? { text: "Unavailable", tone: "neutral", ok: null }
      : listed
        ? { text: `Listed (${listed})`, tone: "fail", ok: false }
        : { text: "Clean", tone: "info", ok: true, note: `${bl.ips_checked ?? 0} IPs checked` },
  };
}

const MATRIX = [
  { key: "spf", name: "SPF lookups", rfc: "RFC 7208 · DNS recursion" },
  { key: "dmarc", name: "DMARC policy", rfc: "RFC 7489 · Enforcement" },
  { key: "dkim", name: "DKIM key", rfc: "RFC 6376 · Signatures" },
  { key: "mx", name: "MX redundancy", rfc: "RFC 5321 · Inbound" },
  { key: "blacklist", name: "Blocklists", rfc: "DNSBL reputation" },
] as const;

function procurement(score: number): { label: string; tone: Tone; icon: typeof CheckCircle2; text: string } {
  if (score >= 80) return { label: "Meets baseline", tone: "info", icon: CheckCircle2, text: "Strong authentication posture. No blocking issues." };
  if (score >= 60) return { label: "Conditional", tone: "pink", icon: Info, text: "Acceptable with follow-up on the listed fixes." };
  return { label: "Action required", tone: "fail", icon: XCircle, text: "Core protections are missing or unenforced." };
}

// Score bar for the race: all start together, each with its own speed; ends at the exact value
function RaceBar({ pct, tone, lane }: { pct: number; tone: Tone; lane: number }) {
  const reduce = useReducedMotion();
  const w = `${Math.max(0, Math.min(100, pct))}%`;
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
      <motion.div
        className="h-full rounded-full print:!w-(--pct)"
        style={{ "--pct": w, background: `linear-gradient(90deg, ${toneHex[tone]}bb, ${toneHex[tone]})`, boxShadow: pct > 0 ? `0 0 12px ${toneHex[tone]}55` : "none" } as React.CSSProperties}
        initial={{ width: "0%" }}
        whileInView={{ width: w }}
        viewport={{ once: true }}
        transition={reduce ? { duration: 0 } : { duration: 0.9 + lane * 0.35, delay: 0.25 + lane * 0.08, ease: [0.45, 0, 0.2, 1] }}
      />
    </div>
  );
}

/** Two domains head to head: big scores either side of the VS mark, and a tug bar that splits by score. */
function Versus({ a, b }: { a: ScanReport; b: ScanReport }) {
  const reduce = useReducedMotion();
  const sa = a.overall.overall_score;
  const sb = b.overall.overall_score;
  const share = sa + sb ? sa / (sa + sb) : 0.5;
  const side = (r: ScanReport, align: string) => {
    const tone = gradeTone(r.overall.grade);
    return (
      <div className={align}>
        <p className="truncate font-mono text-[13px] text-ink-muted sm:text-[15px]">{r.domain}</p>
        <p className={`display-wide mt-1 font-display text-[clamp(3rem,2rem+4vw,6rem)] font-extrabold leading-none tracking-[-0.05em] tabular-nums ${toneText[tone]}`}>
          <CountUp value={r.overall.overall_score} />
        </p>
        <p className="mt-1 font-mono text-[12px] text-ink-dim">Grade {r.overall.grade}</p>
      </div>
    );
  };
  return (
    <figure role="img" aria-label={`${a.domain} scores ${sa}, ${b.domain} scores ${sb}`} className="glass relative mt-10 overflow-hidden rounded-3xl px-5 py-7 sm:px-10 sm:py-9">
      <div aria-hidden className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-4 sm:gap-8">
        {side(a, "min-w-0")}
        <motion.span
          className="grid h-14 w-14 rotate-45 place-items-center rounded-xl border-2 border-signal bg-void shadow-[0_0_30px_-6px_rgb(212_255_63_/_0.6)] sm:h-20 sm:w-20"
          initial={reduce ? false : { scale: 2, opacity: 0 }}
          whileInView={{ scale: 1, opacity: 1 }}
          viewport={{ once: true }}
          transition={{ type: "spring", stiffness: 260, damping: 16, delay: 0.2 }}
        >
          <span className="-rotate-45 font-display text-lg font-extrabold text-signal sm:text-2xl">VS</span>
        </motion.span>
        {side(b, "min-w-0 text-right")}
      </div>
      <div aria-hidden className="relative mt-7 flex h-2.5 overflow-hidden rounded-full bg-white/[0.06]">
        <motion.div
          className="h-full origin-left rounded-l-full"
          style={{ width: "100%", background: toneHex[gradeTone(a.overall.grade)] }}
          initial={reduce ? false : { scaleX: 0.5 }}
          whileInView={{ scaleX: share }}
          viewport={{ once: true }}
          transition={{ type: "spring", stiffness: 70, damping: 14, delay: 0.35 }}
        />
        <span className="absolute inset-y-0 left-1/2 w-px bg-white/40" />
      </div>
    </figure>
  );
}

const NoTilt = ({ className, children }: { className?: string; children: React.ReactNode }) => <div className={className}>{children}</div>;

function AddDomain({ onAdd, disabled }: { onAdd: (d: string) => void; disabled: boolean }) {
  const [editing, setEditing] = useState(false);
  const [v, setV] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const d = normalizeDomain(v);
    if (!looksLikeDomain(d)) {
      setErr("Enter a valid domain");
      return;
    }
    onAdd(d);
    setV("");
    setErr(null);
    setEditing(false);
  };
  if (disabled) return null;
  return (
    <div className="flex min-h-[84px] items-center justify-center rounded-2xl border border-dashed border-white/10 bg-white/[0.015] p-3 transition-colors hover:border-violet/40">
      {editing ? (
        <form onSubmit={submit} className="w-full">
          <div className="flex gap-2">
            <input autoFocus value={v} onChange={(e) => setV(e.target.value)} onBlur={() => !v && setEditing(false)} placeholder="domain.com" className="input h-10 px-3 font-mono text-[13px]" aria-label="Domain to add" />
            <button className="btn btn-primary h-10 w-10 shrink-0" aria-label="Add">
              <Check className="h-4 w-4" />
            </button>
          </div>
          {err && <p className="mt-1 text-[11.5px] text-fail-ink">{err}</p>}
        </form>
      ) : (
        <button onClick={() => setEditing(true)} className="press flex items-center gap-3 text-[13px] text-ink-muted hover:text-white">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-white/[0.06]">
            <Plus className="h-4 w-4" />
          </span>
          Add domain (max {MAX})
        </button>
      )}
    </div>
  );
}

export default function Compare() {
  usePageTitle("Compare domains");
  const reduce = useReducedMotion();
  const [params, setParams] = useSearchParams();
  const push = useToast();
  const domains = useMemo(
    () =>
      Array.from(
        new Set(
          (params.get("d") ?? "")
            .split(",")
            .map((s) => normalizeDomain(s))
            .filter(looksLikeDomain),
        ),
      ).slice(0, MAX),
    [params],
  );
  const [entries, setEntries] = useState<Record<string, Entry>>(() => Object.fromEntries(domains.map((d) => [d, { data: peekScan(d) }])));
  const [filter, setFilter] = useState<"all" | "diff" | "fail">("all");

  useEffect(() => {
    domains.forEach((d) => {
      if (entries[d]?.data || entries[d]?.error) return;
      fetchScan(d)
        .then((data) => setEntries((e) => ({ ...e, [d]: { data } })))
        .catch((error: unknown) => setEntries((e) => ({ ...e, [d]: { error: error instanceof ApiError ? error : new ApiError(String(error), 0) } })));
    });
  }, [domains]);

  const setDomains = (next: string[]) => setParams(next.length ? { d: next.join(",") } : {}, { replace: true });

  const loaded = domains.map((d) => entries[d]?.data).filter((x): x is ScanReport => !!x);
  const allLoaded = loaded.length === domains.length && domains.length > 0;
  const best = loaded.length ? loaded.reduce((a, b) => (b.overall.overall_score > a.overall.overall_score ? b : a)) : null;
  const worst = loaded.length > 1 ? loaded.reduce((a, b) => (b.overall.overall_score < a.overall.overall_score ? b : a)) : null;
  const cellMap = useMemo(() => Object.fromEntries(loaded.map((r) => [r.domain, rows(r)])), [loaded]);

  const matrix = MATRIX.filter((m) => {
    if (!allLoaded || filter === "all") return true;
    const cells = loaded.map((r) => cellMap[r.domain][m.key]);
    if (filter === "diff") return new Set(cells.map((c) => c.text)).size > 1;
    return cells.some((c) => c.ok === false);
  });

  const diffCount = allLoaded ? MATRIX.filter((m) => new Set(loaded.map((r) => cellMap[r.domain][m.key].text)).size > 1).length : 0;
  const failCount = allLoaded ? MATRIX.filter((m) => loaded.some((r) => cellMap[r.domain][m.key].ok === false)).length : 0;

  const [exported, flashExported] = useFlash();
  const [shared, flashShared] = useFlash();
  const exportMatrix = () => {
    flashExported();
    downloadFile(
      "mailguard-compare.csv",
      toCsv([["protocol", ...loaded.map((r) => r.domain)], ["score", ...loaded.map((r) => r.overall.overall_score)], ["grade", ...loaded.map((r) => r.overall.grade)], ...MATRIX.map((m) => [m.name, ...loaded.map((r) => cellMap[r.domain][m.key].text)])]),
      "text/csv",
    );
  };

  const patchTarget = worst ?? (loaded.length === 1 ? loaded[0] : null);
  const patchLines = patchTarget?.recommendations.slice(0, 4) ?? [];

  return (
    <div className="mx-auto max-w-[1440px] min-[1920px]:max-w-[1680px] px-4 sm:px-6 lg:px-12">
      <PageHero photo={heroPhoto} position="70% 50%" eyebrow="Vendor risk · Side-by-side audit" className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-3xl">
          <h1 className={HERO_TITLE}>
            <RiseText parts={[["Compare domain ", "text-hero"], ["security side by side", "text-gradient"]]} />
          </h1>
          <p className="mt-4 text-[16px] leading-relaxed text-ink-muted">Compare vendors, benchmark yourself against peers, or check every protocol in one matrix before you approve an integration.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-secondary h-10 px-4 text-[13px]" disabled={!allLoaded} onClick={exportMatrix}>
            <DoneIcon done={exported}>
              <Download className="h-4 w-4" />
            </DoneIcon>{" "}
            Export matrix
          </button>
          <button
            className="btn btn-primary h-10 px-4 text-[13px]"
            disabled={!domains.length}
            onClick={async () => {
              if (await copyText(window.location.href)) {
                flashShared();
                push("Comparison link copied");
              }
            }}
          >
            <DoneIcon done={shared}>
              <Share2 className="h-4 w-4" />
            </DoneIcon>{" "}
            Share link
          </button>
        </div>
      </PageHero>

      {/* Slots */}
      <section className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <AnimatePresence initial={false}>
          {domains.map((d) => {
            const e = entries[d];
            const r = e?.data;
            return (
              <motion.div key={d} layout initial={{ opacity: 0, scale: 0.4, rotate: -14, y: -24 }} animate={{ opacity: 1, scale: 1, rotate: 0, y: 0 }} exit={{ opacity: 0, scale: 0.5, rotate: 10 }} transition={{ type: "spring", stiffness: 260, damping: 18 }}>
                <div className="glass flex min-h-[84px] items-center gap-3 rounded-2xl p-3">
                  <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg font-mono text-[11px] font-bold ${r ? `bg-white/[0.06] ${toneText[gradeTone(r.overall.grade)]}` : "bg-white/[0.04] text-ink-dim"}`}>{initials(d)}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-mono text-[14px] text-white">{d}</p>
                    <p className="label-tech text-ink-dim">{r ? (r === best && loaded.length > 1 ? "Top scorer" : "Scanned") : e?.error ? <span className="text-fail-ink">Failed</span> : "Scanning…"}</p>
                  </div>
                  {r ? (
                    <span className={`rounded-full border px-2 py-0.5 text-center font-mono text-[11px] leading-tight ${toneText[gradeTone(r.overall.grade)]} border-white/15`}>
                      {r.overall.overall_score}
                      <br />/{r.overall.grade}
                    </span>
                  ) : !e?.error ? (
                    <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/10 border-t-violet-soft" />
                  ) : null}
                  <button aria-label={`Remove ${d}`} onClick={() => setDomains(domains.filter((x) => x !== d))} className="press rounded-md p-1 text-ink-dim hover:bg-white/5 hover:text-white">
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
        <AddDomain disabled={domains.length >= MAX} onAdd={(d) => !domains.includes(d) && setDomains([...domains, d])} />
      </section>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <span className="mr-1 label-tech text-ink-dim">Presets:</span>
        {PRESETS.map((p) => {
          const on = p.domains.join(",") === domains.join(",");
          return (
            <button
              key={p.label}
              onClick={() => setDomains(p.domains)}
              className={`press rounded-lg border px-3 py-1.5 font-mono text-[12px] transition-colors ${on ? "border-violet/50 bg-violet/15 text-violet-soft" : "border-white/[0.06] bg-white/[0.03] text-ink-muted hover:text-white"}`}
            >
              {p.label} <span className="text-ink-dim">({p.domains.map((x) => x.split(".")[0]).join(" vs ")})</span>
            </button>
          );
        })}
        {domains.length > 0 && (
          <button onClick={() => setDomains([])} className="press ml-auto label-tech text-ink-dim hover:text-white">
            Clear all
          </button>
        )}
      </div>

      {domains.length === 0 && (
        <Reveal className="mt-12">
          <Card className="mx-auto max-w-xl p-10 text-center">
            <ShieldCheck className="mx-auto h-10 w-10 text-violet-soft" />
            <h2 className="mt-4 font-display text-xl font-semibold text-white">Add two or more domains to compare</h2>
            <p className="mt-2 text-[14px] text-ink-muted">Use the + slot above or pick a preset. Each domain gets a full 9-layer scan.</p>
          </Card>
        </Reveal>
      )}

      {loaded.length === 2 && domains.length === 2 && <Versus a={loaded[0]} b={loaded[1]} />}

      {/* Entity cards */}
      {domains.length > 0 && (
        <section className={`mt-10 grid gap-5 ${domains.length === 1 ? "md:grid-cols-1 lg:max-w-md" : domains.length === 2 ? "md:grid-cols-2" : domains.length === 3 ? "md:grid-cols-3" : "md:grid-cols-2 xl:grid-cols-4"}`}>
          {domains.map((d, i) => {
            const e = entries[d];
            const r = e?.data;
            if (e?.error)
              return (
                <Card key={d} className="flex flex-col items-center justify-center gap-3 p-8 text-center">
                  <AlertTriangle className="h-6 w-6 text-fail-ink" />
                  <p className="font-mono text-white">{d}</p>
                  <p className="text-[13px] text-ink-muted">{e.error.message}</p>
                </Card>
              );
            if (!r) return <Skeleton key={d} className="h-[420px] rounded-3xl" />;
            const tone = gradeTone(r.overall.grade);
            const c = rows(r);
            const isBest = r === best && loaded.length > 1;
            const Lean = isBest ? Tilt : NoTilt;
            const top = r.recommendations[0];
            const serious = r.severity_counts.critical + r.severity_counts.high;
            return (
              <motion.div key={d} initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.55, ease: EASE, delay: i * 0.06 }}>
                <Lean className="h-full">
                <Card hover className={`relative flex h-full flex-col overflow-hidden p-6 ${isBest ? "border-sky/30" : ""}`}>
                  {isBest && <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-sky to-transparent" />}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className={`flex items-center gap-1.5 label-tech ${isBest ? "text-sky-soft" : "text-ink-dim"}`}>
                        {isBest && <ShieldCheck className="h-3.5 w-3.5" />}
                        {isBest ? "Recommended baseline" : "Audited domain"}
                      </p>
                      <h3 className="mt-1.5 truncate font-display text-2xl font-extrabold tracking-[-0.02em] text-white">{r.domain}</h3>
                    </div>
                    <div className="text-right">
                      {isBest && (
                        <motion.span
                          data-testid="crown"
                          aria-hidden
                          className="mb-1.5 ml-auto grid h-7 w-7 place-items-center rounded-full bg-sky/15 text-sky-soft"
                          initial={{ scale: 0, rotate: -30 }}
                          animate={reduce ? { scale: 1, rotate: 0 } : { scale: 1, rotate: 0, boxShadow: ["0 0 6px #7dd3fc55", "0 0 18px #7dd3fcaa", "0 0 6px #7dd3fc55"] }}
                          transition={reduce ? { duration: 0 } : { scale: { type: "spring", delay: 0.5 }, rotate: { type: "spring", delay: 0.5 }, boxShadow: { duration: 2.4, repeat: Infinity, ease: "easeInOut" } }}
                        >
                          <Crown className="h-4 w-4" />
                        </motion.span>
                      )}
                      <Badge tone={tone} className="!h-7 !text-[12px]">
                        Grade {r.overall.grade}
                      </Badge>
                      <p className="mt-1.5 font-mono text-[11px] text-ink-dim">{r.overall.overall_score} / 100</p>
                    </div>
                  </div>
                  <div className="mt-4">
                    <RaceBar pct={r.overall.overall_score} tone={tone} lane={i} />
                  </div>
                  <dl className="mt-5 flex flex-col divide-y divide-white/[0.05]">
                    {(["spf", "dkim", "dmarc", "mx"] as const).map((k) => (
                      <div key={k} className="flex items-center justify-between gap-3 py-2.5">
                        <dt className="text-[13px] text-ink-muted">{MATRIX.find((m) => m.key === k)!.name}</dt>
                        <dd>
                          <Badge tone={c[k].tone} keepCase>{c[k].text}</Badge>
                        </dd>
                      </div>
                    ))}
                  </dl>
                  {top ? (
                    <div className={`mt-4 rounded-xl border p-3.5 ${serious ? "border-fail/25 bg-fail/[0.07]" : "border-white/[0.06] bg-white/[0.03]"}`}>
                      <p className={`flex items-center gap-2 text-[13.5px] font-semibold ${serious ? "text-fail-ink" : "text-sky-soft"}`}>
                        {serious ? <ShieldAlert className="h-4 w-4" /> : <Info className="h-4 w-4" />} {serious ? "Top risk" : "Top recommendation"}
                      </p>
                      <p className="mt-1 text-[12.5px] leading-relaxed text-ink-muted">{top.description}</p>
                    </div>
                  ) : (
                    <div className="mt-4 rounded-xl border border-pass/25 bg-pass/[0.07] p-3.5 text-[13px] text-pass">No issues found.</div>
                  )}
                  <div className="mt-auto flex items-center justify-between border-t border-white/[0.05] pt-4">
                    <span className={`flex items-center gap-1.5 label-tech ${serious ? "text-pink-soft" : "text-sky-soft"}`}>
                      <Wrench className="h-3.5 w-3.5" /> {r.recommendations.length} fix{r.recommendations.length === 1 ? "" : "es"}
                    </span>
                    <Link to={`/results/${r.domain}`} className="flex items-center gap-1 text-[13px] text-ink hover:text-violet-soft">
                      Full report <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </Card>
                </Lean>
              </motion.div>
            );
          })}
        </section>
      )}

      {/* Diff matrix */}
      {loaded.length > 0 && (
        <Reveal className="mt-10">
          <Card className="p-4 sm:p-8">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h2 className="flex items-center gap-2.5 font-display text-2xl font-extrabold tracking-[-0.025em] text-white sm:text-[32px]">
                  <SquareTerminal className="h-6 w-6 text-violet-soft" /> Protocol diff matrix
                </h2>
                <p className="mt-1 text-[13.5px] text-ink-muted">Every protocol for every domain, side by side.</p>
              </div>
              <div className="flex rounded-xl border border-white/[0.06] bg-black/30 p-1">
                {(
                  [
                    ["all", `Show all (${MATRIX.length})`],
                    ["diff", `Differences (${diffCount})`],
                    ["fail", `Failures (${failCount})`],
                  ] as const
                ).map(([k, label]) => (
                  <button key={k} onClick={() => setFilter(k)} className={`press relative rounded-lg px-3 py-1.5 text-[12.5px] font-medium ${filter === k ? "text-white" : "text-ink-muted hover:text-white"}`}>
                    {filter === k && <motion.span layoutId="matrix-filter" className="seg-pill absolute inset-0 rounded-lg" transition={pillSpring} />}
                    <span className="relative">{label}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="scrollbar-thin mt-6 overflow-x-auto">
              <table className="w-full text-left" style={{ minWidth: 220 + loaded.length * 220 }}>
                <thead>
                  <tr className="label-tech text-ink-dim">
                    <th className="rounded-l-xl bg-white/[0.03] px-4 py-3.5 font-medium">Protocol</th>
                    {loaded.map((r) => (
                      <th key={r.domain} className="bg-white/[0.03] px-4 py-3.5 font-medium">
                        {r.domain}
                      </th>
                    ))}
                    <th className="rounded-r-xl bg-white/[0.03] px-4 py-3.5 text-right font-medium">Delta</th>
                  </tr>
                </thead>
                <tbody>
                  {/* initial must stay on: initial={false} would also skip the cells' wave */}
                  <AnimatePresence>
                    {matrix.map((m, ri) => {
                      const cells = loaded.map((r) => cellMap[r.domain][m.key]);
                      const same = new Set(cells.map((c) => c.text)).size === 1;
                      const anyFail = cells.some((c) => c.ok === false);
                      return (
                        <motion.tr key={m.key} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="border-b border-white/[0.04] align-top">
                          <td className="px-4 py-5">
                            <p className="font-display text-[15px] font-semibold text-white">{m.name}</p>
                            <p className="mt-0.5 label-tech text-ink-dim">{m.rfc}</p>
                          </td>
                          {cells.map((c, i) => (
                            <td key={i} className="px-4 py-5">
                              {/* heatmap wave: delay grows along the row+column diagonal */}
                              <motion.span
                                data-testid="matrix-cell"
                                data-delay={(ri + i) * 0.06}
                                className="inline-flex items-center gap-2"
                                initial={reduce ? false : { opacity: 0, scale: 0.5 }}
                                whileInView={{ opacity: 1, scale: 1 }}
                                viewport={{ once: true }}
                                transition={{ duration: 0.4, ease: EASE, delay: (ri + i) * 0.06 }}
                              >
                                <Badge tone={c.tone} keepCase>{c.text}</Badge>
                                {c.ok === true ? <CheckCircle2 className="h-4 w-4 text-sky" /> : c.ok === false ? <XCircle className={`h-4 w-4 ${c.tone === "fail" ? "text-fail-ink" : "text-ink-dim"}`} /> : null}
                              </motion.span>
                              {c.note && <p className="mt-2 max-w-[260px] break-all font-mono text-[11px] leading-relaxed text-ink-dim">{c.note}</p>}
                            </td>
                          ))}
                          <td className="px-4 py-5 text-right">
                            <Badge tone={same ? (anyFail ? "fail" : "neutral") : "pink"}>{same ? (anyFail ? "All fail" : "Aligned") : "Differs"}</Badge>
                          </td>
                        </motion.tr>
                      );
                    })}
                  </AnimatePresence>
                </tbody>
              </table>
              {matrix.length === 0 && <p className="py-10 text-center text-[14px] text-ink-dim">Nothing to show for this filter.</p>}
            </div>
          </Card>
        </Reveal>
      )}

      {/* Verdict + patch */}
      {loaded.length > 0 && (
        <section className="mt-6 grid gap-6 lg:grid-cols-2">
          <Reveal from="left">
            <Card className="flex h-full flex-col p-6 sm:p-8">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 font-display text-xl font-semibold text-white">
                  <ShieldCheck className="h-5 w-5 text-violet-soft" /> Vendor verdict
                </h2>
                <Badge tone="violet">Based on score</Badge>
              </div>
              <p className="mt-3 text-[13.5px] text-ink-muted">A quick go/no-go based on each domain's overall score and protocol coverage.</p>
              <div className="mt-5 flex flex-col gap-2.5">
                {[...loaded]
                  .sort((a, b) => b.overall.overall_score - a.overall.overall_score)
                  .map((r) => {
                    const p = procurement(r.overall.overall_score);
                    const Icon = p.icon;
                    return (
                      <div key={r.domain} className="flex items-center gap-3 rounded-xl border border-white/[0.05] bg-black/25 p-3.5">
                        <Icon className={`h-5 w-5 shrink-0 ${toneText[p.tone]}`} />
                        <div className="min-w-0 flex-1">
                          <p className="font-mono text-[13.5px] text-white">{r.domain}</p>
                          <p className="text-[12px] text-ink-muted">{p.text}</p>
                        </div>
                        <Badge tone={p.tone} className="!normal-case !tracking-normal !font-sans !text-[12px] font-semibold">
                          {p.label}
                        </Badge>
                      </div>
                    );
                  })}
              </div>
            </Card>
          </Reveal>
          <Reveal delay={0.06} from="right">
            <Card className="flex h-full flex-col p-6 sm:p-8">
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 font-display text-xl font-semibold text-white">
                  <SquareTerminal className="h-5 w-5 text-pink-soft" /> Remediation patch
                </h2>
                {patchTarget && <CopyButton text={patchLines.map((l, i) => `// ${i + 1}. ${l.description}\n+ ${l.fix}`).join("\n\n")} label="Copy patch" />}
              </div>
              {patchTarget && (
                <p className="mt-3 text-[13.5px] text-ink-muted">
                  Top fixes to bring <code className="font-mono text-white">{patchTarget.domain}</code>
                  {best && best !== patchTarget ? (
                    <>
                      {" "}
                      closer to <code className="font-mono text-white">{best.domain}</code>
                    </>
                  ) : null}
                  :
                </p>
              )}
              <pre className="scrollbar-thin mt-4 flex-1 overflow-x-auto whitespace-pre-wrap rounded-xl border border-white/[0.06] bg-black/50 p-4 font-mono text-[12.5px] leading-6">
                {patchLines.length === 0 ? (
                  <span className="text-pass">// Nothing to fix. All checks pass.</span>
                ) : (
                  patchLines.map((l, i) => (
                    <div key={i} className="mb-3 last:mb-0">
                      <div className="text-ink-dim">
                        // {i + 1}. {l.description}
                      </div>
                      <div className="text-sky-soft">+ {l.fix}</div>
                    </div>
                  ))
                )}
              </pre>
              <div className="mt-4 flex items-center justify-between label-tech text-ink-dim">
                <span>Sorted by severity</span>
                {patchTarget && (
                  <Link to={`/results/${patchTarget.domain}`} className="flex items-center gap-1 text-violet-soft hover:text-white">
                    All {patchTarget.recommendations.length} fixes <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                )}
              </div>
            </Card>
          </Reveal>
        </section>
      )}
    </div>
  );
}
