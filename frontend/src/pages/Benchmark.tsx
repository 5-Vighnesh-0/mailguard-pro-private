import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { AlertTriangle, ArrowRight, ArrowUpDown, BarChart3, Braces, Download, FlaskConical, KeyRound, Search, ServerCog, ShieldCheck, Stamp } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import PageHero, { HERO_TITLE } from "../components/PageHero";
import { Badge, Bar, Card, CountUp, DoneIcon, ErrorPanel, Reveal, RiseText, Skeleton, SplitReveal, Tilt, stagger, pillSpring, useFlash } from "../components/ui";
import heroPhoto from "../assets/pages/benchmark.webp";
import { api, ApiError } from "../lib/api";
import { dmarcTone, downloadFile, gradeTone, initials, scoreTone, timeAgo, toCsv, toneText } from "../lib/format";
import type { BenchmarkData, BenchmarkRow, Grade } from "../lib/types";
import { usePageTitle } from "../lib/usePageTitle";

const GRADES: Grade[] = ["A", "B", "C", "D", "F"];
type DmarcFilter = "all" | "reject" | "quarantine" | "none";
type SortKey = "score" | "lookups";

function rowNote(r: BenchmarkRow): string {
  if (!r.dmarc_exists) return "No DMARC record";
  if (r.spf_lookups !== null && r.spf_lookups >= r.spf_limit) return "SPF at lookup ceiling";
  if (r.dmarc_policy === "none") return "DMARC not enforced";
  if (r.dmarc_policy === "quarantine") return "DMARC quarantine only";
  if (!r.dkim_exists) return "DKIM not found";
  return "Strong configuration";
}

function Loading({ building }: { building: boolean }) {
  return (
    <div className="mt-10 flex flex-col gap-6">
      <Card className="flex items-center gap-4 p-5">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-white/10 border-t-violet-soft" />
        <p className="text-[14px] text-ink-muted" aria-live="polite">
          {building
            ? "Building the benchmark: scanning 20 domains against live DNS. This page updates by itself in about a minute."
            : "Loading the latest benchmark of 20 well-known domains."}
        </p>
      </Card>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-44 rounded-3xl" />
        ))}
      </div>
      <Skeleton className="h-80 rounded-3xl" />
    </div>
  );
}

