import { AnimatePresence, motion, useMotionValueEvent, useReducedMotion, useScroll, useTransform } from "motion/react";
import {
  AlertTriangle,
  ArrowUpRight,
  BadgeCheck,
  KeyRound,
  Lock,
  ShieldCheck,
  ShieldHalf,
  Terminal,
  Workflow,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import DomainSearch from "../components/DomainSearch";
import { HeroLayerStack, LAYERS, LayerStack } from "../components/LayerStack";
import { Badge, Card, CopyButton, CountUp, Reveal, RiseText, ScrambleNumber, SplitReveal, Tilt } from "../components/ui";
import { SNAPSHOT, SNAPSHOT_DATE, SNAPSHOT_MEDIAN_MS } from "../data/scanSnapshot";
import { api } from "../lib/api";
import { gradeTone, toneHex, toneText, type Tone } from "../lib/format";
import type { BenchmarkData } from "../lib/types";
import { usePageTitle } from "../lib/usePageTitle";

type Demo = {
  key: string;
  name: string;
  sub: string;
  icon: typeof ShieldCheck;
  badge: { tone: Tone; text: string };
  title: string;
  titleTone: Tone;
  body: string;
  code: string[];
  fix?: string;
  effort?: string;
};

const DEMOS: Demo[] = [
  {
    key: "spf",
    name: "SPF (RFC 7208)",
    sub: "Nested DNS lookup count",
    icon: ShieldCheck,
    badge: { tone: "fail", text: "11/10 fail" },
    title: "SPF PermError: lookup limit exceeded",
    titleTone: "fail",
    body: "This record needs 11 DNS lookups to evaluate. RFC 7208 allows 10, so receivers return PermError and may treat legitimate mail as unauthenticated.",
    code: ["v=spf1 include:_spf.google.com include:mailgun.org ~all", "├─ _spf.google.com   → 4 lookups", "└─ mailgun.org       → 7 lookups  [11/10 over limit]"],
    fix: "v=spf1 ip4:192.0.2.0/24 include:_spf.google.com -all",
    effort: "Hard · drops lookups from 11 to 5",
  },
  {
    key: "dkim",
    name: "DKIM (RFC 6376)",
    sub: "Selector discovery & key strength",
    icon: KeyRound,
    badge: { tone: "info", text: "2048-bit pass" },
    title: "Strong DKIM key on selector google",
    titleTone: "pass",
    body: "Common selectors are probed and the public key length is decoded. Keys under 2048 bits and t=y testing mode are flagged.",
    code: ["google._domainkey  TXT", "v=DKIM1; k=rsa; p=MIIBIjANBgkqhkiG9w0BAQEF…", "→ rsa · 2048 bits · sha256"],
  },
  {
    key: "dmarc",
    name: "DMARC (RFC 7489)",
    sub: "Enforcement & reporting",
    icon: ShieldHalf,
    badge: { tone: "warn", text: "p=quarantine" },
    title: "Policy not fully enforced",
    titleTone: "warn",
    body: "Quarantine sends spoofed mail to junk instead of rejecting it. MailGuard builds a phased rollout plan to reach p=reject safely.",
    code: ["_dmarc  TXT", "v=DMARC1; p=quarantine; sp=reject; rua=mailto:dmarc@example.com"],
    fix: "v=DMARC1; p=reject; sp=reject; rua=mailto:dmarc@example.com",
    effort: "Easy · after 2–4 weeks of clean reports",
  },
  {
    key: "bimi",
    name: "BIMI & VMC",
    sub: "Brand logo in the inbox",
    icon: BadgeCheck,
    badge: { tone: "neutral", text: "Not set" },
    title: "No BIMI record published",
    titleTone: "neutral",
    body: "BIMI shows your logo next to authenticated mail in Gmail, Apple Mail and Yahoo. It requires DMARC at quarantine or reject.",
    code: ["default._bimi  TXT", "(no record)"],
    fix: "v=BIMI1; l=https://example.com/logo.svg",
    effort: "Medium",
  },
  {
    key: "tls",
    name: "TLS-RPT & MX",
    sub: "Transport reporting & redundancy",
    icon: Workflow,
    badge: { tone: "pass", text: "Valid" },
    title: "TLS reporting enabled, 2 MX hosts",
    titleTone: "pass",
    body: "TLS-RPT sends you daily reports about failed encrypted deliveries. Multiple MX hosts keep inbound mail flowing during outages.",
    code: ["_smtp._tls  TXT  v=TLSRPTv1; rua=mailto:tls@example.com", "MX 10 mx1.example.com  ·  MX 20 mx2.example.com"],
  },
];

function InspectionDemo() {
  const [active, setActive] = useState(0);
  const d = DEMOS[active];
  return (
    <Tilt max={4}>
    <Card className="grid gap-6 p-4 sm:p-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:p-8">
      <div className="flex flex-col gap-1" role="tablist" aria-label="Protocols">
        {DEMOS.map((demo, i) => {
          const Icon = demo.icon;
          const on = i === active;
          return (
            <button
              key={demo.key}
              role="tab"
              aria-selected={on}
              onClick={() => setActive(i)}
              className={`relative flex items-center gap-4 rounded-2xl px-4 py-3.5 text-left transition-colors ${on ? "" : "hover:bg-white/[0.03]"}`}
            >
              {on && (
                <motion.span
                  layoutId="demo-active"
                  className="absolute inset-0 rounded-2xl border border-white/10 bg-white/[0.05]"
                  transition={{ type: "spring", stiffness: 380, damping: 32 }}
                />
              )}
              <span className={`relative grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-white/[0.06] ${on ? "bg-violet/20 text-violet-soft" : "bg-white/[0.04] text-ink-muted"}`}>
                <Icon className="h-[18px] w-[18px]" />
              </span>
              <span className="relative min-w-0 flex-1">
                <span className="block font-display text-[15px] font-semibold text-white">{demo.name}</span>
                <span className="block truncate text-[12px] text-ink-dim">{demo.sub}</span>
              </span>
              <span className="relative hidden sm:block">
                <Badge tone={demo.badge.tone} dot keepCase={demo.badge.text.includes("=")}>
                  {demo.badge.text}
                </Badge>
              </span>
            </button>
          );
        })}
      </div>

      <div className="code-shell relative min-h-[360px] overflow-hidden rounded-2xl p-5 sm:p-6" style={{ perspective: 1100 }}>
        <AnimatePresence mode="wait">
          <motion.div
            key={d.key}
            initial={{ opacity: 0, rotateY: 55 }}
            animate={{ opacity: 1, rotateY: 0 }}
            exit={{ opacity: 0, rotateY: -55 }}
            style={{ transformOrigin: "left center" }}
            transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className={`flex items-center gap-2 font-display text-[17px] font-semibold ${toneText[d.titleTone]}`}>
                {d.titleTone === "fail" || d.titleTone === "warn" ? <AlertTriangle className="h-4 w-4" /> : <ShieldCheck className="h-4 w-4" />}
                {d.title}
              </h3>
              <Badge tone="neutral">Example</Badge>
            </div>
            <p className="text-[14px] leading-relaxed text-ink-muted">{d.body}</p>
            <pre className="scrollbar-thin mt-5 overflow-x-auto rounded-xl border border-white/[0.06] bg-black/40 p-4 font-mono text-[12.5px] leading-6 text-ink-muted">
              {d.code.map((line, i) => (
                <motion.div key={i} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 + i * 0.08 }}>
                  {i === 0 ? <span className="text-sky">{line}</span> : line}
                </motion.div>
              ))}
            </pre>
            {d.fix && (
              <div className="mt-5 border-t border-white/[0.06] pt-4">
                <div className="mb-2 flex items-center justify-between">
                  <span className="label-tech text-ink-dim">Suggested record</span>
                  <CopyButton text={d.fix} label="Copy" />
                </div>
                <code className="block break-all rounded-lg border border-white/[0.06] bg-black/40 px-3 py-2.5 font-mono text-[12.5px] text-pass">{d.fix}</code>
                <p className="mt-3 text-[12px] text-ink-dim">
                  Effort: <span className="text-ink">{d.effort}</span>
                </p>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </Card>
    </Tilt>
  );
}

/**
 * Proof: how well-known domains grade on this engine. Live benchmark when the
 * API answers, otherwise the dated snapshot in data/scanSnapshot.
 */
function Scoreboard() {
  const [live, setLive] = useState<BenchmarkData | null>(null);
  useEffect(() => {
    api
      .benchmark()
      .then((b) => b.domains.length && setLive(b))
      .catch(() => {});
  }, []);

  const rows = live?.domains ?? SNAPSHOT;
  const n = rows.length;
  const aCount = rows.filter((r) => r.grade === "A").length;
  const unsigned = rows.filter((r) => !r.dnssec).length;
  const notReject = rows.filter((r) => r.dmarc_policy !== "reject").length;
  const fCount = rows.filter((r) => r.grade === "F").length;
  const source = live
    ? `Live results from ${new Date(live.generated_at * 1000).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}`
    : `Snapshot scanned ${SNAPSHOT_DATE}`;

  return (
    <section className="mt-8 lg:mt-0" aria-labelledby="scoreboard-title">
      <div className="grid gap-10 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] lg:gap-16">
        <Reveal>
          <p className="font-display text-[88px] font-bold leading-none tracking-[-0.04em] text-white sm:text-[120px]">
            <CountUp value={aCount} />
            <span className="text-ink-dim">/{n}</span>
          </p>
          <h2 id="scoreboard-title" className="mt-4 max-w-md text-balance font-display text-2xl font-semibold leading-tight tracking-tight text-white sm:text-[32px]">
            household-name domains earn an A.
          </h2>
          <p className="mt-4 max-w-md text-[15px] leading-relaxed text-ink-muted">
            We ran the same engine you are about to use against the domains you trust most. {unsigned} of {n} don't sign their DNS
            {notReject > 0 && (
              <>
                {" "}and {notReject} haven't reached DMARC <code className="font-mono text-[13px] text-ink">p=reject</code>
              </>
            )}
            .{fCount > 0 && ` ${fCount} score an F.`}
          </p>
          <dl className="mt-8 grid max-w-md grid-cols-2 gap-px overflow-hidden rounded-xl border border-white/[0.06] bg-white/[0.06]">
            <div className="bg-void/80 px-4 py-3">
              <dt className="text-[12px] text-ink-dim">Median full scan</dt>
              <dd className="mt-1 font-mono text-lg tabular-nums text-white">{(SNAPSHOT_MEDIAN_MS.cold / 1000).toFixed(1)} s</dd>
            </div>
            <div className="bg-void/80 px-4 py-3">
              <dt className="text-[12px] text-ink-dim">Cached re-check</dt>
              <dd className="mt-1 font-mono text-lg tabular-nums text-white">{SNAPSHOT_MEDIAN_MS.warm} ms</dd>
            </div>
          </dl>
          <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
            <Link to="/benchmark" className="btn btn-glass h-11 px-5 text-[15px]">
              Full benchmark <ArrowUpRight className="h-4 w-4" />
            </Link>
            <span className="text-[12px] text-ink-dim">{source}</span>
          </div>
        </Reveal>

        <motion.ol
          // Rank runs down the first column, then the second
          className="grid grid-cols-1 gap-x-8 sm:grid-flow-col sm:grid-cols-2"
          style={{ gridTemplateRows: `repeat(${Math.ceil(n / 2)}, auto)` }}
          variants={{ hidden: {}, show: { transition: { staggerChildren: 0.03 } } }}
          initial="hidden"
          whileInView="show"
          viewport={{ once: true, amount: 0.15 }}
        >
          {rows.map((r, i) => {
            const tone = gradeTone(r.grade);
            return (
              <motion.li
                key={r.domain}
                variants={{ hidden: { opacity: 0, y: 10 }, show: { opacity: 1, y: 0, transition: { duration: 0.45, ease: [0.16, 1, 0.3, 1] } } }}
                className="border-t border-white/[0.07]"
              >
                <Link to={`/results/${r.domain}`} className="group flex items-center gap-4 py-3 transition-colors hover:bg-white/[0.03]">
                  <span className="w-5 text-right font-mono text-[11px] tabular-nums text-ink-dim">{i + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-mono text-[13.5px] text-white group-hover:text-violet-soft">{r.domain}</span>
                    <span className="mt-1.5 block h-[3px] overflow-hidden rounded-full bg-white/[0.06]">
                      <motion.span
                        className="block h-full origin-left rounded-full"
                        style={{ background: toneHex[tone], width: `${r.score}%` }}
                        variants={{ hidden: { scaleX: 0 }, show: { scaleX: 1, transition: { duration: 0.9, ease: [0.16, 1, 0.3, 1], delay: 0.15 } } }}
                      />
                    </span>
                  </span>
                  <span className="w-7 text-right font-mono text-[12px] tabular-nums text-ink-muted">
                    <ScrambleNumber value={r.score} />
                  </span>
                  <span className={`w-6 text-center font-display text-xl font-bold ${toneText[tone]}`}>{r.grade}</span>
                </Link>
              </motion.li>
            );
          })}
        </motion.ol>
      </div>
    </section>
  );
}

const COMPARE: { row: string; them: string; us: string }[] = [
  { row: "SPF include: chains", them: "Prints the top-level TXT record.", us: "Follows every include: and counts real DNS lookups against the RFC 7208 limit of 10, catching the PermErrors that silently break delivery." },
  { row: "What you get back", them: "Raw records to interpret yourself.", us: "A to-do list sorted by severity. Each finding has a record to publish and an effort rating: easy, medium or hard." },
  { row: "Coverage", them: "One record type per query.", us: "SPF, DKIM, DMARC, MX, DNSSEC, TLS-RPT, BIMI, PTR and blocklists, evaluated together in one pass." },
];

function Comparison() {
  return (
    <section className="mt-36" aria-labelledby="compare-title">
      <Reveal>
        <h2 id="compare-title" className="max-w-3xl text-balance font-display text-3xl font-semibold tracking-tight text-white sm:text-[44px] sm:leading-[1.05]">
          Lookup tools print records. <span className="text-violet-soft">MailGuard evaluates them.</span>
        </h2>
      </Reveal>
      <div className="mt-12 border-b border-white/[0.07]">
        <div className="hidden grid-cols-[minmax(0,3fr)_minmax(0,4fr)_minmax(0,6fr)] gap-8 pb-3 text-[12px] text-ink-dim md:grid">
          <span />
          <span>Typical DNS lookup tool</span>
          <span className="text-violet-soft">MailGuard Pro</span>
        </div>
        {COMPARE.map((c, i) => (
          <Reveal key={c.row} delay={i * 0.06}>
            <div className="grid gap-2 border-t border-white/[0.07] py-6 md:grid-cols-[minmax(0,3fr)_minmax(0,4fr)_minmax(0,6fr)] md:gap-8">
              <h3 className="font-display text-lg font-semibold text-white">{c.row}</h3>
              <p className="text-[14px] leading-relaxed text-ink-dim">
                <span className="md:hidden">Lookup tool: </span>
                {c.them}
              </p>
              <p className="text-[15px] leading-relaxed text-ink">{c.us}</p>
            </div>
          </Reveal>
        ))}
      </div>
      <p className="mt-6 flex items-center gap-2 text-[13px] text-ink-dim">
        <ShieldCheck className="h-4 w-4 text-violet-soft" />
        Nothing to install and no mailbox or admin access to grant. Everything comes from public DNS any receiving server can already see.
      </p>
    </section>
  );
}

/**
 * Pinned sequence: the stack pulls apart as you arrive, then scrolling drives a
 * message down through all nine layers while the copy follows the active one.
 */
function ScanSequence() {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  const spread = useTransform(scrollYProgress, [0, 0.16], [0.15, 1]);
  const scan = useTransform(scrollYProgress, [0.12, 0.96], [0, 1]);
  const stackScale = useTransform(scrollYProgress, [0, 0.16], [0.86, 1]);
  const [active, setActive] = useState(0);
  useMotionValueEvent(scan, "change", (v) => setActive(Math.min(LAYERS.length - 1, Math.max(0, Math.floor(v * (LAYERS.length + 1) - 0.5)))));
  const layer = LAYERS[active];

  return (
    <section ref={ref} className="relative mt-28 h-[340vh]" aria-label="The nine checks in a scan">
      <div className="sticky top-0 grid h-[100svh] content-center gap-6 py-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:items-center lg:gap-12">
        <div className="order-2 lg:order-1">
          <h2 className="font-display text-3xl font-semibold tracking-tight text-white sm:text-[44px] sm:leading-[1.05]">
            One scan. <span className="text-ink-dim">Nine layers.</span>
          </h2>
          <p className="mt-4 max-w-md text-[15px] leading-relaxed text-ink-muted">
            Every check runs against live DNS the way a receiving server would see it. Keep scrolling to follow a message through the stack.
          </p>

          {/* Desktop: the full list, active row expanded */}
          <ol className="mt-8 hidden flex-col lg:flex">
            {LAYERS.map((l, i) => {
              const on = i === active;
              return (
                <li key={l.id} className={`border-t border-white/[0.06] py-2.5 transition-colors duration-300 ${on ? "text-white" : i < active ? "text-ink-muted" : "text-ink-dim"}`}>
                  <div className="flex items-center justify-between gap-4">
                    <span className="font-display text-[15px] font-semibold">{l.name}</span>
                    <span className="font-mono text-[11px] tabular-nums" style={{ color: i <= active ? undefined : "transparent" }}>
                      <span className={toneText[l.tone]}>{l.verdict}</span>
                    </span>
                  </div>
                  <motion.div initial={false} animate={{ height: on ? "auto" : 0, opacity: on ? 1 : 0 }} transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }} className="overflow-hidden">
                    <p className="max-w-md pt-1.5 text-[13px] leading-relaxed text-ink-muted">{l.note}</p>
                  </motion.div>
                </li>
              );
            })}
          </ol>

          {/* Mobile: just the active layer */}
          <div className="mt-6 min-h-[120px] lg:hidden" aria-live="polite">
            <AnimatePresence mode="wait">
              <motion.div key={layer.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.25 }}>
                <div className="flex items-center justify-between">
                  <span className="font-display text-lg font-semibold text-white">{layer.name}</span>
                  <span className={`font-mono text-[12px] ${toneText[layer.tone]}`}>{layer.verdict}</span>
                </div>
                <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-muted">{layer.note}</p>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>

        <motion.div className="order-1 h-[300px] sm:h-[420px] lg:order-2 lg:h-[640px]" style={{ scale: stackScale }}>
          <LayerStack spread={spread} scan={scan} className="h-full w-full scale-[0.62] sm:scale-90 lg:scale-[1.15]" />
        </motion.div>
      </div>
      <p className="sr-only">Example scan: {LAYERS.map((l) => `${l.name} ${l.verdict}`).join(", ")}.</p>
    </section>
  );
}

