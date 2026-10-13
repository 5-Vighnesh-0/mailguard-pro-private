import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { AlertTriangle, ArrowRight, BookOpen, CheckSquare, ExternalLink, Info, Play, Search, ShieldCheck, Square, Terminal, Wrench } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import PageHero, { HERO_TITLE } from "../components/PageHero";
import SectionRail from "../components/SectionRail";
import { Badge, Card, CopyButton, Reveal, RiseText, SplitReveal, Tilt, pillSpring } from "../components/ui";
import heroPhoto from "../assets/pages/learn.webp";
import { PROTOCOLS, type Protocol, type TokenKind } from "../data/protocols";
import { toneText, type Tone } from "../lib/format";
import { lintDmarc, lintSpf, type Lint } from "../lib/recordLint";
import { scrollToY, useLenis } from "../components/SmoothScroll";
import { magnetic } from "../lib/stringTune";
import { usePageTitle } from "../lib/usePageTitle";

const EASE = [0.16, 1, 0.3, 1] as const;

const tokenStyle: Record<TokenKind, string> = {
  prefix: "bg-violet/20 text-violet-soft",
  mechanism: "bg-sky/15 text-sky-soft",
  qualifier: "bg-pink/15 text-pink-soft",
  tag: "bg-white/[0.07] text-ink",
};

// Glow each token flashes as it lights up, by kind
const tokenGlow: Record<TokenKind, string> = {
  prefix: "139 92 246",
  mechanism: "56 189 248",
  qualifier: "244 114 182",
  tag: "255 255 255",
};

// The detail panel turns on its vertical axis; dir follows the index order
const panelTurn = {
  enter: (d: number) => ({ opacity: 0, rotateY: d * 80 }),
  show: { opacity: 1, rotateY: 0 },
  leave: (d: number) => ({ opacity: 0, rotateY: d * -80 }),
};

const levelTone: Record<string, Tone> = { critical: "fail", high: "fail", medium: "warn" };

/* ---------- Checklist (remembered per browser) ---------- */

function useChecklist(id: string, size: number) {
  const key = `mg-checklist-${id}`;
  const [done, setDone] = useState<boolean[]>(() => Array(size).fill(false));
  useEffect(() => {
    try {
      const raw = localStorage.getItem(key);
      setDone(raw ? JSON.parse(raw) : Array(size).fill(false));
    } catch {
      setDone(Array(size).fill(false));
    }
  }, [key, size]);
  const toggle = (i: number) =>
    setDone((d) => {
      const next = d.map((v, j) => (j === i ? !v : v));
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        /* storage blocked */
      }
      return next;
    });
  return [done, toggle] as const;
}

/* ---------- Playground ---------- */

function Playground({ protocol }: { protocol: Protocol }) {
  const isSpf = protocol.id === "spf";
  const [value, setValue] = useState(protocol.example);
  const [run, setRun] = useState(protocol.example);
  useEffect(() => {
    setValue(protocol.example);
    setRun(protocol.example);
  }, [protocol]);
  const result: { lookups?: number; findings: Lint[] } = isSpf ? lintSpf(run) : lintDmarc(run);
  const fails = result.findings.filter((x) => x.level === "fail").length;
  const warns = result.findings.filter((x) => x.level === "warn").length;
  const status = fails ? { t: "Invalid", c: "text-fail-ink" } : warns ? { t: "Valid with warnings", c: "text-warn" } : { t: "Compliant", c: "text-pass" };

  return (
    <Card id="learn-playground" className="rounded-2xl p-5 sm:p-7">
      <div className="flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 font-display text-lg font-semibold text-white">
          <Terminal className="h-5 w-5 text-violet-soft" /> {protocol.short} record playground
        </h3>
        <Badge tone="violet">Runs in your browser</Badge>
      </div>
      <p className="mt-2 text-[13px] text-ink-muted">
        {isSpf ? "Paste an SPF record to check its syntax and count top-level DNS lookups. A full domain scan also follows nested includes." : "Paste a DMARC record to check its policy, reporting and coverage tags."}
      </p>
      <form
        className="mt-4 flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          setRun(value);
        }}
      >
        <input value={value} onChange={(e) => setValue(e.target.value)} spellCheck={false} className="input h-11 px-3 font-mono text-[13px]" aria-label={`${protocol.short} record`} />
        <button {...magnetic} className="btn btn-primary btn-magnetic h-11 px-5 text-[13px]">
          <Play className="h-4 w-4" /> Check
        </button>
      </form>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-black/30 px-3 py-2 font-mono text-[11.5px]">
        {isSpf && result.lookups !== undefined ? (
          <span className="flex items-center gap-2 text-ink">
            <span className={`h-2 w-2 rounded-full ${result.lookups > 10 ? "bg-fail-ink" : result.lookups >= 8 ? "bg-warn" : "bg-violet-soft"}`} />
            Top-level lookups: {result.lookups} / 10
          </span>
        ) : (
          <span className="text-ink">{result.findings.length} checks</span>
        )}
        <span className={status.c}>STATUS: {status.t.toUpperCase()}</span>
      </div>
      <ul className="mt-3 flex flex-col gap-1.5">
        <AnimatePresence initial={false}>
          {result.findings.map((f, i) => (
            <motion.li key={`${run}-${i}`} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.03 }} className="flex items-start gap-2 text-[12.5px] text-ink-muted">
              {f.level === "ok" ? <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-pass" /> : <AlertTriangle className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${f.level === "fail" ? "text-fail-ink" : "text-warn"}`} />}
              {f.msg}
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </Card>
  );
}

