import { animate, motion, useMotionValue, useMotionValueEvent, useReducedMotion, useScroll, useTransform, type MotionValue } from "motion/react";
import { ArrowRight, BookOpen, KeyRound, Lock, RotateCcw, Server, ShieldCheck, ShieldHalf, Workflow } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import networkFiber from "../assets/story/network-fiber.webp";
import gatesCorridor from "../assets/story/gates-corridor.webp";
import ghFixes from "../assets/story/gh-fixes.webp";
import ghScore from "../assets/story/gh-score.webp";
import passportClosed from "../assets/story/passport-closed.webp";
import passportStamped from "../assets/story/passport-stamped.webp";
import rolloutSteps from "../assets/story/rollout-steps.webp";
import scoreRing from "../assets/pages/results.webp";
import stripeScore from "../assets/story/stripe-score.webp";
import DomainSearch from "../components/DomainSearch";
import { scrollToY, useLenis } from "../components/SmoothScroll";
import BrowserFrame from "../components/story/BrowserFrame";
import Passport, { CLAIM, H, P, SLOT_W, SLOT_X, slotTop } from "../components/story/Passport";
import { Badge, CountUp, Eyebrow, RiseText, ScoreRing, Tilt } from "../components/ui";
import { dmarcPolicy, gates, nextStep, RECORDED, ROLLOUT, SENDERS, type Outcome, type Sender } from "../lib/forgery";
import { gradeTone } from "../lib/format";
import { bezier, CHAPTERS, chapterAt, chapterWindow, HOLD, N, scrollForChapter, span, STEP_VH, track, type Pose, type Pt } from "../lib/story";
import { usePageTitle } from "../lib/usePageTitle";

const H2 = "font-display text-[clamp(1.5rem,1rem+1.6vw,2.6rem)] font-bold leading-[1.02] tracking-[-0.025em] text-white text-balance";
const BODY = "text-[13.5px] leading-relaxed text-ink-muted lg:text-[15px]";
// The story's panels sit over photos and beams that move every frame, where a backdrop blur
// re-renders on every frame and made scrolling lag; a near-opaque panel looks the same and costs nothing
const STORY_GLASS = "glass-overlay bg-[rgb(15_15_22/0.92)] [backdrop-filter:none] [-webkit-backdrop-filter:none]";
const PANEL = `${STORY_GLASS} rounded-3xl p-5 lg:p-7`;
const PHONE_Q = "(max-width: 1023px)";

/* The passport's path through the story: x/y are % of the stage, s its scale (sized large so its pages are readable). */
const DESKTOP: Pose[] = [
  { c: 0, x: 68, y: 50, s: 1.68 }, { c: 0.45, x: 68, y: 50, s: 1.68 },
  { c: 1, x: 59.9, y: 64, s: 1.12 }, { c: 1.72, x: 59.9, y: 64, s: 1.12 },
  { c: 2, x: 65.5, y: 52, s: 1.47 }, { c: 2.45, x: 65.5, y: 52, s: 1.47 },
  { c: 2.72, x: 63.2, y: 58, s: 1.33 }, { c: 3, x: 62, y: 46, s: 1.01 }, { c: 3.45, x: 62, y: 46, s: 1.01 },
  { c: 4, x: 61.2, y: 50, s: 1.2 }, { c: 4.45, x: 61.2, y: 50, s: 1.2 },
  { c: 5, x: 62, y: 33, s: 1.15 }, { c: 5.45, x: 62, y: 33, s: 1.15 },
  { c: 6, x: 66, y: 46, s: 1.33 }, { c: 6.45, x: 66, y: 46, s: 1.33 },
  { c: 7, x: 72, y: 52, s: 1.61 },
];
const PHONE: Pose[] = [
  { c: 0, x: 50, y: 23, s: 1.08 }, { c: 0.45, x: 50, y: 23, s: 1.08 },
  { c: 1, x: 50, y: 17, s: 0.65 }, { c: 1.72, x: 50, y: 17, s: 0.65 },
  { c: 2, x: 50, y: 22, s: 0.8 }, { c: 2.45, x: 50, y: 22, s: 0.8 },
  { c: 2.72, x: 50, y: 24, s: 0.8 }, { c: 3, x: 50, y: 19, s: 0.76 }, { c: 3.45, x: 50, y: 19, s: 0.76 },
  { c: 4, x: 50, y: 20, s: 0.8 }, { c: 4.45, x: 50, y: 20, s: 0.8 },
  { c: 5, x: 50, y: 18, s: 0.76 }, { c: 5.45, x: 50, y: 18, s: 0.76 },
  { c: 6, x: 50, y: 20, s: 0.8 }, { c: 6.45, x: 50, y: 20, s: 0.8 },
  { c: 7, x: 50, y: 22, s: 1.08 },
];
/** Where DNS answers from, in passport coordinates (it travels with the passport). */
const DNS_DESKTOP: Pt = [440, -130];
const DNS_PHONE: Pt = [P, 500];

/** The flight from the "billing@" line to DNS: trails and the travelling line share it. */
function curve(dns: Pt, phone: boolean, bend = 0): [Pt, Pt, Pt, Pt] {
  const [sx, sy] = CLAIM;
  return phone
    ? [CLAIM, [sx + 70 + bend, sy + 150], [dns[0] + 150 - bend, dns[1] - 160], dns]
    : [CLAIM, [sx + 160, sy + 160 + bend], [dns[0] - 220, dns[1] + 120 - bend], dns];
}

const STORY_KEY = "mailguard.story.domain";
/** The recorded domain after the one shown last time (first visit: the first one). */
function nextStoryDomain() {
  let last: string | null = null;
  try {
    last = localStorage.getItem(STORY_KEY);
  } catch {
    /* storage blocked */
  }
  const i = RECORDED.findIndex((r) => r.domain === last);
  return RECORDED[(i + 1) % RECORDED.length].domain;
}

const SCORE_SHOT: Record<string, string> = { "github.com": ghScore, "stripe.com": stripeScore };