/** Hero drifts up, shrinks slightly and fades as you scroll past it. */
function useHeroScroll() {
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const y = useTransform(scrollYProgress, [0, 1], [0, 140]);
  const scale = useTransform(scrollYProgress, [0, 1], [1, 0.94]);
  const opacity = useTransform(scrollYProgress, [0, 0.75], [1, 0]);
  // "none" (not blur(0px)) at rest: any filter here would disable the search
  // card's backdrop blur
  const blur = useTransform(scrollYProgress, (v) => (v < 0.2 ? "none" : `blur(${Math.min(6, ((v - 0.2) / 0.7) * 6).toFixed(2)}px)`));
  return { ref, style: reduce ? undefined : { y, scale, opacity, filter: blur } };
}

export default function Home() {
  usePageTitle("");
  const hero = useHeroScroll();
  const apiExample = `curl -H "X-API-Key: $KEY" -H "X-API-Secret: $SECRET" ${typeof window !== "undefined" ? window.location.origin : ""}/api/check/example.com`;

  return (
    <div className="mx-auto max-w-[1440px] min-[1920px]:max-w-[1680px] px-4 sm:px-6 lg:px-12">
      {/* Hero */}
      <motion.section ref={hero.ref} style={hero.style} className="relative grid origin-top items-center gap-4 pb-16 pt-14 text-center will-change-transform sm:pt-20 lg:min-h-[calc(100svh-4rem)] lg:grid-cols-[minmax(0,11fr)_minmax(0,9fr)] lg:gap-8 lg:pb-24 lg:pt-10 lg:text-left">
        <div>
        {/* Letters flip up in 3D; .split-flip adds the glint on the violet phrase (index.css) */}
        <h1 className="split-flip mx-auto max-w-4xl text-balance font-display text-[40px] font-bold leading-[1.02] tracking-[-0.035em] sm:text-[60px] lg:mx-0 lg:text-[72px] xl:text-[84px]">
          <RiseText
            by="char"
            flip
            parts={[
              ["Is your domain ", "text-white"],
              ["actually protected?", "text-violet-soft"],
            ]}
          />
        </h1>

        <motion.p
          className="mx-auto mt-6 max-w-2xl text-[16px] leading-relaxed text-ink-muted sm:text-[17px] lg:mx-0 lg:max-w-xl"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.18 }}
        >
          Having an SPF record isn't the same as being protected. MailGuard Pro runs 11 checks on your email setup and tells you exactly what to fix before spoofed mail reaches anyone's inbox.
        </motion.p>

        <motion.div
          className="mx-auto mt-10 max-w-3xl text-left lg:mx-0"
          initial={{ opacity: 0, y: 20, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.8, delay: 0.28, ease: [0.16, 1, 0.3, 1] }}
        >
          <DomainSearch autoFocus magnetic />
        </motion.div>

        <motion.p
          className="mt-5 inline-flex items-center gap-2 text-[12.5px] text-ink-dim"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.5 }}
        >
          <Lock className="h-3.5 w-3.5" /> Public DNS records only. No login, no credentials, no mailbox access.
        </motion.p>
        </div>

        <motion.div
          initial={{ opacity: 0, scale: 0.9, filter: "blur(12px)" }}
          animate={{ opacity: 1, scale: 1, filter: "blur(0px)", transitionEnd: { filter: "none" } }}
          transition={{ duration: 1.2, delay: 0.2, ease: [0.16, 1, 0.3, 1] }}
        >
          <HeroLayerStack className="mx-auto h-[300px] w-full scale-[0.62] sm:h-[440px] sm:scale-90 lg:h-[600px] lg:scale-[1.12]" />
        </motion.div>
      </motion.section>

      <Scoreboard />

      <ScanSequence />

      {/* Inspection demo */}
      <section className="mt-28">
        <Reveal>
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-3xl font-semibold tracking-tight text-white sm:text-[36px]">
                <SplitReveal text="Every protocol, explained and fixable" />
              </h2>
            </div>
            <p className="max-w-md text-[14px] text-ink-muted">Pick a protocol to see the kind of finding MailGuard produces. Your own report uses live DNS.</p>
          </div>
        </Reveal>
        <Reveal delay={0.05} from="scale">
          <InspectionDemo />
        </Reveal>
      </section>

      <Comparison />

      {/* API strip */}
      <section className="mt-10">
        <Reveal>
          <Tilt>
          <Card className="flex flex-col gap-4 p-5 md:flex-row md:items-center md:justify-between">
            <div className="flex items-center gap-4">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/[0.06] text-violet-soft">
                <Terminal className="h-[18px] w-[18px]" />
              </span>
              <div>
                <h3 className="font-display text-[16px] font-semibold text-white">Add MailGuard to your CI/CD</h3>
                <p className="text-[13px] text-ink-dim">
                  Use the JSON API to catch DNS changes before they break delivery. <Link to="/docs" className="text-violet-soft hover:text-white">API docs →</Link>
                </p>
              </div>
            </div>
            <div className="flex min-w-0 items-center gap-2">
              <code className="scrollbar-thin min-w-0 overflow-x-auto whitespace-nowrap rounded-lg bg-black/50 px-3 py-2 font-mono text-[12px] text-violet-soft">GET /api/check/example.com</code>
              <CopyButton text={apiExample} label="Copy curl" className="shrink-0 border border-white/10" />
            </div>
          </Card>
          </Tilt>
        </Reveal>
      </section>

      {/* Closing call to action */}
      <section className="relative mt-40 pb-8 text-center">
        <div aria-hidden className="pointer-events-none absolute inset-x-0 -top-24 mx-auto h-72 max-w-3xl rounded-full bg-violet/20 blur-[120px]" />
        <h2 className="relative mx-auto max-w-4xl text-balance font-display text-[40px] font-bold leading-[1.02] tracking-[-0.035em] text-white sm:text-[64px] lg:text-[80px]">
          <SplitReveal text="Find the gap before a spoofer does." />
        </h2>
        <Reveal delay={0.15} className="relative mx-auto mt-10 max-w-2xl">
          <div className="text-left">
            <DomainSearch />
          </div>
        </Reveal>
      </section>
    </div>
  );
}