/* ---------- Page ---------- */

export default function Learn() {
  const { protocol: pid } = useParams();
  const navigate = useNavigate();
  const lenis = useLenis();
  const [q, setQ] = useState("");
  const protocol = PROTOCOLS.find((p) => p.id === pid) ?? PROTOCOLS[0];
  const [done, toggle] = useChecklist(protocol.id, protocol.checklist.length);
  usePageTitle(`Learn ${protocol.short}`);
  const reduce = useReducedMotion();
  const idx = PROTOCOLS.indexOf(protocol);
  const prevIdx = useRef(idx);
  const dirRef = useRef(1);
  if (idx !== prevIdx.current) dirRef.current = idx > prevIdx.current ? 1 : -1;
  useEffect(() => {
    prevIdx.current = idx;
  }, [idx]);
  const doneCount = done.filter(Boolean).length;
  const allDone = protocol.checklist.length > 0 && doneCount === protocol.checklist.length;
  const R = 17;

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return PROTOCOLS;
    return PROTOCOLS.filter((p) => `${p.short} ${p.name} ${p.rfc} ${p.keywords}`.toLowerCase().includes(s));
  }, [q]);

  const select = (id: string) => navigate(`/learn/${id}`, { replace: false });

  return (
    <div className="mx-auto max-w-[1440px] min-[1920px]:max-w-[1680px] px-4 sm:px-6 lg:px-12">
      <SectionRail
        items={[
          { label: "Overview", target: "#learn-overview" },
          { label: "Syntax", target: "#learn-syntax" },
          { label: "Common mistakes", target: "#learn-mistakes" },
          ...(protocol.id === "spf" || protocol.id === "dmarc" ? [{ label: "Playground", target: "#learn-playground" }] : []),
        ]}
      />
      <PageHero photo={heroPhoto} position="50% 50%" opacity={0.7} eyebrow={<>Learn &amp; reference <span className="text-ink-dim">/ RFC standards guide</span></>} className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className={HERO_TITLE}>
            <RiseText parts={[["Email authentication \n", "text-hero"], ["reference", "text-gradient"]]} />
          </h1>
          <p className="mt-4 max-w-2xl text-[16px] leading-relaxed text-ink-muted">Plain-English explanations, record syntax, common mistakes and rollout checklists for every protocol MailGuard checks.</p>
        </div>
        <div className="glass flex items-center gap-3 rounded-2xl px-4 py-3">
          <ShieldCheck className="h-5 w-5 text-violet-soft" />
          <div className="font-mono text-[11px] leading-4">
            <div className="tracking-wider text-ink-dim">IETF STANDARDS</div>
            <div className="text-white">{PROTOCOLS.length} protocols covered</div>
          </div>
        </div>
      </PageHero>

      {/* Search + chips */}
      <Card className="mt-8 flex flex-col gap-3 rounded-2xl p-3 lg:flex-row lg:items-center">
        <label className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-dim" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search protocols, RFCs, tags (e.g. include, p=reject, selector)" className="input h-11 pl-10 text-[13.5px]" aria-label="Search protocols" />
        </label>
        <div className="scrollbar-thin flex gap-1.5 overflow-x-auto">
          {PROTOCOLS.map((p) => (
            <button
              key={p.id}
              onClick={() => select(p.id)}
              className={`press relative shrink-0 rounded-lg px-3 py-2 font-mono text-[11.5px] tracking-wide ${p.id === protocol.id ? "font-semibold text-signal-ink" : "text-ink-muted hover:text-white"}`}
            >
              {p.id === protocol.id && <motion.span layoutId="learn-chip" className="absolute inset-0 rounded-lg bg-signal shadow-[0_6px_18px_-8px_rgb(212_255_63_/_0.7)]" transition={pillSpring} />}
              <span className="relative">{p.short.split(" ")[0]}</span>
            </button>
          ))}
        </div>
      </Card>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[260px_minmax(0,1fr)] xl:grid-cols-[260px_minmax(0,1fr)_300px]">
        {/* Index */}
        <aside className="flex flex-col gap-4 lg:sticky lg:top-24 lg:self-start">
          <Card className="rounded-2xl p-3">
            <div className="flex items-center justify-between px-2 pb-2 pt-1 label-tech text-ink-dim">
              <span>Specifications</span>
              <span>{list.length}</span>
            </div>
            <nav className="flex flex-col gap-0.5">
              {list.map((p) => {
                const on = p.id === protocol.id;
                return (
                  <Tilt key={p.id} max={4}>
                  <button onClick={() => select(p.id)} className={`press relative flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left ${on ? "" : "hover:bg-white/[0.03]"}`}>
                    {on && <motion.span layoutId="learn-index" className="absolute inset-0 rounded-xl border border-violet/30 bg-violet/10" transition={pillSpring} />}
                    {on && <span className="absolute left-0 top-1/2 h-6 w-[3px] -translate-y-1/2 rounded-full bg-violet-soft" />}
                    <span className="relative min-w-0">
                      <span className="block font-display text-[15px] font-semibold text-white">{p.short}</span>
                      <span className="block truncate text-[11.5px] text-ink-dim">{p.name}</span>
                    </span>
                    <span className="relative shrink-0 font-mono text-[10px] text-ink-dim">{p.rfc.replace("RFC ", "")}</span>
                  </button>
                  </Tilt>
                );
              })}
              {list.length === 0 && <p className="px-3 py-4 text-[12.5px] text-ink-dim">No matches.</p>}
            </nav>
          </Card>
          <Card className="rounded-2xl p-4">
            <p className="flex items-center gap-2 label-tech text-violet-soft">
              <Terminal className="h-3.5 w-3.5" /> Try it on your domain
            </p>
            <p className="mt-2 text-[12.5px] text-ink-muted">See how your own records compare to this guide.</p>
            <Link to="/" className="btn btn-secondary mt-3 h-9 w-full text-[12.5px]">
              Run a scan <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Card>
        </aside>

        {/* Content */}
        <AnimatePresence mode="wait" custom={dirRef.current}>
          <motion.div
            key={protocol.id}
            custom={dirRef.current}
            variants={panelTurn}
            initial="enter"
            animate="show"
            exit="leave"
            transition={{ duration: reduce ? 0.01 : 0.42, ease: EASE }}
            style={{ transformPerspective: 1600, backfaceVisibility: "hidden", WebkitBackfaceVisibility: "hidden" }}
            className="flex min-w-0 flex-col gap-6"
          >
            <Card id="learn-overview" className="rounded-2xl p-5 sm:p-8">
              <div className="flex flex-wrap gap-2">
                <Badge tone="violet">{protocol.rfc}</Badge>
                <Badge tone="neutral">{protocol.host}</Badge>
                <Badge tone="pink">{protocol.layer}</Badge>
              </div>
              <h2 className="display-wide mt-5 font-display text-[clamp(1.9rem,1.2rem+2vw,3rem)] font-extrabold leading-[1.02] tracking-[-0.03em] text-white">
                {protocol.short.split(" ")[0]} — {protocol.name}
              </h2>
              <p className="mt-3 text-[17px] font-medium leading-relaxed text-violet-soft">{protocol.tagline}</p>
              {protocol.intro.map((p, i) => (
                <p key={i} className="mt-4 text-[14.5px] leading-relaxed text-ink-muted">
                  {p}
                </p>
              ))}
              <div className="mt-6 flex items-start gap-3 rounded-xl border border-white/[0.06] bg-black/30 p-4">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky" />
                <p className="text-[13.5px] text-ink">
                  <span className="font-semibold text-sky-soft">In plain terms: </span>
                  {protocol.analogy}
                </p>
              </div>
            </Card>

            <Card id="learn-syntax" className="rounded-2xl p-5 sm:p-8">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="flex items-center gap-2 font-display text-xl font-semibold text-white">
                    <BookOpen className="h-5 w-5 text-violet-soft" /> Syntax breakdown
                  </h3>
                  <p className="text-[12.5px] text-ink-dim">Each part of a typical record, explained</p>
                </div>
                <CopyButton text={protocol.example} label="Copy example" className="border border-white/10" />
              </div>
              <div className="code-shell mt-5 flex flex-wrap gap-2 p-4">
                {protocol.tokens.map((t, i) => (
                  <motion.span
                    key={t.text}
                    initial={reduce ? false : { opacity: 0, scale: 0.6, y: 10, boxShadow: `0 0 0 0 rgb(${tokenGlow[t.kind]} / 0)` }}
                    animate={reduce ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0, boxShadow: [`0 0 0 0 rgb(${tokenGlow[t.kind]} / 0)`, `0 0 22px 3px rgb(${tokenGlow[t.kind]} / 0.55)`, `0 0 0 0 rgb(${tokenGlow[t.kind]} / 0)`] }}
                    transition={{ delay: 0.3 + i * 0.05, duration: 0.7, ease: EASE, scale: { type: "spring", stiffness: 380, damping: 16, delay: 0.3 + i * 0.05 } }}
                    className={`rounded-md px-2.5 py-1.5 font-mono text-[15px] ${tokenStyle[t.kind]}`}
                  >
                    {t.text}
                  </motion.span>
                ))}
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {protocol.tokens.map((t) => (
                  <div key={t.text} className="rounded-xl border border-white/[0.05] bg-black/25 p-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <span className="min-w-0 break-all font-mono text-[12px] text-white">{t.text}</span>
                      <span className="shrink-0 label-tech text-ink-dim">{t.label}</span>
                    </div>
                    <p className="mt-2 text-[12.5px] leading-relaxed text-ink-muted">{t.desc}</p>
                  </div>
                ))}
              </div>
              {protocol.table && (
                <>
                  <h4 className="mt-8 font-display text-[16px] font-semibold text-white">{protocol.table.title}</h4>
                  <div className="scrollbar-thin mt-3 overflow-x-auto rounded-xl border border-white/[0.06]">
                    <table className="w-full min-w-[520px] text-left">
                      <thead className="bg-white/[0.03]">
                        <tr className="label-tech text-ink-dim">
                          {protocol.table.cols.map((c) => (
                            <th key={c} className="px-4 py-3 font-medium">
                              {c}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.04] text-[13px]">
                        {protocol.table.rows.map((r) => (
                          <tr key={r[0]} className="bg-black/20">
                            <td className="px-4 py-3 font-mono text-pink-soft">{r[0]}</td>
                            <td className="px-4 py-3 font-medium text-white">{r[1]}</td>
                            <td className="px-4 py-3 text-ink-muted">{r[2]}</td>
                            <td className="px-4 py-3 text-ink-muted">{r[3]}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </Card>

            <Card id="learn-mistakes" className="rounded-2xl p-5 sm:p-8">
              <h3 className="flex items-center gap-2 font-display text-xl font-semibold text-white">
                <AlertTriangle className="h-5 w-5 text-pink-soft" /> Common mistakes
              </h3>
              <p className="text-[12.5px] text-ink-dim">The misconfigurations we see most often in real scans</p>
              <div className="mt-5 flex flex-col gap-3">
                {protocol.mistakes.map((m, i) => (
                  <motion.div
                    key={m.title}
                    initial={{ opacity: 0, y: 10 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true }}
                    transition={{ delay: i * 0.06, ease: EASE, duration: 0.5 }}
                    className="rounded-xl border border-white/[0.05] bg-black/25 p-4 sm:p-5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <Badge tone={levelTone[m.level]}>{m.level}</Badge>
                        <h4 className="font-display text-[15.5px] font-semibold text-white">
                          {i + 1}. {m.title}
                        </h4>
                      </div>
                      <span className="font-mono text-[11px] text-pink-soft">{m.tag}</span>
                    </div>
                    <p className="mt-2.5 text-[13px] leading-relaxed text-ink-muted">{m.body}</p>
                    <p className="mt-3 flex items-start gap-2 text-[13px] text-violet-soft">
                      <Wrench className="mt-0.5 h-3.5 w-3.5 shrink-0" /> Fix: {m.fix}
                    </p>
                  </motion.div>
                ))}
              </div>
            </Card>

            {(protocol.id === "spf" || protocol.id === "dmarc") && <Playground protocol={protocol} />}
          </motion.div>
        </AnimatePresence>

        {/* Right rail */}
        <aside className="flex flex-col gap-4 lg:col-span-2 xl:sticky xl:top-24 xl:col-span-1 xl:self-start">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-1">
            <Card className="rounded-2xl p-5">
              <h3 className="font-display text-[16px] font-semibold text-white">Quick facts</h3>
              <dl className="mt-3 flex flex-col gap-2.5">
                {protocol.facts.map(([k, v]) => (
                  <div key={k} className="flex items-center justify-between gap-3 text-[12.5px]">
                    <dt className="text-ink-dim">{k}</dt>
                    <dd className="text-right font-mono text-white">{v}</dd>
                  </div>
                ))}
              </dl>
              <a href={protocol.rfcUrl} target="_blank" rel="noreferrer" className="btn btn-secondary mt-4 h-9 w-full text-[12.5px]">
                Read {protocol.rfc} <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </Card>
            <Card className="rounded-2xl p-5">
              <h3 className="font-display text-[16px] font-semibold text-white">Possible results</h3>
              <div className="mt-3 grid grid-cols-2 gap-2">
                {protocol.outcomes.map((o) => (
                  <div key={o.name} className="flex items-center justify-between rounded-lg bg-black/30 px-2.5 py-2 font-mono text-[11px]">
                    <span className={o.tone === "fail" ? "text-fail-ink" : "text-ink"}>{o.name}</span>
                    <span className={`h-2 w-2 rounded-full ${o.tone === "pass" ? "bg-pass" : o.tone === "fail" ? "bg-fail-ink" : o.tone === "warn" ? "bg-warn" : o.tone === "info" ? "bg-sky" : "bg-ink-dim"}`} />
                  </div>
                ))}
              </div>
            </Card>
          </div>
          <Card className="rounded-2xl p-5">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-[16px] font-semibold text-white">Rollout checklist</h3>
              <span className={`flex items-center gap-2 font-mono text-[11px] ${toneText[allDone ? "pass" : "violet"]}`}>
                <span data-testid="checklist-ring" className="relative grid h-11 w-11 place-items-center">
                  <svg viewBox="0 0 40 40" className="absolute inset-0 -rotate-90" aria-hidden>
                    <circle cx="20" cy="20" r={R} fill="none" strokeWidth="3" className="stroke-white/10" />
                    <motion.circle cx="20" cy="20" r={R} fill="none" strokeWidth="3" strokeLinecap="round" className={allDone ? "stroke-pass" : "stroke-violet-soft"} initial={false} animate={{ pathLength: doneCount / Math.max(1, protocol.checklist.length) }} transition={{ type: "spring", stiffness: 120, damping: 18 }} />
                  </svg>
                  <span className="relative text-[10px] text-white">{doneCount} / {protocol.checklist.length}</span>
                  {allDone && !reduce && <motion.span key="flash" aria-hidden className="pointer-events-none absolute inset-0 rounded-full bg-pass/40" initial={{ scale: 0.6, opacity: 0.9 }} animate={{ scale: 1.9, opacity: 0 }} transition={{ duration: 0.9, ease: EASE }} />}
                </span>
                done
              </span>
            </div>
            <ul className="relative mt-3 flex flex-col gap-1 overflow-hidden rounded-lg">
              {allDone && !reduce && <motion.span key="glint" aria-hidden className="pointer-events-none absolute inset-y-0 z-10 w-1/3 bg-gradient-to-r from-transparent via-white/25 to-transparent" initial={{ left: "-35%" }} animate={{ left: "110%" }} transition={{ duration: 1, ease: EASE }} />}
              {protocol.checklist.map((item, i) => (
                <li key={item}>
                  <button onClick={() => toggle(i)} className="press flex w-full items-start gap-2.5 rounded-lg px-1.5 py-1.5 text-left text-[12.5px] hover:bg-white/[0.03]">
                    {done[i] ? (
                      <motion.span key="tick" className="mt-0.5 shrink-0" initial={{ scale: 0.3, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 500, damping: 11 }}>
                        <CheckSquare className="h-4 w-4 text-violet-soft" />
                      </motion.span>
                    ) : <Square className="mt-0.5 h-4 w-4 shrink-0 text-ink-dim" />}
                    <span className={done[i] ? "text-ink-dim line-through" : "text-ink"}>{item}</span>
                  </button>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[11px] text-ink-dim">Saved in this browser only.</p>
          </Card>
        </aside>
      </div>

      {/* Hierarchy */}
      <Reveal className="mt-12">
        <Card className="p-6 sm:p-8">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="label-tech text-violet-soft">How they fit together</p>
              <h2 className="mt-2 font-display text-2xl font-semibold text-white sm:text-[28px]">
                <SplitReveal text="The email security stack" />
              </h2>
            </div>
            <p className="label-tech text-ink-dim">Transport → Identity → Policy → Routing → Reputation</p>
          </div>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {[
              { id: "spf", c: "text-sky-soft", sub: "Transport perimeter", d: "Checks that the sending server's IP is authorized for the envelope domain.", scope: "RFC5321.MailFrom" },
              { id: "dkim", c: "text-sky-soft", sub: "Payload integrity", d: "Signs headers and body so receivers can verify origin and detect tampering.", scope: "Header signature" },
              { id: "dmarc", c: "text-pink-soft", sub: "Policy & alignment", d: "Binds SPF and DKIM to the visible From and tells receivers to reject failures.", scope: "RFC5322.From" },
              { id: "mx", c: "text-white", sub: "Inbound routing", d: "Tells senders which servers accept your mail; a second host keeps it flowing during outages.", scope: "MX records" },
              { id: "blacklist", c: "text-pink-soft", sub: "Reputation", d: "Checks your mail server IPs against the DNS blocklists receivers consult; a listing caps the grade.", scope: "MX IPs" },
            ].map((h, i) => {
              const p = PROTOCOLS.find((x) => x.id === h.id)!;
              return (
                <motion.button
                  key={h.id}
                  onClick={() => {
                    select(h.id);
                    scrollToY(lenis, 0);
                  }}
                  initial={{ opacity: 0, y: 12 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ delay: i * 0.07, duration: 0.5, ease: EASE }}
                  className="glass glass-hover relative flex flex-col overflow-hidden rounded-2xl p-5 text-left"
                >
                  {/* the RFC number as a big watermark behind the card */}
                  <span aria-hidden className="pointer-events-none absolute -bottom-4 -right-2 font-display text-[72px] font-extrabold leading-none tracking-[-0.05em] text-white/[0.04]">{p.rfc.replace(/\D/g, "")}</span>
                  <div className="flex items-center justify-between">
                    <span className={`display-wide font-display text-2xl font-extrabold tracking-[-0.02em] ${h.c}`}>{p.short}</span>
                    <span className="font-mono text-[10px] text-ink-dim">{p.rfc}</span>
                  </div>
                  <span className="text-[12.5px] text-ink-dim">{h.sub}</span>
                  <p className="mt-3 flex-1 text-[13px] leading-relaxed text-ink-muted">{h.d}</p>
                  <span className="mt-4 font-mono text-[11px] text-sky">Scope: {h.scope}</span>
                </motion.button>
              );
            })}
          </div>
        </Card>
      </Reveal>
    </div>
  );
}