export default function Benchmark() {
  usePageTitle("Benchmark");
  const reduce = useReducedMotion();
  const [data, setData] = useState<BenchmarkData | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [q, setQ] = useState("");
  const [dmarc, setDmarc] = useState<DmarcFilter>("all");
  const [grade, setGrade] = useState<Grade | "all">("all");
  const [ceilingOnly, setCeilingOnly] = useState(false);
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "score", dir: -1 });

  const [building, setBuilding] = useState(false);
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    // 503 = the very first build is still running on the server: wait and ask again instead of erroring
    const load = (tries: number) =>
      api.benchmark().then(
        (d) => alive && setData(d),
        (e) => {
          if (!alive) return;
          const err = e instanceof ApiError ? e : new ApiError(String(e), 0);
          if (err.status === 503 && tries < 12) {
            setBuilding(true);
            timer = setTimeout(() => load(tries + 1), 15000);
          } else setError(err);
        },
      );
    load(0);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, []);

  const rows = data?.domains ?? [];
  const n = rows.length;

  const stats = useMemo(() => {
    const count = (f: (r: BenchmarkRow) => boolean) => rows.filter(f).length;
    return {
      spf: count((r) => r.spf_exists),
      dmarc: count((r) => r.dmarc_exists),
      reject: count((r) => r.dmarc_policy === "reject"),
      dkim: count((r) => r.dkim_exists),
      atCeiling: rows.filter((r) => r.spf_lookups !== null && r.spf_lookups >= r.spf_limit),
      unenforced: rows.filter((r) => r.dmarc_policy !== "reject"),
      grades: Object.fromEntries(GRADES.map((g) => [g, count((r) => r.grade === g)])) as Record<Grade, number>,
      avg: n ? Math.round(rows.reduce((s, r) => s + r.score, 0) / n) : 0,
    };
  }, [rows, n]);

  const filtered = useMemo(() => {
    const list = rows.filter((r) => {
      if (q && !r.domain.includes(q.trim().toLowerCase())) return false;
      if (dmarc !== "all" && (r.dmarc_policy ?? "none") !== dmarc) return false;
      if (grade !== "all" && r.grade !== grade) return false;
      if (ceilingOnly && !(r.spf_lookups !== null && r.spf_lookups >= r.spf_limit)) return false;
      return true;
    });
    return [...list].sort((a, b) => {
      const av = sort.key === "score" ? a.score : a.spf_lookups ?? -1;
      const bv = sort.key === "score" ? b.score : b.spf_lookups ?? -1;
      return (av - bv) * sort.dir;
    });
  }, [rows, q, dmarc, grade, ceilingOnly, sort]);

  const [csvDone, flashCsv] = useFlash();
  const [jsonDone, flashJson] = useFlash();
  const exportCsv = () => {
    if (!data) return;
    flashCsv();
    downloadFile(
      "mailguard-benchmark.csv",
      toCsv([
        ["rank", "domain", "score", "grade", "dmarc_policy", "spf_lookups", "dkim_key_bits", "critical", "high", "medium", "low"],
        ...data.domains.map((r, i) => [
          i + 1,
          r.domain,
          r.score,
          r.grade,
          r.dmarc_policy ?? "none",
          r.spf_lookups,
          r.dkim_key_bits,
          r.severity_counts.critical,
          r.severity_counts.high,
          r.severity_counts.medium,
          r.severity_counts.low,
        ]),
      ]),
      "text/csv",
    );
  };

  const toggleSort = (key: SortKey) => setSort((s) => (s.key === key ? { key, dir: (s.dir * -1) as 1 | -1 } : { key, dir: -1 }));

  const STAT_CARDS = [
    { label: "SPF coverage", icon: ServerCog, value: stats.spf, note: `${stats.spf} of ${n} domains publish an SPF record.`, tone: "text-white", accent: "text-pass" },
    { label: "DMARC published", icon: ShieldCheck, value: stats.dmarc, note: "Having a record isn't the same as enforcing it. See strict enforcement →", tone: "text-white", accent: "text-violet-soft" },
    { label: "Strict enforcement", icon: Stamp, value: stats.reject, note: `${stats.reject} of ${n} use p=reject to block spoofed mail outright.`, tone: "text-white", accent: "text-sky-soft" },
    { label: "DKIM found", icon: KeyRound, value: stats.dkim, note: `${stats.dkim} of ${n} publish a DKIM key on a common selector.`, tone: stats.dkim / Math.max(n, 1) < 0.5 ? "text-pink-soft" : "text-white", accent: "text-fail-ink" },
  ];

  const alert =
    stats.atCeiling.length > 0
      ? {
          title: `${stats.atCeiling.length} of ${n} domains are at the SPF lookup ceiling`,
          body: (
            <>
              <span className="font-mono text-violet-soft">{stats.atCeiling.map((r) => r.domain.split(".")[0]).join(", ")}</span> use all 10 DNS lookups RFC 7208 allows.
            </>
          ),
          bullets: ["Adding one more SaaS sender (Zendesk, SendGrid, HubSpot) will cause an immediate PermError.", "Result: legitimate mail silently fails SPF at Gmail and Microsoft 365."],
          action: "Flatten SPF includes",
          filter: () => setCeilingOnly(true),
          rfc: "RFC 7208 § 4.6.4",
        }
      : {
          title: `${stats.unenforced.length} of ${n} domains don't fully enforce DMARC`,
          body: <>These domains publish DMARC but stop short of p=reject, so spoofed mail can still land in junk folders.</>,
          bullets: ["p=quarantine sends failures to spam instead of rejecting them.", "p=none only monitors and blocks nothing."],
          action: "Show quarantine domains",
          filter: () => setDmarc("quarantine"),
          rfc: "RFC 7489 § 6.3",
        };

  return (
    <div className="mx-auto max-w-[1440px] min-[1920px]:max-w-[1680px] px-4 sm:px-6 lg:px-12">
      <PageHero photo={heroPhoto} position="60% 50%" eyebrow={<>Live benchmark · Public DNS <span className="text-ink-dim">· RFC 7208 / 6376 / 7489</span></>} className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-3xl">
          <h1 className={HERO_TITLE}>
            <RiseText parts={[["How the ", "text-hero"], ["top 20 domains", "text-gradient"], [" score", "text-hero"]]} />
          </h1>
          <p className="mt-4 text-[16px] leading-relaxed text-ink-muted">
            Live results from the same engine that scans your domain: SPF lookup depth, DMARC enforcement, DKIM key strength and MX redundancy. Refreshed every 6 hours.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {data && (
            <span className="flex items-center gap-2 rounded-lg border border-white/[0.06] bg-white/[0.03] px-3 py-2 font-mono text-[11px] text-ink-muted">
              <span className="h-1.5 w-1.5 rounded-full bg-pass shadow-[0_0_6px_#3fb950]" /> Updated {timeAgo(data.generated_at)}
            </span>
          )}
          <button className="btn btn-secondary h-10 px-4 text-[13px]" onClick={exportCsv} disabled={!data}>
            <DoneIcon done={csvDone}>
              <Download className="h-4 w-4" />
            </DoneIcon>{" "}
            Export CSV
          </button>
        </div>
      </PageHero>

      {error && (
        <div className="mt-12">
          <ErrorPanel title="Benchmark unavailable" message={error.message} action={<button className="btn btn-secondary h-10 px-4" onClick={() => window.location.reload()}>Retry</button>} />
        </div>
      )}
      {!data && !error && <Loading building={building} />}

      {data && (
        <>
          {/* Stat cards */}
          <motion.section className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4" variants={stagger.container} initial="hidden" animate="show">
            {STAT_CARDS.map((s) => {
              const Icon = s.icon;
              const pct = n ? Math.round((s.value / n) * 100) : 0;
              return (
                <motion.div key={s.label} variants={stagger.item}>
                  <Card hover className="h-full p-6">
                    <div className="flex items-center justify-between">
                      <span className="label-tech text-ink-dim">{s.label}</span>
                      <span className="grid h-8 w-8 place-items-center rounded-lg bg-white/[0.05]">
                        <Icon className={`h-4 w-4 ${s.accent}`} />
                      </span>
                    </div>
                    <div className="mt-6 flex items-baseline gap-2">
                      <span className={`display-wide font-display text-[56px] font-extrabold leading-none tracking-[-0.04em] ${s.tone}`}>
                        <CountUp value={pct} />%
                      </span>
                      <span className={`font-mono text-[11px] ${s.accent}`}>
                        {s.value} / {n}
                      </span>
                    </div>
                    <p className="mt-2 text-[12.5px] leading-relaxed text-ink-muted">{s.note}</p>
                  </Card>
                </motion.div>
              );
            })}
          </motion.section>

          {/* Distribution + alert */}
          <section className="mt-6 grid gap-6 lg:grid-cols-[1.5fr_1fr]">
            <Reveal from="left">
              <Card className="h-full p-6 sm:p-8">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 font-display text-xl font-extrabold tracking-[-0.02em] text-white">
                    <BarChart3 className="h-5 w-5 text-violet-soft" /> Grade distribution
                  </h2>
                  <span className="label-tech text-ink-dim">
                    n = {n} · avg {stats.avg}/100
                  </span>
                </div>
                <div className="mt-7 flex flex-col gap-4">
                  {GRADES.map((g, i) => {
                    const c = stats.grades[g];
                    const tone = gradeTone(g);
                    return (
                      <button key={g} className="group grid grid-cols-[32px_1fr_72px] items-center gap-4 text-left" onClick={() => setGrade(grade === g ? "all" : g)}>
                        <span className={`grid h-8 w-8 place-items-center rounded-lg border font-mono text-[12px] font-bold transition-transform group-hover:scale-110 ${grade === g ? "border-white/30" : "border-white/[0.06]"} bg-white/[0.04] ${toneText[tone]}`}>
                          {g}
                        </span>
                        <Bar pct={n ? (c / n) * 100 : 0} tone={tone} className="h-2.5" delay={i * 0.06} />
                        <span className={`text-right font-mono text-[12px] ${toneText[tone]}`}>
                          {c} <span className="text-ink-dim">({n ? Math.round((c / n) * 100) : 0}%)</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div className="mt-7 flex flex-col gap-1.5 border-t border-white/[0.05] pt-4 font-mono text-[11px] tracking-wide text-ink-dim">
                  <span className="flex items-center gap-2">
                    <span className="h-1.5 w-1.5 rounded-full bg-pass" /> A (90+): enforced policies across the core protocols
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="h-1.5 w-1.5 rounded-full bg-fail-ink" /> F (&lt;60): missing or weak core protection
                  </span>
                </div>
              </Card>
            </Reveal>
            <Reveal delay={0.08} from="right">
              <Card className="relative flex h-full flex-col overflow-hidden p-6 sm:p-8">
                <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-fail/10 blur-3xl" />
                <div className="relative flex flex-wrap items-center justify-between gap-2">
                  <Badge tone="fail">
                    <AlertTriangle className="h-3 w-3" /> Key finding
                  </Badge>
                  <span className="label-tech text-ink-dim">{alert.rfc}</span>
                </div>
                <h2 className="relative mt-5 font-display text-[26px] font-extrabold leading-[1.1] tracking-[-0.02em] text-white">{alert.title}</h2>
                <p className="relative mt-3 text-[14px] leading-relaxed text-ink-muted">{alert.body}</p>
                <div className="relative mt-5 flex flex-col gap-3 rounded-xl border border-white/[0.06] bg-black/30 p-4">
                  {alert.bullets.map((b, i) => (
                    <p key={i} className="flex gap-2.5 text-[12.5px] text-ink">
                      <AlertTriangle className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${i ? "text-warn" : "text-fail-ink"}`} />
                      {b}
                    </p>
                  ))}
                </div>
                <button onClick={alert.filter} className="relative mt-auto flex items-center justify-between pt-6 text-left">
                  <span className="label-tech text-ink-dim">Recommended: {alert.action}</span>
                  <span className="flex items-center gap-1.5 text-[13px] font-medium text-violet-soft hover:text-white">
                    Filter table <ArrowRight className="h-4 w-4" />
                  </span>
                </button>
              </Card>
            </Reveal>
          </section>

          {/* Podium: the three best scorers */}
          {n > 0 && <section aria-hidden data-testid="podium" className="mt-10 grid gap-4 sm:grid-cols-3">
            {rows.slice(0, 3).map((r, i) => (
              <Reveal key={r.domain} delay={i * 0.08}>
                <Tilt max={8}>
                  <Card hover className={`flex items-center gap-4 p-5 sm:p-6 ${i === 0 ? "!border-signal/40 shadow-[0_24px_50px_-30px_rgb(212_255_63_/_0.45)]" : ""}`}>
                    <span className={`display-wide font-display text-[44px] font-extrabold leading-none tracking-[-0.04em] ${i === 0 ? "text-signal" : "text-white/80"}`}>#{i + 1}</span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-mono text-[13.5px] text-white">{r.domain}</div>
                      <div className="text-[11.5px] text-ink-dim">{rowNote(r)}</div>
                    </div>
                    <div className="text-right">
                      <div className="font-display text-3xl font-extrabold tracking-[-0.03em] text-white">{r.score}</div>
                      <span className={`font-mono text-[12px] font-bold ${toneText[gradeTone(r.grade)]}`}>Grade {r.grade}</span>
                    </div>
                  </Card>
                </Tilt>
              </Reveal>
            ))}
          </section>}

          {/* Filters */}
          <Reveal className="mt-6">
            <Card className="flex flex-col gap-3 rounded-2xl p-3 xl:flex-row xl:items-center">
              <label className="relative flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-dim" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search domains (e.g. stripe)" className="input h-10 pl-10 text-[13px]" aria-label="Search domains" />
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 rounded-lg border border-white/[0.06] bg-black/25 p-1">
                  <span className="px-2 label-tech text-ink-dim">DMARC</span>
                  {(["all", "reject", "quarantine", "none"] as DmarcFilter[]).map((f) => (
                    <button key={f} onClick={() => setDmarc(f)} className={`press relative rounded-md px-2.5 py-1 text-[12.5px] capitalize ${dmarc === f ? "text-white" : "text-ink-muted hover:text-white"}`}>
                      {dmarc === f && <motion.span layoutId="dmarc-filter" className="seg-pill absolute inset-0 rounded-md" transition={pillSpring} />}
                      <span className="relative">{f}</span>
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1 rounded-lg border border-white/[0.06] bg-black/25 p-1">
                  <span className="px-2 label-tech text-ink-dim">Grade</span>
                  {(["all", ...GRADES] as const).map((g) => (
                    <button key={g} onClick={() => setGrade(g)} className={`press relative rounded-md px-2.5 py-1 text-[12.5px] capitalize ${grade === g ? "text-white" : "text-ink-muted hover:text-white"}`}>
                      {grade === g && <motion.span layoutId="grade-filter" className="seg-pill absolute inset-0 rounded-md" transition={pillSpring} />}
                      <span className="relative">{g}</span>
                    </button>
                  ))}
                </div>
                <button
                  onClick={() => setCeilingOnly((v) => !v)}
                  aria-pressed={ceilingOnly}
                  className={`press flex items-center gap-2 rounded-lg border px-3 py-2 text-[12.5px] transition-colors ${ceilingOnly ? "border-fail/40 bg-fail/10 text-fail-ink" : "border-white/[0.06] bg-black/25 text-ink-muted hover:text-white"}`}
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-fail-ink" /> SPF at 10/10 only
                </button>
              </div>
            </Card>
          </Reveal>

          {/* Table */}
          <Reveal className="mt-4">
            <Card className="overflow-hidden rounded-2xl">
              <div className="scrollbar-thin overflow-x-auto">
                <table className="w-full min-w-[900px] text-left">
                  <thead className="bg-white/[0.03]">
                    <tr className="label-tech text-ink-dim">
                      <th className="px-5 py-4 font-medium"># Domain</th>
                      <th className="px-4 py-4 font-medium">
                        <button onClick={() => toggleSort("score")} className="press inline-flex items-center gap-1 hover:text-white">
                          Score <ArrowUpDown className="h-3 w-3" />
                        </button>
                      </th>
                      <th className="px-4 py-4 font-medium">Grade</th>
                      <th className="px-4 py-4 font-medium">DMARC</th>
                      <th className="px-4 py-4 font-medium">
                        <button onClick={() => toggleSort("lookups")} className="press inline-flex items-center gap-1 hover:text-white">
                          SPF lookups <ArrowUpDown className="h-3 w-3" />
                        </button>
                      </th>
                      <th className="px-4 py-4 font-medium">DKIM</th>
                      <th className="px-4 py-4 font-medium">Issues</th>
                      <th className="px-5 py-4 text-right font-medium">Report</th>
                    </tr>
                  </thead>
                  <tbody>
                    <AnimatePresence>
                      {filtered.map((r, idx) => {
                        const rank = rows.indexOf(r) + 1;
                        const atCeiling = r.spf_lookups !== null && r.spf_lookups >= r.spf_limit;
                        const issues = r.severity_counts.critical + r.severity_counts.high + r.severity_counts.medium + r.severity_counts.low;
                        const serious = r.severity_counts.critical + r.severity_counts.high;
                        return (
                          <motion.tr
                            key={r.domain}
                            layout
                            initial={{ opacity: 0, y: 16 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -8, transition: { duration: 0.2 } }}
                            transition={{ duration: 0.35, delay: Math.min(idx, 12) * 0.05, layout: { type: "spring", stiffness: 400, damping: 38 } }}
                            className="group border-t border-white/[0.04] transition-colors hover:bg-white/[0.025]"
                          >
                            <td className="px-5 py-3.5">
                              <div className="flex items-center gap-3">
                                <span className={`w-6 text-right font-display text-[15px] font-extrabold ${rank <= 3 ? "text-signal" : "text-ink-dim"}`}>{rank}</span>
                                <span className="grid h-8 w-8 place-items-center rounded-lg bg-white/[0.05] font-mono text-[10.5px] font-bold text-ink-muted">{initials(r.domain)}</span>
                                <div>
                                  <div className="font-mono text-[13.5px] text-white">{r.domain}</div>
                                  <div className="text-[11.5px] text-ink-dim">{rowNote(r)}</div>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3.5">
                              <div className="flex items-center gap-3">
                                <span className="w-9 font-display text-xl font-extrabold tracking-[-0.02em] text-white">{reduce ? r.score : (<><CountUp value={r.score} className="print:hidden" /><span className="hidden print:inline">{r.score}</span></>)}</span>
                                <div className="w-24">
                                  <Bar pct={r.score} tone={scoreTone(r.score)} className="h-2" delay={Math.min(idx, 12) * 0.04} />
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3.5">
                              <span className={`grid h-7 w-7 place-items-center rounded-full bg-white/[0.05] font-mono text-[12px] font-bold ${toneText[gradeTone(r.grade)]}`}>{r.grade}</span>
                            </td>
                            <td className="px-4 py-3.5">
                              <Badge tone={dmarcTone(r.dmarc_policy)} dot className="!normal-case">
                                {r.dmarc_policy ?? "missing"}
                              </Badge>
                            </td>
                            <td className="px-4 py-3.5">
                              {r.spf_lookups === null || !r.spf_exists ? (
                                <span className="font-mono text-[12px] text-ink-dim">—</span>
                              ) : atCeiling ? (
                                <span className="inline-flex items-center gap-1.5 rounded-md border border-fail/40 bg-fail/15 px-2 py-1 font-mono text-[12px] text-fail-ink">
                                  <AlertTriangle className="h-3 w-3" /> {r.spf_lookups}/{r.spf_limit} max
                                </span>
                              ) : (
                                <span className="rounded-md border border-white/[0.06] bg-white/[0.03] px-2 py-1 font-mono text-[12px] text-ink-muted">
                                  {r.spf_lookups} / {r.spf_limit}
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3.5 font-mono text-[12px]">
                              {r.dkim_exists ? (
                                <span className="inline-flex items-center gap-1.5 text-ink-muted">
                                  <KeyRound className="h-3 w-3 text-sky" /> {r.dkim_key_bits ?? "?"}-bit
                                </span>
                              ) : (
                                <span className="text-ink-dim">not found</span>
                              )}
                            </td>
                            <td className={`px-4 py-3.5 font-mono text-[12.5px] ${serious ? "text-fail-ink" : "text-ink-muted"}`}>
                              {issues === 0 ? "none" : serious ? `${issues} (${serious} high)` : `${issues} minor`}
                            </td>
                            <td className="px-5 py-3.5 text-right">
                              <Link to={`/results/${r.domain}`} className="inline-flex items-center gap-1 text-[13px] font-medium text-violet-soft transition-colors hover:text-white">
                                View <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                              </Link>
                            </td>
                          </motion.tr>
                        );
                      })}
                    </AnimatePresence>
                  </tbody>
                </table>
                {filtered.length === 0 && <p className="py-12 text-center text-[14px] text-ink-dim">No domains match these filters.</p>}
              </div>
              <div className="flex flex-col gap-2 border-t border-white/[0.05] bg-white/[0.02] px-5 py-3 font-mono text-[11px] text-ink-dim sm:flex-row sm:items-center sm:justify-between">
                <span>
                  Showing {filtered.length} of {n} domains
                </span>
                <span className="flex flex-wrap gap-4">
                  <span className="flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-pass" /> p=reject
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-warn" /> quarantine
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-fail-ink" /> none / SPF max
                  </span>
                </span>
              </div>
            </Card>
          </Reveal>

          {/* Rubric */}
          <Reveal className="mt-14">
            <Card className="grid gap-8 p-6 sm:p-10 lg:grid-cols-[1fr_320px]">
              <div>
                <h2 className="flex items-center gap-3 font-display text-2xl font-semibold text-white sm:text-[28px]">
                  <span className="grid h-10 w-10 place-items-center rounded-xl bg-violet/15 text-violet-soft">
                    <FlaskConical className="h-5 w-5" />
                  </span>
                  <SplitReveal text="How the score is calculated" />
                </h2>
                <p className="mt-4 text-[14.5px] leading-relaxed text-ink-muted">
                  Each protocol is scored against its own rubric, then weighted into a single 0–100 score. The same rubric applies to every domain you scan.
                </p>
                <div className="mt-6 grid gap-3 sm:grid-cols-2">
                  {[
                    { n: "01", t: "SPF · 30%", d: "Record present, ends in -all, no deprecated ptr, within the 10-lookup RFC 7208 limit and at most 255 characters." },
                    { n: "02", t: "DMARC · 30%", d: "p=reject earns full marks; quarantine and none lose points. Reporting and pct also count." },
                    { n: "03", t: "DKIM · 25%", d: "A discoverable key on common selectors, 2048-bit or stronger, SHA-256, and not stuck in t=y testing mode." },
                    { n: "04", t: "MX · 15%", d: "At least one MX host that resolves, with a second host for redundancy." },
                  ].map((x) => (
                    <div key={x.n} className="rounded-2xl border border-white/[0.05] bg-black/25 p-4">
                      <h3 className="font-display text-[15px] font-semibold text-violet-soft">
                        <span className="mr-2 font-mono text-[13px] text-ink-dim">{x.n} //</span>
                        {x.t}
                      </h3>
                      <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink-muted">{x.d}</p>
                    </div>
                  ))}
                </div>
              </div>
              <div className="code-shell flex flex-col rounded-2xl p-5">
                <span className="label-tech text-ink-dim">Raw benchmark data</span>
                <h3 className="mt-2 font-display text-lg font-semibold text-white">Machine-readable JSON</h3>
                <p className="mt-1.5 text-[12.5px] text-ink-muted">Per-domain scores, component percentages, DMARC policy and SPF lookup counts.</p>
                <pre className="mt-4 overflow-hidden rounded-lg bg-black/60 p-3 font-mono text-[11.5px] leading-5 text-sky-soft">
                  {`{
  "generated_at": ${data.generated_at},
  "cohort_size": ${n},
  "average_score": ${stats.avg},
  "domains": [ … ]
}`}
                </pre>
                <button onClick={() => (downloadFile("mailguard-benchmark.json", JSON.stringify(data, null, 2)), flashJson())} className="btn btn-primary mt-4 h-10 text-[13px]">
                  <DoneIcon done={jsonDone}>
                    <Braces className="h-4 w-4" />
                  </DoneIcon>{" "}
                  Download JSON
                </button>
                <Link to="/docs" className="btn btn-secondary mt-2 h-9 text-[12.5px]">
                  API documentation →
                </Link>
              </div>
            </Card>
          </Reveal>
        </>
      )}
    </div>
  );
}