function useIsPhone() {
  const [phone, setPhone] = useState(() => typeof window !== "undefined" && window.matchMedia(PHONE_Q).matches);
  useEffect(() => {
    const m = window.matchMedia(PHONE_Q);
    const on = () => setPhone(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return phone;
}

const useWin = (c: MotionValue<number>, k: number) => {
  const w = chapterWindow(k);
  return useTransform(c, w.input, w.output);
};
/** Opacity that ramps in over [a0, a1] and out over [b0, b1]. */
const useFade = (c: MotionValue<number>, a0: number, a1: number, b0 = 99, b1 = 100) => useTransform(c, [a0, a1, b0, b1], [0, 1, 1, 0]);

/* ------------------------------------------------------------------ backdrops */

function Backdrop({ c, src, fade, position, mirror = false, blur = 0, opacity = 1, show }: { c: MotionValue<number>; src: string; fade: [number, number, number, number]; position: string; mirror?: boolean; blur?: number; opacity?: number; show: boolean }) {
  const o = useTransform(c, fade, [0, opacity, opacity, 0]);
  // Each photo arrives zoomed in and settles while it holds, then pushes on as it leaves: depth on every hand-off
  const scale = useTransform(c, [fade[0], (fade[1] + fade[2]) / 2, fade[3]], [1.24, 1.04, 1.14]);
  // ...and opens out from a centre band as it fades in, so hand-offs read as a cut, not a dissolve
  const clipPath = useTransform(c, [fade[0], fade[1]], ["inset(32% 0% 32% 0%)", "inset(0% 0% 0% 0%)"]);
  if (!show) return null;
  return (
    <motion.img
      src={src}
      alt=""
      decoding="async"
      className="absolute inset-0 h-full w-full max-w-none object-cover"
      style={{ opacity: o, scale, clipPath, scaleX: mirror ? -1 : 1, objectPosition: position, filter: blur ? `blur(${blur}px)` : undefined }}
    />
  );
}

/* ------------------------------------------------------------------ things on the passport */

const PASS_INK = "#1d7a35";
const FAIL_INK = "#b42318";

function RecordVisa({ i, c, dns, label, value }: { i: number; c: MotionValue<number>; dns: Pt; label: string; value: string }) {
  const end: Pt = [SLOT_X + SLOT_W / 2, slotTop(i) + 28];
  const p = useTransform(c, (v) => span(v, 1.46 + i * 0.05, 1.72 + i * 0.05));
  const x = useTransform(p, (t) => dns[0] + (end[0] - dns[0]) * t - SLOT_W / 2);
  const y = useTransform(p, (t) => dns[1] + (end[1] - dns[1]) * t - Math.sin(t * Math.PI) * 70 - 28);
  const scale = useTransform(p, [0, 1], [0.7, 1]);
  // stays in its slot until the cover swings shut over it
  const o = useTransform(c, [1.46 + i * 0.05, 1.52 + i * 0.05, 6.62, 6.76], [0, 1, 1, 0]);
  return (
    <motion.div className="absolute left-0 top-0 rounded-md px-2 py-1.5" style={{ x, y, scale, opacity: o, width: SLOT_W, height: 56, background: "#fbf8f1", border: "1px solid rgb(75 63 208 / 0.45)", boxShadow: "0 6px 14px -6px rgb(31 27 46 / 0.45)", color: "#1f1b2e" }}>
      <div className="flex items-center gap-1">
        <span className="font-mono text-[9px] font-bold tracking-[0.1em]" style={{ color: "#4b3fd0" }}>{label}</span>
        <ShieldCheck className="ml-auto h-3 w-3" style={{ color: "#4b3fd0" }} />
      </div>
      <p className="mt-0.5 line-clamp-2 break-all font-mono text-[8.5px] leading-[1.25]">{value}</p>
    </motion.div>
  );
}

function Stamp({ i, c, walk, name, pass, detail }: { i: number; c: MotionValue<number>; walk: MotionValue<number>; name: string; pass: boolean; detail: string }) {
  const at = [
    [P + P * 0.52, 92, -12],
    [P + P * 0.42, 172, 7],
    [P + P * 0.56, 252, -5],
  ][i];
  const land = useTransform(walk, [0.12 + i * 0.3, 0.26 + i * 0.3], [0, 1]);
  const collapse = useTransform(c, [3.5, 3.85], [0, 1]);
  const x = useTransform(collapse, (k) => at[0] + (P * 1.5 - at[0]) * k);
  const y = useTransform(collapse, (k) => at[1] + (H / 2 - at[1]) * k);
  // Drops in from well above the page, hits (slightly squashed), springs back: a stamp, not a fade
  const hit = useTransform(land, [0, 0.6, 0.8, 1], [2.7, 0.9, 1.05, 1]);
  const scale = useTransform([hit, collapse], ([h, k]: number[]) => h * (1 - 0.6 * k));
  const opacity = useTransform([land, collapse], ([l, k]: number[]) => Math.min(1, l * 3) * (1 - k));
  const rotate = useTransform(land, [0, 0.6], [at[2] - 16, at[2]]);
  // the ink ring that spreads from the impact
  const ringScale = useTransform(land, [0.55, 1], [0.7, 1.9]);
  const ringO = useTransform([land, collapse], ([l, k]: number[]) => (l < 0.55 ? 0 : Math.sin(((l - 0.55) / 0.45) * Math.PI) * 0.7 * (1 - k)));
  const ink = pass ? PASS_INK : FAIL_INK;
  return (
    <motion.div className="absolute left-0 top-0" style={{ x, y, scale, opacity }}>
      <motion.div aria-hidden className="absolute left-0 top-0 h-[64px] w-[120px] -translate-x-1/2 -translate-y-1/2 rounded-xl border-2" style={{ borderColor: ink, scale: ringScale, opacity: ringO, rotate }} />
      <motion.div className="-translate-x-1/2 -translate-y-1/2 rounded-lg border-[3px] px-3 py-1 text-center" style={{ borderColor: ink, color: ink, rotate, background: "rgb(251 248 241 / 0.82)" }}>
        <p className="font-mono text-[9px] font-bold tracking-[0.18em]">{name}</p>
        <p className="font-display text-[22px] font-extrabold leading-none tracking-wide">{pass ? "PASS" : "FAIL"}</p>
        <p className="font-mono text-[8.5px] font-semibold">{detail}</p>
      </motion.div>
    </motion.div>
  );
}

function Trails({ c, dns, phone }: { c: MotionValue<number>; dns: Pt; phone: boolean }) {
  const draw = useTransform(c, [0.55, 1], [0, 1]);
  const o = useFade(c, 0.5, 0.62, 1.86, 2);
  const paths = [0, 60, -50].map((bend) => {
    const [p0, p1, p2, p3] = curve(dns, phone, bend);
    return `M${p0} C ${p1}, ${p2}, ${p3}`;
  });
  return (
    <motion.svg aria-hidden className="absolute left-0 top-0 overflow-visible" width={1} height={1} style={{ opacity: o }}>
      <defs>
        <linearGradient id="story-trail" gradientUnits="userSpaceOnUse" x1={CLAIM[0]} y1={CLAIM[1]} x2={dns[0]} y2={dns[1]}>
          <stop offset="0" stopColor="#cdbfff" stopOpacity="0.3" />
          <stop offset="0.6" stopColor="#9b84ff" />
          <stop offset="1" stopColor="#ff5fae" />
        </linearGradient>
      </defs>
      {paths.map((d, k) => (
        <motion.path key={k} d={d} fill="none" stroke="url(#story-trail)" strokeWidth={k === 0 ? 3 : 1.5} strokeLinecap="round" style={{ pathLength: draw, filter: "drop-shadow(0 0 6px #9b84ff)" }} />
      ))}
    </motion.svg>
  );
}

function ClaimChip({ c, dns, domain, big }: { c: MotionValue<number>; dns: Pt; domain: string; big: boolean }) {
  const t = useTransform(c, (v) => span(v, 0.55, 1));
  const pts = curve(dns, big);
  const x = useTransform(t, (k) => bezier(k, ...pts)[0]);
  const y = useTransform(t, (k) => bezier(k, ...pts)[1]);
  const o = useFade(c, 0.5, 0.58, 1.45, 1.6);
  return (
    <motion.div className="absolute left-0 top-0" style={{ x, y, opacity: o }}>
      <span className="inline-flex -translate-x-1/2 -translate-y-1/2 items-center gap-2 whitespace-nowrap rounded-full border border-fail/50 bg-[#1d1320] px-3.5 py-2 font-mono text-ink shadow-[0_14px_34px_-10px_rgb(0_0_0_/_0.9)]" style={{ fontSize: big ? 24 : 13 }}>
        billing@{domain}
        <span className="rounded-full bg-violet/30 px-1.5 text-violet-soft">?</span>
      </span>
    </motion.div>
  );
}

function DnsNode({ c, dns, domain, big }: { c: MotionValue<number>; dns: Pt; domain: string; big: boolean }) {
  const o = useFade(c, 0.62, 0.9, 1.86, 2);
  const asks = [`TXT ${domain}`, `TXT _dmarc.${domain}`, `TXT <selector>._domainkey`, `MX ${domain}`];
  return (
    <motion.div className="absolute left-0 top-0" style={{ x: dns[0], y: dns[1], opacity: o }}>
      <div className={`${STORY_GLASS} -translate-x-1/2 rounded-2xl px-4 py-3 ${big ? "translate-y-[45%]" : "translate-y-[-128%]"}`} style={{ scale: big ? 2.2 : 1, transformOrigin: big ? "50% 0%" : "50% 100%" }}>
        <div className="flex items-center gap-2">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-violet/25"><Server className="h-4 w-4 text-violet-soft" /></span>
          <span className="font-display text-[15px] font-semibold text-white">DNS</span>
        </div>
        {!big && (
          <ul className="mt-2 space-y-0.5 font-mono text-[11.5px] text-ink-muted">
            {asks.map((a) => <li key={a}>{a}?</li>)}
          </ul>
        )}
      </div>
    </motion.div>
  );
}

/** The dark plate that takes over the visa page for the score, the ladder and the proof seal. */
function Plate({ c, children }: { c: MotionValue<number>; children: ReactNode }) {
  const o = useFade(c, 3.62, 3.92, 6.42, 6.58);
  return (
    <motion.div className="absolute top-0 overflow-hidden rounded-r-[14px] border border-white/10" style={{ left: P, width: P, height: H, opacity: o, background: "radial-gradient(120% 90% at 50% 0%, #1d1a3a 0%, #0f0e18 70%)" }}>
      {children}
    </motion.div>
  );
}

const OUT: Record<Outcome, { word: string; tone: string; why: string }> = {
  rejected: { word: "Rejected.", tone: "text-pass", why: "DMARC fails and p=reject asks receivers to refuse it." },
  spam: { word: "Spam folder.", tone: "text-warn", why: "DMARC fails and p=quarantine asks receivers to file it as spam." },
  inbox: { word: "Delivered.", tone: "text-fail-ink", why: "Nothing tells receivers to stop it." },
};

/* ------------------------------------------------------------------ chapter panel */

const OPEN = "inset(-20% -20% -20% -20%)";
function Chapter({ k, c, active, className, children }: { k: number; c: MotionValue<number>; active: number; className: string; children: ReactNode }) {
  const o = useWin(c, k);
  // In from below while a wipe uncovers it top to bottom, then lifts away during the hand-off
  const inAt: [number, number] = [k - 0.3, k - 0.04];
  const outAt: [number, number] = [k + HOLD + 0.05, k + HOLD + 0.21];
  const y = useTransform(c, k === 0 ? [0, ...outAt] : k === N - 1 ? inAt : [...inAt, ...outAt], k === 0 ? [0, 0, -56] : k === N - 1 ? [72, 0] : [72, 0, 0, -56]);
  const clipPath = useTransform(c, inAt, [k === 0 ? OPEN : "inset(-20% -20% 100% -20%)", OPEN]);
  return (
    <motion.section aria-labelledby={`ch-${k}`} inert={active !== k} style={{ opacity: o, y, clipPath }} className={`absolute z-20 ${active === k ? "" : "pointer-events-none"} ${className}`}>
      {children}
    </motion.section>
  );
}

/* ------------------------------------------------------------------ the story */

export default function Home() {
  usePageTitle("");
  const reduce = !!useReducedMotion();
  const phone = useIsPhone();
  const lenis = useLenis();
  const container = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const geo = useRef({ start: 0, range: 1 });
  const [stageW, setStageW] = useState(1440);
  const [stageH, setStageH] = useState(788);

  const measure = useCallback(() => {
    const el = container.current;
    const st = stageRef.current;
    if (!el || !st) return;
    const top = el.getBoundingClientRect().top + window.scrollY;
    geo.current = { start: top - parseFloat(getComputedStyle(st).top), range: Math.max(1, el.offsetHeight - st.offsetHeight) };
    setStageW(st.offsetWidth);
    setStageH(st.offsetHeight);
  }, []);
  useLayoutEffect(() => {
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [measure]);

  const { scrollY } = useScroll();
  const raw = useTransform(scrollY, (y) => Math.max(0, Math.min(1, (y - geo.current.start) / geo.current.range)) * (N - 1));
  // Reduced motion: each chapter is a still, composed frame and scrolling cuts between them.
  const reduceRef = useRef(reduce);
  reduceRef.current = reduce;
  const c = useTransform(raw, (v) => (reduceRef.current ? chapterAt(v) : v));

  const [active, setActive] = useState(0);
  const [reached, setReached] = useState(0);
  const [opened, setOpened] = useState(false);
  useMotionValueEvent(raw, "change", (v) => {
    const k = chapterAt(v);
    setActive(k);
    setReached((r) => Math.max(r, k));
    if (v > 0.3) setOpened(true); // scrolling past opens it too: nobody is trapped behind a click
  });
  useEffect(() => {
    const k = chapterAt(raw.get());
    setActive(k);
    setReached(k);
    if (raw.get() > 0.3) setOpened(true);
  }, [raw]);

  const go = useCallback(
    (k: number) => {
      measure();
      scrollToY(lenis, scrollForChapter(k, geo.current.start, geo.current.range), { immediate: reduceRef.current });
    },
    [lenis, measure],
  );

  // The cover swings open, then the page carries you into the next chapter.
  const openMv = useMotionValue(0);
  useEffect(() => {
    if (!opened) return;
    const a = animate(openMv, 1, reduce ? { duration: 0 } : { duration: 0.95, ease: [0.16, 1, 0.3, 1] });
    return () => a.stop();
  }, [opened, reduce, openMv]);
  const openTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const open = () => {
    if (opened) return;
    setOpened(true);
    clearTimeout(openTimer.current);
    openTimer.current = setTimeout(() => go(1), reduce ? 0 : 1000);
  };
  useEffect(() => () => clearTimeout(openTimer.current), []);

  // Space / PageDown / arrows move a whole chapter.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      if (t?.closest("[role=dialog]")) return;
      const onControl = !!t && (t.tagName === "BUTTON" || t.tagName === "A");
      let to: number | null = null;
      if (e.key === "PageDown" || e.key === "ArrowRight" || (e.key === "ArrowDown" && !onControl) || (e.key === " " && !onControl && !e.shiftKey)) to = active + 1;
      else if (e.key === "PageUp" || e.key === "ArrowLeft" || (e.key === "ArrowUp" && !onControl) || (e.key === " " && !onControl && e.shiftKey)) to = active - 1;
      if (to === null || to < 0 || to > N - 1) return;
      e.preventDefault();
      if (active === 0 && !opened) open();
      else go(to);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  /* shared story state */
  // Each visit opens the next recorded domain's passport (the effect stores which one)
  const [domain, setDomain] = useState(nextStoryDomain);
  useEffect(() => {
    try {
      localStorage.setItem(STORY_KEY, domain);
    } catch {
      /* private mode: rotation just restarts */
    }
  }, [domain]);
  const ex = RECORDED.find((r) => r.domain === domain)!;
  const [pickFrom] = useState(domain);
  const [sender, setSender] = useState<Sender>("forger");
  const g = gates(ex, sender);
  const policy = dmarcPolicy(ex.dmarc);
  const [stage, setStage] = useState(0);
  const [evidence, setEvidence] = useState(false);
  const [layer, setLayer] = useState("spf");
  const next = nextStep(ROLLOUT[stage].policy);

  /* the passport's path */
  const kf = track(phone ? PHONE : DESKTOP);
  // Phones fit by width and height (788 = the stage on a 390×844 phone): a wide but short
  // screen (iPhone Pro Max with Safari's bars) otherwise grew the passport into the headline
  const fit = phone ? Math.max(0.75, Math.min(1.6, stageW / 390, stageH / 788)) : Math.max(0.7, Math.min(1.15, stageW / 1440));
  const tx = useTransform(c, kf.c, kf.x);
  const ty = useTransform(c, kf.c, kf.y);
  const ts = useTransform(c, kf.c, kf.s.map((s) => s * fit));
  const tr = useTransform(c, [0, 0.45, 1, 6.45, 7], [-5, -5, 0, 0, -4]);
  const dns = phone ? DNS_PHONE : DNS_DESKTOP;
  const closeP = useTransform(c, (v) => span(v, 6.58, 6.98));
  const openAmt = useTransform([openMv, closeP], ([o, k]: number[]) => o * (1 - k));
  const claimDim = useTransform(c, [0.5, 0.6, 1.5, 1.8], [0, 1, 1, 0]);
  const coverStamp = useTransform(c, [6.9, 7], [0, 1]);
  const walk = useTransform(c, (v) => span(v, 2.72, 3));
  // The booklet dips a few px each time a stamp hits it (impact lands at 0.6 of each stamp's drop)
  const thump = useTransform(walk, (w) => [0, 1, 2].reduce((d, i) => d + 9 * Math.max(0, 1 - Math.abs(w - (0.204 + i * 0.3)) / 0.045), 0));
  const ringO = useFade(c, 3.7, 3.95, 4.5, 4.7);
  const ladderO = useFade(c, 4.6, 4.9, 5.5, 5.7);
  const sealO = useFade(c, 5.62, 5.9, 6.4, 6.52);
  const sealScale = useTransform(c, [5.62, 5.95], [1.25, 1]);
  const [ringKey, setRingKey] = useState(0);
  useEffect(() => {
    if (active === 4) setRingKey((n) => n + 1);
  }, [active]);

  /* things that live beside the passport (wide screens) */
  const scoreShotO = useFade(c, 3.7, 4, 4.55, 4.75);
  const scoreShotY = useTransform(c, [3.6, 4], [40, 0]);
  const fixesO = useFade(c, 4.5, 4.7, 5.55, 5.75);
  const fixesClip = useTransform(c, (v) => `inset(0 0 ${100 - span(v, 4.5, 4.98) * 100}% 0 round 16px)`);
  const leadScrimO = useTransform(c, [0, 0.55, 0.8, 6.3, 6.7], [1, 1, 0, 0, 1]);

  const LAYERS = [
    { key: "spf", name: "SPF", pts: "30", color: "#9b84ff", icon: ShieldCheck, body: "Which servers may send for the domain. Every include is followed and DNS lookups are counted against the limit of 10." },
    { key: "dkim", name: "DKIM", pts: "25", color: "#58a6ff", icon: KeyRound, body: "Signing keys that prove a message is genuine. A selector MailGuard can't discover shows as unverified, not missing." },
    { key: "dmarc", name: "DMARC", pts: "30", color: "#ff5fae", icon: ShieldHalf, body: "What receivers do when neither SPF nor DKIM passes aligned with the From domain, and where reports go." },
    { key: "mx", name: "MX", pts: "15", color: "#3fb950", icon: Workflow, body: "Where inbound mail goes, and whether a second host takes over." },
    { key: "caps", name: "Caps", pts: "max", color: "#f59e0b", icon: Lock, body: "Critical flaws cap the grade whatever the points say: DMARC not enforced or no SPF caps it at 69, SPF ending in +all or a blocklisted mail server at 59. A failed lookup shows “?”, never a confident letter." },
  ];
  const cur = LAYERS.find((l) => l.key === layer)!;
  const records = [
    { label: "SPF · TXT", value: ex.spf },
    { label: "DKIM · KEYS", value: `${ex.dkimSelectors.length} selectors (${ex.dkimSelectors.slice(0, 4).join(", ")}…) · 2048-bit` },
    { label: "DMARC · TXT", value: ex.dmarc },
    { label: "MX", value: ex.mx.join(" · ") },
  ];
  const stampsDetail = [
    { name: "SPF", pass: g.spf === "pass", detail: g.spf },
    { name: "DKIM", pass: g.dkim === "pass", detail: g.dkim === "pass" ? "signed" : "no signature" },
    { name: "DMARC", pass: g.dmarc, detail: g.dmarc ? "aligned DKIM" : "no aligned pass" },
  ];
  const o = OUT[g.outcome];
  const genuine = sender === "forwarded";
  const verdictWord = genuine && g.outcome === "inbox" ? "Delivered." : o.word;
  const verdictTone = genuine ? "text-pass" : o.tone;
  const verdictWhy = genuine ? "DMARC passes on the aligned DKIM signature alone, so SPF failing at the forwarder doesn't matter." : o.why;

  const SIDE = "lg:left-[6%] lg:right-auto";
  const PHONE_POS = "inset-x-4 bottom-[4.5rem] lg:bottom-auto";

  return (
    <div ref={container} className="relative" style={{ height: `calc(${(N - 1) * STEP_VH}vh + 100dvh - 3.5rem)` }}>
      <div ref={stageRef} className="sticky top-14 h-[calc(100dvh-3.5rem)] overflow-hidden">
        {/* ---------- photographs, one per stretch of the story, crossing through each hand-off ---------- */}
        <div aria-hidden className="absolute inset-0">
          <Backdrop c={c} show src={passportClosed} fade={[-1, 0, 0.6, 0.9]} position={phone ? "8% 50%" : "50% 50%"} mirror={!phone} blur={phone ? 4 : 5} opacity={0.55} />
          <Backdrop c={c} show={reached >= 0} src={networkFiber} fade={[0.45, 0.85, 2.5, 2.8]} position={phone ? "35% 50%" : "center"} opacity={0.85} />
          <Backdrop c={c} show={reached >= 1} src={gatesCorridor} fade={[2.45, 2.8, 3.55, 3.85]} position={phone ? "50% 50%" : "34% 50%"} opacity={0.95} />
          <Backdrop c={c} show={reached >= 3} src={scoreRing} fade={[3.55, 3.95, 4.5, 4.85]} position={phone ? "62% 30%" : "64% 50%"} opacity={0.6} />
          <Backdrop c={c} show={reached >= 4} src={rolloutSteps} fade={[4.5, 4.9, 5.55, 5.85]} position={phone ? "80% 100%" : "70% 100%"} opacity={0.8} />
          <Backdrop c={c} show={reached >= 5} src={passportStamped} fade={[6.45, 6.9, 7, 7]} position={phone ? "85% 50%" : "70% 50%"} blur={3} opacity={0.6} />
          {/* scrims only where unpanelled copy sits: the left on wide screens, the bottom on phones */}
          <motion.div className="absolute inset-0 hidden lg:block" style={{ opacity: leadScrimO, background: "linear-gradient(90deg, rgb(7 6 13 / 0.9) 0%, rgb(7 6 13 / 0.6) 34%, transparent 56%)" }} />
          <motion.div className="absolute inset-0 lg:hidden" style={{ opacity: leadScrimO, background: "linear-gradient(0deg, rgb(7 6 13 / 0.97) 0%, rgb(7 6 13 / 0.88) 42%, transparent 64%)" }} />
        </div>

        {/* ---------- beside the passport: the real product (wide screens) ---------- */}
        {reached >= 3 && SCORE_SHOT[domain] && (
          <motion.div aria-hidden className="absolute right-[4%] top-[12%] hidden w-[19%] xl:block" style={{ opacity: scoreShotO, y: scoreShotY }}>
            <BrowserFrame src={SCORE_SHOT[domain]} width={1100} height={domain === "github.com" ? 1402 : 1346} url={`mailguard-pro/results/${domain}`} alt="" />
          </motion.div>
        )}
        {reached >= 4 && (
          <motion.div aria-hidden className="absolute bottom-[5%] right-[3%] hidden w-[46%] lg:block" style={{ opacity: fixesO, clipPath: fixesClip }}>
            <BrowserFrame src={ghFixes} width={1800} height={778} url="mailguard-pro/results/github.com · Priority fixes" alt="" />
          </motion.div>
        )}

        {/* ---------- the domain passport: one object carried through every chapter ---------- */}
        <motion.div className="pointer-events-none absolute inset-0 z-10" style={{ x: tx, y: ty }}>
          <motion.div className="absolute left-0 top-0" style={{ scale: ts, rotate: tr, y: thump }}>
            <div className="absolute left-0 top-0 -translate-x-1/2 -translate-y-1/2" aria-hidden={opened}>
              <Passport domain={domain} open={openAmt} claimDim={claimDim} coverStamp={coverStamp} stampText={`Checked · ${ex.score}/100 ${ex.grade}`}>
                {!opened && (
                  <button
                    type="button"
                    onClick={open}
                    aria-label={`Open the domain passport of ${domain}`}
                    className="pointer-events-auto absolute top-0 rounded-r-[14px] rounded-l-[4px] outline-offset-8 transition-transform duration-200 hover:scale-[1.015] active:scale-[0.99]"
                    style={{ left: P, width: P, height: H }}
                  />
                )}
                <Trails c={c} dns={dns} phone={phone} />
                <DnsNode c={c} dns={dns} domain={domain} big={phone} />
                <ClaimChip c={c} dns={dns} domain={domain} big={phone} />
                {records.map((r, i) => <RecordVisa key={r.label} i={i} c={c} dns={dns} label={r.label} value={r.value} />)}
                {stampsDetail.map((s, i) => <Stamp key={s.name} i={i} c={c} walk={walk} {...s} />)}
                <Plate c={c}>
                  <motion.div className="absolute inset-0 grid place-items-center" style={{ opacity: ringO }}>
                    <div className="text-center">
                      <p className="label-tech text-ink-dim">Score · {domain}</p>
                      <div className="mt-3">
                        <ScoreRing key={`${ringKey}-${domain}`} score={ex.score} size={150} stroke={11} tone={gradeTone(ex.grade)}>
                          <div>
                            <p className="font-display text-[40px] font-bold leading-none text-white">{ex.score}</p>
                            <p className="mt-1 font-mono text-[12px] text-ink-dim">/100 · {ex.grade}</p>
                          </div>
                        </ScoreRing>
                      </div>
                      <div className="mx-auto mt-4 flex h-1.5 w-[170px] overflow-hidden rounded-full">
                        {LAYERS.slice(0, 4).map((l) => <span key={l.key} className="h-full" style={{ width: `${l.pts}%`, background: l.color, opacity: layer === l.key || layer === "caps" ? 1 : 0.35 }} />)}
                      </div>
                    </div>
                  </motion.div>
                  <motion.div className="absolute inset-0 px-5 pt-6" style={{ opacity: ladderO }}>
                    <p className="label-tech text-ink-dim">Rollout · DMARC</p>
                    <div className="mt-6 flex h-[200px] items-end gap-2.5">
                      {ROLLOUT.map((r, i) => (
                        <div key={r.policy} className="flex flex-1 flex-col items-center gap-2">
                          {i > stage && <Lock className="h-3.5 w-3.5 text-ink-dim" />}
                          <div className={`w-full rounded-md border transition-colors duration-300 ${i <= stage ? "border-violet-soft/60 bg-violet/50" : "border-white/12 bg-white/[0.05]"}`} style={{ height: 50 + i * 55 }} />
                          <span className={`font-mono text-[10.5px] ${i === stage ? "text-white" : "text-ink-dim"}`}>p={r.policy}</span>
                        </div>
                      ))}
                    </div>
                    <p className="mt-4 text-center font-mono text-[10px] text-ink-muted">next step waits for rua reports</p>
                  </motion.div>
                  <motion.div className="absolute inset-0 grid place-items-center" style={{ opacity: sealO, scale: sealScale }}>
                    <div className="grid h-[170px] w-[170px] -rotate-6 place-items-center rounded-full border-[3px] border-violet-soft/80 text-center shadow-[0_0_0_6px_rgb(205_191_255_/_0.08)]">
                      <div>
                        <p className="font-mono text-[9px] tracking-[0.2em] text-violet-soft">LABELED FAULTS</p>
                        <p className="font-display text-[40px] font-bold leading-none text-white">35/35</p>
                        <p className="mt-1 font-mono text-[9.5px] text-violet-soft">0 FALSE POSITIVES</p>
                      </div>
                    </div>
                  </motion.div>
                </Plate>
              </Passport>
            </div>
          </motion.div>
        </motion.div>

        {/* ---------- chapter copy ---------- */}
        <Chapter k={0} c={c} active={active} className={`${PHONE_POS} ${SIDE} lg:top-1/2 lg:w-[min(36rem,40%)] lg:-translate-y-1/2`}>
          <Eyebrow>Free · reads public DNS only</Eyebrow>
          <h1 id="ch-0" className="mt-3 font-display text-[clamp(1.85rem,1rem+2.5vw,3.6rem)] font-extrabold leading-[0.98] tracking-[-0.03em] text-balance">
            <RiseText parts={[["A message from ", "text-hero"], [`billing@${domain}`, "text-violet-soft"], [" just arrived. Can it prove who sent it?", "text-hero"]]} />
          </h1>
          <p className={`mt-3 max-w-md ${BODY}`}>Every domain carries a passport in public DNS. Open it and follow the checks a receiving server runs.</p>
          <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
            <button type="button" onClick={open} disabled={opened} className="btn btn-primary h-11 px-5 text-[14px]">
              <BookOpen aria-hidden className="h-4 w-4" /> {opened ? "Opened" : "Open it"}
            </button>
            <Link to={`/results/${domain}`} className="text-[13px] text-ink-muted underline-offset-4 hover:text-white hover:underline">Skip to the real report</Link>
          </div>
        </Chapter>

        <Chapter k={1} c={c} active={active} className={`${PHONE_POS} ${SIDE} lg:top-[9%] lg:w-[min(31rem,36%)]`}>
          <div className={PANEL}>
            <span className="label-tech text-violet-soft">1 · The question</span>
            <h2 id="ch-1" className={`mt-3 ${H2}`}>The receiving server asks DNS who may send for {domain}.</h2>
            <p className={`mt-3 ${BODY}`}>Before it trusts the From line it looks up four public records: the allowed senders, the signing keys, the policy, and where mail goes. MailGuard asks the same questions.</p>
          </div>
        </Chapter>

        <Chapter k={2} c={c} active={active} className={`${PHONE_POS} ${SIDE} lg:top-1/2 lg:w-[min(30rem,34%)] lg:-translate-y-1/2`}>
          <div className={PANEL}>
            <span className="label-tech text-violet-soft">2 · The answer</span>
            <h2 id="ch-2" className={`mt-3 ${H2}`}>Four records come back as its visa pages.</h2>
            <p className={`mt-3 ${BODY}`}>{domain}'s real records, recorded from a MailGuard scan on {ex.recordedOn}.</p>
            <dl className="mt-3 space-y-1.5 font-mono text-[11.5px] leading-snug">
              {records.map((r) => (
                <div key={r.label} className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-2">
                  <dt className="text-violet-soft">{r.label}</dt>
                  <dd className="truncate text-ink-muted" title={r.value}>{r.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </Chapter>

        <Chapter k={3} c={c} active={active} className={`${PHONE_POS} ${SIDE} lg:top-[7%] lg:w-[min(30rem,34%)]`}>
          <div className={PANEL}>
            <span className="label-tech text-violet-soft">3 · The checks</span>
            <h2 id="ch-3" className={`mt-2 ${H2}`}>Three checkpoints stamp it.</h2>
            <p className={`mt-2 hidden lg:block ${BODY}`}>DMARC passes only if SPF or DKIM passes aligned with the From domain (RFC 7489 §4.2). Otherwise the domain's policy decides.</p>
            <div className="mt-3 grid gap-2">
              <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Recorded example domain">
                <span className="w-14 text-[12px] text-ink-dim">Domain</span>
                {/* this visit's domain and the next two, so the row stays short */}
                {[0, 1, 2].map((k) => RECORDED[(RECORDED.findIndex((r) => r.domain === pickFrom) + k) % RECORDED.length]).map((r) => (
                  <button key={r.domain} type="button" aria-pressed={domain === r.domain} onClick={() => setDomain(r.domain)} className={`press rounded-lg border px-2.5 py-1 font-mono text-[12px] transition-colors ${domain === r.domain ? "border-violet/50 bg-violet/[0.18] text-white" : "border-white/10 text-ink-muted hover:text-white"}`}>
                    {r.domain}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Who really sent it">
                <span className="w-14 text-[12px] text-ink-dim">Sender</span>
                {(Object.keys(SENDERS) as Sender[]).map((s) => (
                  <button key={s} type="button" aria-pressed={sender === s} onClick={() => setSender(s)} className={`press rounded-lg border px-2.5 py-1 text-[12px] transition-colors ${sender === s ? "border-violet/50 bg-violet/[0.18] text-white" : "border-white/10 text-ink-muted hover:text-white"}`}>
                    {SENDERS[s].label}
                  </button>
                ))}
              </div>
              <p className="text-[12px] leading-snug text-ink-dim">The {SENDERS[sender].label.toLowerCase()} {SENDERS[sender].detail}.</p>
            </div>
            <div className="mt-3 border-t border-white/[0.07] pt-3" aria-live="polite" aria-atomic="true">
              <p className={`font-display text-2xl font-bold leading-none tracking-tight lg:text-3xl ${verdictTone}`}>{verdictWord}</p>
              <p className="mt-1.5 text-[12.5px] leading-snug text-ink-muted">
                <span className="font-mono">SPF {g.spf} · DKIM {g.dkim} · DMARC {g.dmarc ? "pass" : "fail"}</span>. {verdictWhy}
                <span className="hidden lg:inline"> Recorded policy: p={policy}; receivers make the final call.</span>
              </p>
            </div>
          </div>
        </Chapter>

        <Chapter k={4} c={c} active={active} className={`${PHONE_POS} ${SIDE} lg:top-1/2 lg:w-[min(30rem,32%)] lg:-translate-y-1/2`}>
          <div className={PANEL}>
            <span className="label-tech text-violet-soft">4 · The score</span>
            <h2 id="ch-4" className={`mt-2 ${H2}`}>The stamps add up to {ex.score}/100, grade {ex.grade}.</h2>
            <div className="mt-3 grid grid-cols-[repeat(5,minmax(max-content,1fr))] gap-1.5" role="group" aria-label="How the score is weighted">
              {LAYERS.map((l) => (
                <button
                  key={l.key}
                  type="button"
                  aria-pressed={layer === l.key}
                  onClick={() => setLayer(l.key)}
                  onMouseEnter={() => setLayer(l.key)}
                  onFocus={() => setLayer(l.key)}
                  className={`press rounded-xl border px-1.5 py-2 text-left transition-colors ${layer === l.key ? "border-violet/50 bg-violet/[0.16]" : "border-white/10 bg-white/[0.03] hover:border-white/25"}`}
                >
                  <span className="block h-1 w-5 rounded-full" style={{ background: l.color }} />
                  <span className="mt-1.5 block font-display text-[13px] font-semibold text-white">{l.name}</span>
                  <span className="block font-mono text-[10.5px] text-ink-muted">{l.pts}{l.key === "caps" ? "" : " pts"}</span>
                </button>
              ))}
            </div>
            <p className="mt-3 min-h-[4.5rem] text-[13px] leading-snug text-ink-muted" aria-live="polite">{cur.body}</p>
          </div>
        </Chapter>

        <Chapter k={5} c={c} active={active} className={`${PHONE_POS} ${SIDE} lg:top-1/2 lg:w-[min(30rem,34%)] lg:-translate-y-1/2`}>
          <div className={PANEL}>
            <span className="label-tech text-violet-soft">5 · The fix</span>
            <h2 id="ch-5" className={`mt-2 ${H2}`}>Fixes in order, and a rollout that waits for evidence.</h2>
            <p className={`mt-2 hidden lg:block ${BODY}`}>DNS can't show who sends mail for you, so each tightening step unlocks only when your aggregate (rua) reports show legitimate senders passing aligned SPF or DKIM.</p>
            <div className="mt-3 flex gap-1.5" role="group" aria-label="DMARC rollout stage">
              {ROLLOUT.map((r, i) => (
                <button key={r.policy} type="button" aria-pressed={stage === i} disabled={i > stage} onClick={() => { setStage(i); setEvidence(false); }} className={`press flex-1 rounded-xl border px-2 py-1.5 text-left transition-colors disabled:opacity-45 ${stage === i ? "border-violet/50 bg-violet/[0.16]" : "border-white/[0.1] bg-white/[0.03] hover:border-white/25"}`}>
                  <span className="flex items-center gap-1 label-tech text-ink-muted">{i > stage && <Lock aria-hidden className="h-3 w-3" />}Step {i + 1}</span>
                  <span className="mt-0.5 block font-mono text-[12px] text-white">p={r.policy}</span>
                </button>
              ))}
            </div>
            <div className="mt-2.5" aria-live="polite">
              <p className="text-[13px] text-white"><b className="font-semibold">{ROLLOUT[stage].verb}.</b> <span className="text-ink-muted">{ROLLOUT[stage].what}</span></p>
            </div>
            {next >= 0 ? (
              <div className="mt-2.5 border-t border-white/[0.07] pt-2.5">
                <label className="flex cursor-pointer items-start gap-2.5 text-[12.5px] leading-snug text-ink-muted">
                  <input type="checkbox" checked={evidence} onChange={(e) => setEvidence(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-[#7b5cff]" />
                  <span>{ROLLOUT[stage].gate}</span>
                </label>
                <button type="button" disabled={!evidence} onClick={() => { setStage(next); setEvidence(false); }} className="btn btn-primary mt-2.5 h-9 px-4 text-[13px]">
                  Unlock p={ROLLOUT[next].policy} <ArrowRight aria-hidden className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <button type="button" onClick={() => { setStage(0); setEvidence(false); }} className="btn btn-secondary mt-2.5 h-9 px-3 text-[13px]">
                <RotateCcw aria-hidden className="h-4 w-4" /> Start over
              </button>
            )}
          </div>
        </Chapter>

        <Chapter k={6} c={c} active={active} className={`${PHONE_POS} ${SIDE} lg:top-1/2 lg:w-[min(32rem,38%)] lg:-translate-y-1/2`}>
          <div className={PANEL}>
            <span className="label-tech text-violet-soft">6 · The proof</span>
            <h2 id="ch-6" className={`mt-2 ${H2}`}>We planted faults on purpose, then counted.</h2>
            <Tilt max={3}>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3.5">
                  <p className="font-display text-4xl font-semibold text-white tabular-nums"><CountUp value={35} /><span className="text-xl text-ink-dim"> / 35</span></p>
                  <p className="mt-1 text-[12.5px] leading-snug text-ink-muted">labeled faults detected by MailGuard, with 0 false positives</p>
                </div>
                <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3.5">
                  <p className="font-display text-4xl font-semibold text-ink-muted tabular-nums"><CountUp value={23} /><span className="text-xl text-ink-dim"> / 27</span></p>
                  <p className="mt-1 text-[12.5px] leading-snug text-ink-muted">detected by checkdmarc, of the faults it covers</p>
                </div>
              </div>
            </Tilt>
            <p className="mt-3 text-[13px] leading-snug text-ink-muted"><span className="text-white">100%</span> agreement with checkdmarc on 8 DNS facts across 20 domains. <Link to="/benchmark" className="text-violet-soft underline-offset-4 hover:underline">See the benchmark</Link></p>
            <p className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/[0.07] pt-3 text-[12px] text-ink-dim">
              <Badge tone="violet">Coming soon</Badge> Blocklist health · Message check · Monitoring
            </p>
          </div>
        </Chapter>

        <Chapter k={7} c={c} active={active} className={`${PHONE_POS} ${SIDE} lg:top-1/2 lg:w-[min(34rem,42%)] lg:-translate-y-1/2`}>
          <span className="label-tech text-violet-soft">7 · Your turn</span>
          <h2 id="ch-7" className="display-wide mt-3 font-display text-[clamp(2.1rem,1.1rem+3vw,4.2rem)] font-extrabold leading-[0.96] tracking-[-0.03em] text-white text-balance">Now check your own domain's passport.</h2>
          <p className={`mt-3 ${BODY}`}>Free, public DNS only, no login. Every finding comes with the record to publish.</p>
          <div className="mt-5">
            <DomainSearch size="lg" magnetic />
          </div>
        </Chapter>

        {/* ---------- chapter progress ---------- */}
        <nav aria-label="Chapters" className="absolute inset-x-0 bottom-[calc(0.5rem+env(safe-area-inset-bottom))] z-30 flex justify-center lg:inset-x-auto lg:bottom-auto lg:right-5 lg:top-1/2 lg:-translate-y-1/2">
          <ol className="flex flex-row items-center gap-0 rounded-full bg-void/60 px-1.5 py-1 backdrop-blur lg:flex-col lg:px-1 lg:py-1.5">
            {CHAPTERS.map((t, i) => (
              <li key={t} className="relative">
                <button
                  type="button"
                  onClick={() => { if (i > 0) setOpened(true); go(i); }}
                  aria-label={`Chapter ${i + 1}: ${t}`}
                  aria-current={active === i ? "step" : undefined}
                  className="group grid h-7 w-6 place-items-center rounded-full lg:w-7"
                >
                  <span className={`block rounded-full transition-all duration-300 ease-out-expo ${active === i ? "h-1.5 w-4 bg-signal shadow-[0_0_10px_rgb(212_255_63_/_0.55)] lg:h-4 lg:w-1.5" : "h-1.5 w-1.5 bg-white/40 group-hover:scale-150 group-hover:bg-white/80"}`} />
                </button>
                {active === i && <span aria-hidden className="pointer-events-none absolute right-9 top-1/2 hidden -translate-y-1/2 whitespace-nowrap rounded-md bg-void/70 px-2 py-0.5 font-mono text-[11px] text-ink-muted lg:block">{t}</span>}
              </li>
            ))}
          </ol>
        </nav>
      </div>
    </div>
  );
}

