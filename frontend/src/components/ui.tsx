import { animate, AnimatePresence, motion, useInView, useMotionTemplate, useMotionValue, useReducedMotion, useScroll, useSpring, useTransform } from "motion/react";
import { Check, Copy } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { copyText, toneClasses, toneHex, type Tone } from "../lib/format";
import { track } from "../lib/usage";

const EASE = [0.16, 1, 0.3, 1] as const;

/* ---------- Buttons ---------- */

/**
 * The button system (styles in index.css): primary = the signal CTA (one per view),
 * secondary = raised plate, ghost = text until hovered, danger = destructive.
 * All share press depth, the designed focus ring and arrow nudges.
 */
export const btn = {
  primary: "btn btn-primary",
  secondary: "btn btn-secondary",
  ghost: "btn btn-ghost",
  danger: "btn btn-danger",
} as const;

/** Shared spring for sliding indicators (segmented pills, nav, chips): quick, with a hint of overshoot. */
export const pillSpring = { type: "spring", stiffness: 520, damping: 32, mass: 0.8 } as const;

/** True for `ms` after flash() is called: drives a button's brief success state. */
export function useFlash(ms = 1500): [boolean, () => void] {
  const [on, setOn] = useState(false);
  const t = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(t.current), []);
  const flash = useCallback(() => {
    setOn(true);
    clearTimeout(t.current);
    t.current = setTimeout(() => setOn(false), ms);
  }, [ms]);
  return [on, flash];
}

/** A button icon that morphs into a check while `done` (copy, share, export confirmations). */
export function DoneIcon({ done, children, className = "h-4 w-4" }: { done: boolean; children: ReactNode; className?: string }) {
  return (
    <span className="inline-grid place-items-center" aria-hidden>
      <AnimatePresence initial={false} mode="popLayout">
        <motion.span
          key={done ? "done" : "idle"}
          className="inline-flex"
          initial={{ scale: 0.4, opacity: 0, rotate: done ? -35 : 0 }}
          animate={{ scale: 1, opacity: 1, rotate: 0 }}
          exit={{ scale: 0.5, opacity: 0, transition: { duration: 0.1 } }}
          transition={{ type: "spring", stiffness: 520, damping: 16 }}
        >
          {done ? <Check className={className} /> : children}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

/* ---------- Badge ---------- */

export function Badge({
  tone = "neutral",
  dot = false,
  keepCase = false,
  children,
  className = "",
}: {
  tone?: Tone;
  dot?: boolean;
  /** Keep DNS values like p=reject in their real case instead of the uppercase label style. */
  keepCase?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span className={`inline-flex h-6 items-center gap-1.5 rounded-full border px-2.5 label-tech !font-semibold shadow-[inset_0_1px_0_rgb(255_255_255_/_0.08)] ${keepCase ? "!normal-case" : ""} ${toneClasses[tone]} ${className}`}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}

/* ---------- Card ---------- */

export function Card({ children, className = "", hover = false, id }: { children: ReactNode; className?: string; hover?: boolean; id?: string }) {
  return <div id={id} className={`glass rounded-3xl ${hover ? "glass-hover" : ""} ${className}`}>{children}</div>;
}

/* ---------- Tilt ---------- */

/**
 * Leans its child toward a mouse cursor in 3D, with a soft glare that follows
 * it. Mouse only (touch and pen scroll the page instead); off for reduced motion.
 */
export function Tilt({ children, max = 6, className = "" }: { children: ReactNode; max?: number; className?: string }) {
  const reduce = useReducedMotion();
  const spring = { stiffness: 160, damping: 18, mass: 0.6 };
  const rotateX = useSpring(0, spring);
  const rotateY = useSpring(0, spring);
  const gx = useMotionValue(50);
  const gy = useMotionValue(50);
  const glareOpacity = useSpring(0, spring);
  const glare = useMotionTemplate`radial-gradient(520px circle at ${gx}% ${gy}%, rgb(205 191 255 / 0.13), transparent 60%)`;
  if (reduce) return <div className={className}>{children}</div>;
  return (
    <motion.div
      className={`relative ${className}`}
      style={{ rotateX, rotateY, transformPerspective: 1400 }}
      onPointerMove={(e) => {
        if (e.pointerType !== "mouse") return;
        const r = e.currentTarget.getBoundingClientRect();
        const px = (e.clientX - r.left) / r.width;
        const py = (e.clientY - r.top) / r.height;
        rotateY.set((px - 0.5) * 2 * max);
        rotateX.set((0.5 - py) * 2 * max);
        gx.set(px * 100);
        gy.set(py * 100);
        glareOpacity.set(1);
      }}
      onPointerLeave={() => {
        rotateX.set(0);
        rotateY.set(0);
        glareOpacity.set(0);
      }}
    >
      {children}
      {/* print:hidden: in Firefox's print copy this overlay hid the card's content */}
      <motion.div aria-hidden className="pointer-events-none absolute inset-0 rounded-[inherit] print:hidden" style={{ background: glare, opacity: glareOpacity, borderRadius: "1.5rem" }} />
    </motion.div>
  );
}

/* ---------- Reveal on scroll ---------- */

type RevealFrom = "up" | "down" | "left" | "right" | "scale";

const revealOffsets: Record<RevealFrom, { x?: number; y?: number; scale?: number }> = {
  up: { y: 48, scale: 0.97 },
  down: { y: -40 },
  left: { x: -56 },
  right: { x: 56 },
  scale: { scale: 0.9, y: 20 },
};

/**
 * Fades content in as it enters the viewport. A soft spring (not a fixed
 * duration) keeps it feeling physical at any scroll speed.
 */
export function Reveal({
  children,
  delay = 0,
  from = "up",
  className = "",
  amount = 0.15,
}: {
  children: ReactNode;
  delay?: number;
  from?: RevealFrom;
  /** kept for older call sites */
  y?: number;
  className?: string;
  amount?: number;
}) {
  const reduce = useReducedMotion();
  const offset = revealOffsets[from];
  return (
    <motion.div
      className={className}
      // No filter: a filter on an ancestor turns off its glass cards' backdrop blur
      initial={reduce ? false : { opacity: 0, ...offset }}
      whileInView={{ opacity: 1, x: 0, y: 0, scale: 1 }}
      viewport={{ once: true, amount }}
      transition={{
        type: "spring",
        stiffness: 70,
        damping: 18,
        mass: 0.9,
        delay,
        opacity: { duration: 0.6, delay, ease: EASE },
      }}
    >
      {children}
    </motion.div>
  );
}

/** Headline that reveals word by word as it scrolls into view. */
export function SplitReveal({ text, className = "", wordClassName = "", delay = 0 }: { text: string; className?: string; wordClassName?: string; delay?: number }) {
  const reduce = useReducedMotion();
  const words = text.split(" ");
  return (
    <motion.span
      className={`inline ${className}`}
      initial={reduce ? false : "hidden"}
      whileInView="show"
      viewport={{ once: true, amount: 0.6 }}
      transition={{ staggerChildren: 0.055, delayChildren: delay }}
      aria-label={text}
    >
      {words.map((w, i) => (
        <span key={i} aria-hidden className="inline-block overflow-hidden pb-[0.12em] align-bottom">
          <motion.span
            className={`inline-block ${wordClassName}`}
            variants={{
              hidden: { y: "105%", rotate: 4, opacity: 0 },
              show: { y: "0%", rotate: 0, opacity: 1, transition: { type: "spring", stiffness: 120, damping: 20 } },
            }}
          >
            {w}
          </motion.span>
          {i < words.length - 1 && "\u00a0"}
        </span>
      ))}
    </motion.span>
  );
}

type RisePart = string | [text: string, className: string];

const RISE = {
  hidden: { opacity: 0, y: "0.9em", rotate: 8, scale: 0.9 },
  shown: { opacity: 1, y: 0, rotate: 0, scale: 1 },
  ease: [0.34, 1.45, 0.64, 1] as const,
  duration: 1.1,
};
const FLIP = {
  hidden: { opacity: 0, y: "0.25em", rotateX: -100 },
  shown: { opacity: 1, y: 0, rotateX: 0 },
  ease: [0.2, 1.5, 0.4, 1] as const,
  duration: 0.9,
};

/**
 * Headline reveal: words (or letters) spring up one after another. Pass
 * `parts` for multi-colour headings, e.g. [["Is your ", "text-white"],
 * ["domain", "text-gradient"]]; "\n" in the text is a line break. by="char"
 * staggers letters (flip turns them up out of the baseline in 3D). Spaces stay
 * real text, so lines wrap normally at any width, and new text replays it.
 */
export function RiseText({ text, parts, by = "word", flip = false }: { text?: string; parts?: RisePart[]; by?: "word" | "char"; flip?: boolean }) {
  const segs = (parts ?? [text ?? ""]).map((p) => (typeof p === "string" ? ([p, ""] as const) : p));
  const full = segs.map(([t]) => t).join("");
  const v = flip ? FLIP : RISE;
  // Every word, letter and gap advances the clock, so each new word adds a beat.
  const step = by === "char" ? 0.032 : 0.06;
  let n = 0;
  const piece = (content: string, key: number) => {
    const i = n++;
    return (
      <motion.span
        key={key}
        className="rise-piece inline-block"
        // Safari draws a letter's mirrored back mid-flip (and can leave it garbled) unless the back face is hidden
        style={{ "--i": i, transformOrigin: flip ? "50% 100%" : "0 100%", transformPerspective: flip ? 600 : undefined, ...(flip ? { backfaceVisibility: "hidden", WebkitBackfaceVisibility: "hidden" } : null) } as CSSProperties}
        initial={v.hidden}
        animate={v.shown}
        transition={{ duration: v.duration, delay: 0.12 + i * step, ease: v.ease, opacity: { duration: 0.45, delay: 0.12 + i * step } }}
      >
        {content}
      </motion.span>
    );
  };
  return (
    <span key={full}>
      <span className="sr-only">{full.replace(/\n/g, " ")}</span>
      <span aria-hidden>
        {segs.map(([t, cls], si) => (
          <span key={si} className={cls}>
            {t.split(/(\n|\s+)/).filter(Boolean).map((tok, ti) => {
              if (tok === "\n") return <br key={ti} />;
              if (/^\s+$/.test(tok)) {
                n++;
                return tok;
              }
              if (by === "word") return piece(tok, ti);
              return (
                <span key={ti} className="rise-word inline-block whitespace-nowrap">
                  {[...tok].map((c, ci) => piece(c, ci))}
                </span>
              );
            })}
          </span>
        ))}
      </span>
    </span>
  );
}

/** Moves content at a different speed than the page while it crosses the viewport. */
export function Parallax({ children, speed = 0.15, className = "" }: { children: ReactNode; speed?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const y = useTransform(scrollYProgress, [0, 1], [`${speed * 100}px`, `${-speed * 100}px`]);
  return (
    <motion.div ref={ref} style={reduce ? undefined : { y }} className={className}>
      {children}
    </motion.div>
  );
}

export const stagger = {
  container: { hidden: {}, show: { transition: { staggerChildren: 0.09 } } },
  item: {
    hidden: { opacity: 0, y: 40, scale: 0.94 },
    show: { opacity: 1, y: 0, scale: 1, transition: { type: "spring" as const, stiffness: 110, damping: 17 } },
  },
};

/* ---------- Typewriter ---------- */

/**
 * Types `text` out once it scrolls into view. Screen readers and print always
 * get the full text; reduced motion shows it at once.
 */
export function Typewriter({ text, cps = 60, className = "" }: { text: string; cps?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const reduce = useReducedMotion();
  const [n, setN] = useState(() => (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? text.length : 0));
  useEffect(() => {
    if (!inView) return;
    if (reduce) {
      setN(text.length);
      return;
    }
    setN(0);
    const t = setInterval(() => setN((i) => (i >= text.length ? (clearInterval(t), i) : i + 1)), 1000 / cps);
    return () => clearInterval(t);
  }, [inView, reduce, text, cps]);
  const done = n >= text.length;
  return (
    <span ref={ref} className={`grid ${className}`}>
      {/* Full text reserves the final size, is what screen readers read, and is what print shows; select-none keeps copies single. */}
      <span className="select-none opacity-0 [grid-area:1/1] print:opacity-100">{text}</span>
      <span aria-hidden className="[grid-area:1/1] print:hidden">
        {text.slice(0, n)}
        {!done && <span className="ml-px inline-block w-[0.55em] animate-pulse bg-current align-[-0.15em] opacity-70">&nbsp;</span>}
      </span>
    </span>
  );
}

/* ---------- Scramble number ---------- */

/**
 * Shows `value`, and once it scrolls into view briefly cycles its digits
 * through random ones before landing ("21.9" keeps its dot). Screen readers
 * and print always get the real value; reduced motion skips the scramble.
 */
export function ScrambleNumber({ value, duration = 0.8, className = "" }: { value: number | string; duration?: number; className?: string }) {
  const text = String(value);
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(text);
  useEffect(() => {
    setShown(text);
    if (!inView || reduce) return;
    const end = Date.now() + duration * 1000;
    const t = setInterval(() => {
      if (Date.now() >= end) {
        clearInterval(t);
        setShown(text);
      } else setShown(text.replace(/\d/g, () => String(Math.floor(Math.random() * 10))));
    }, 45);
    return () => clearInterval(t);
  }, [inView, reduce, text, duration]);
  return (
    <span ref={ref} className={className}>
      <span className="sr-only">{text}</span>
      <span aria-hidden className="tabular-nums print:hidden">
        {shown}
      </span>
      <span aria-hidden className="hidden print:inline">
        {text}
      </span>
    </span>
  );
}

/* ---------- Count up ---------- */

export function CountUp({ value, decimals = 0, duration = 1.2, className = "" }: { value: number; decimals?: number; duration?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const mv = useMotionValue(0);
  const text = useTransform(mv, (v) => v.toFixed(decimals));
  const reduce = useReducedMotion();

  useEffect(() => {
    if (!inView) return;
    if (reduce) {
      mv.set(value);
      return;
    }
    const controls = animate(mv, value, { duration, ease: EASE });
    return () => controls.stop();
  }, [inView, value, duration, mv, reduce]);

  return <motion.span ref={ref} className={className}>{text}</motion.span>;
}

/* ---------- Score ring ---------- */

export function ScoreRing({
  score,
  max = 100,
  size = 200,
  stroke = 14,
  tone,
  className,
  children,
}: {
  score: number;
  max?: number;
  size?: number;
  stroke?: number;
  tone: Tone;
  /** Responsive width classes; the ring then scales to that width (size stays the drawing's coordinate system). */
  className?: string;
  children?: ReactNode;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(1, score / max));
  const color = toneHex[tone];
  return (
    <div className={`relative grid aspect-square place-items-center ${className ?? ""}`} style={className ? undefined : { width: size, height: size }}>
      <div className="absolute inset-6 rounded-full blur-3xl" style={{ background: `${color}2e` }} />
      <svg viewBox={`0 0 ${size} ${size}`} className="h-full w-full -rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="rgb(255 255 255 / 0.06)" strokeWidth={stroke} fill="none" />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - pct) }}
          transition={{ duration: 1.4, ease: EASE, delay: 0.15 }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
}

/* ---------- Progress bar ---------- */

export function Bar({ pct, tone, className = "h-1.5", delay = 0 }: { pct: number; tone: Tone; className?: string; delay?: number }) {
  return (
    <div className={`w-full overflow-hidden rounded-full bg-white/[0.06] ${className}`}>
      {/* Same units on both ends: animating 0 (px) → "0%" can jump to full width */}
      <motion.div
        className="h-full rounded-full print:!w-(--pct)"
        style={{ "--pct": `${Math.max(0, Math.min(100, pct))}%`, background: `linear-gradient(90deg, ${toneHex[tone]}bb, ${toneHex[tone]})`, boxShadow: pct > 0 ? `0 0 12px ${toneHex[tone]}55` : "none" } as CSSProperties}
        initial={{ width: "0%" }}
        whileInView={{ width: `${Math.max(0, Math.min(100, pct))}%` }}
        viewport={{ once: true }}
        transition={{ duration: 1.1, ease: EASE, delay }}
      />
    </div>
  );
}

/* ---------- Grade stamp ---------- */

/**
 * A grade inked like the passport's checkpoint stamps: it slams down (oversized, then a
 * squash and settle) once it scrolls into view. Still under reduced motion.
 */
export function GradeStamp({ grade, tone, label, className = "" }: { grade: string; tone: Tone; label?: string; className?: string }) {
  const reduce = useReducedMotion();
  const color = toneHex[tone];
  return (
    <motion.span
      className={`inline-flex -rotate-[7deg] flex-col items-center whitespace-nowrap rounded-lg border-[3px] px-2.5 pb-1 pt-0.5 leading-none ${className}`}
      style={{ borderColor: color, color, boxShadow: `0 0 0 1px ${color}33, inset 0 0 18px ${color}22` }}
      initial={reduce ? false : { scale: 2.4, opacity: 0 }}
      whileInView={{ scale: [2.4, 0.92, 1.05, 1], opacity: 1 }}
      viewport={{ once: true }}
      transition={{ duration: 0.7, times: [0, 0.55, 0.78, 1], ease: EASE, opacity: { duration: 0.2 } }}
    >
      <span className="font-mono text-[9px] font-bold uppercase tracking-[0.2em]">{label ?? "MailGuard"}</span>
      <span className={`font-display text-[19px] font-extrabold tracking-wide ${label ? "uppercase" : ""}`}>{label ? grade : `Grade ${grade}`}</span>
    </motion.span>
  );
}

/* ---------- Section heading ---------- */

export function Eyebrow({ children, tone = "violet" }: { children: ReactNode; tone?: "violet" | "pink" | "sky" }) {
  const color = tone === "pink" ? "text-pink-soft" : tone === "sky" ? "text-sky-soft" : "text-violet-soft";
  const dot = tone === "pink" ? "bg-pink" : tone === "sky" ? "bg-sky" : "bg-violet";
  return (
    <span className={`inline-flex items-center gap-2 label-tech ${color}`}>
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dot} shadow-[0_0_8px_currentColor]`} />
      {/* one box, so mixed children (text + a dimmed span) wrap as a line instead of side-by-side columns */}
      <span>{children}</span>
    </span>
  );
}

/* ---------- Skeleton ---------- */

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`skeleton ${className}`} />;
}

/* ---------- Toasts ---------- */

interface ToastItem {
  id: number;
  text: string;
}
const ToastCtx = createContext<(text: string) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const push = useCallback((text: string) => {
    const id = Date.now() + Math.random();
    setItems((xs) => [...xs, { id, text }]);
    setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), 2200);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(1.5rem+env(safe-area-inset-bottom))] z-[100] flex flex-col items-center gap-2 px-4 print:hidden" aria-live="polite">
        <AnimatePresence initial={false}>
          {items.map((t) => (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.97, transition: { duration: 0.18, ease: [0.4, 0, 1, 1] } }}
              transition={{ type: "spring", stiffness: 420, damping: 30 }}
              className="glass-overlay pointer-events-auto flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm text-ink"
            >
              <motion.span className="inline-flex" initial={{ scale: 0.3, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 520, damping: 14, delay: 0.06 }}>
                <Check className="h-4 w-4 text-pass" />
              </motion.span>
              {t.text}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastCtx.Provider>
  );
}

export const useToast = () => useContext(ToastCtx);

/* ---------- Copy button ---------- */

export function CopyButton({ text, label = "Copy", toast, className = "" }: { text: string; label?: string; toast?: string; className?: string }) {
  const [done, flash] = useFlash();
  const push = useToast();
  return (
    <button
      type="button"
      onClick={async () => {
        if (await copyText(text)) {
          flash();
          track("record_copied");
          push(toast ?? "Copied to clipboard");
        }
      }}
      className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 label-tech transition-colors print:hidden ${done ? "bg-signal/10 text-signal" : "text-ink-muted hover:bg-white/5 hover:text-white"} ${className}`}
    >
      <DoneIcon done={done} className="h-3.5 w-3.5">
        <Copy className="h-3.5 w-3.5" />
      </DoneIcon>
      {label && (done ? "Copied" : label)}
    </button>
  );
}

/* ---------- Empty / error state ---------- */

export function ErrorPanel({ title, message, action }: { title: string; message: string; action?: ReactNode }) {
  return (
    // Arrives with a short rise; the mark gives one small shake so the failure reads at a glance
    <motion.div initial={{ opacity: 0, y: 12, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.4, ease: EASE }}>
    <Card className="mx-auto max-w-xl p-8 text-center">
      <motion.div
        className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-2xl border border-fail/30 bg-fail/10 text-fail-ink"
        animate={{ rotate: [0, -10, 8, -4, 0] }}
        transition={{ duration: 0.5, delay: 0.25, ease: "easeOut" }}
      >
        !
      </motion.div>
      <h2 className="font-display text-xl font-semibold text-white">{title}</h2>
      <p className="mt-2 text-ink-muted">{message}</p>
      {action && <div className="mt-6 flex justify-center gap-3">{action}</div>}
    </Card>
    </motion.div>
  );
}
