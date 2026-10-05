import { animate, motion, useInView, useMotionValue, useReducedMotion, useScroll, useTransform } from "motion/react";
import { Check, Copy } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { copyText, toneClasses, toneHex, type Tone } from "../lib/format";

const EASE = [0.16, 1, 0.3, 1] as const;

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
    <span className={`inline-flex h-6 items-center gap-1.5 rounded-full border px-2.5 label-tech ${keepCase ? "!normal-case" : ""} ${toneClasses[tone]} ${className}`}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}

/* ---------- Card ---------- */

export function Card({ children, className = "", hover = false }: { children: ReactNode; className?: string; hover?: boolean }) {
  return <div className={`glass rounded-3xl ${hover ? "glass-hover" : ""} ${className}`}>{children}</div>;
}

/* ---------- Reveal on scroll ---------- */

type RevealFrom = "up" | "down" | "left" | "right" | "scale";

const revealOffsets: Record<RevealFrom, { x?: number; y?: number; scale?: number }> = {
  up: { y: 28 },
  down: { y: -28 },
  left: { x: -36 },
  right: { x: 36 },
  scale: { scale: 0.94, y: 12 },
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
      initial={reduce ? false : { opacity: 0, filter: "blur(8px)", ...offset }}
      whileInView={{ opacity: 1, x: 0, y: 0, scale: 1, filter: "blur(0px)", transitionEnd: { filter: "none" } }}
      viewport={{ once: true, amount }}
      transition={{
        type: "spring",
        stiffness: 70,
        damping: 18,
        mass: 0.9,
        delay,
        opacity: { duration: 0.6, delay, ease: EASE },
        filter: { duration: 0.6, delay, ease: EASE },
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

/**
 * Motion twin of the CSS .split-rise headline reveal, for headings whose text
 * comes from data (StringTune rewrites the DOM, which fights React updates).
 * by="char" suits single tokens like domain names. New text replays it.
 */
export function RiseText({ text, by = "word" }: { text: string; by?: "word" | "char" }) {
  const parts = by === "char" ? [...text] : text.split(" ");
  const step = by === "char" ? 0.035 : 0.12;
  return (
    <span key={text}>
      <span className="sr-only">{text}</span>
      {parts.map((p, i) => (
        <span key={i} aria-hidden>
          <motion.span
            className="inline-block origin-bottom-left"
            initial={{ opacity: 0, y: "0.9em", rotate: 8, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, rotate: 0, scale: 1 }}
            transition={{ duration: 1.1, delay: 0.12 + i * step, ease: [0.34, 1.45, 0.64, 1], opacity: { duration: 0.45, delay: 0.12 + i * step } }}
          >
            {p}
          </motion.span>
          {by === "word" && i < parts.length - 1 && " "}
        </span>
      ))}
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
  container: { hidden: {}, show: { transition: { staggerChildren: 0.08 } } },
  item: {
    hidden: { opacity: 0, y: 24, scale: 0.97 },
    show: { opacity: 1, y: 0, scale: 1, transition: { type: "spring" as const, stiffness: 90, damping: 18 } },
  },
};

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
  children,
}: {
  score: number;
  max?: number;
  size?: number;
  stroke?: number;
  tone: Tone;
  children?: ReactNode;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(1, score / max));
  const color = toneHex[tone];
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }}>
      <div className="absolute inset-6 rounded-full blur-3xl" style={{ background: `${color}2e` }} />
      <svg width={size} height={size} className="-rotate-90">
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
        className="h-full rounded-full"
        style={{ background: `linear-gradient(90deg, ${toneHex[tone]}bb, ${toneHex[tone]})`, boxShadow: pct > 0 ? `0 0 12px ${toneHex[tone]}55` : "none" }}
        initial={{ width: "0%" }}
        whileInView={{ width: `${Math.max(0, Math.min(100, pct))}%` }}
        viewport={{ once: true }}
        transition={{ duration: 1.1, ease: EASE, delay }}
      />
    </div>
  );
}

/* ---------- Section heading ---------- */

export function Eyebrow({ children, tone = "violet" }: { children: ReactNode; tone?: "violet" | "pink" | "sky" }) {
  const color = tone === "pink" ? "text-pink-soft" : tone === "sky" ? "text-sky-soft" : "text-violet-soft";
  const dot = tone === "pink" ? "bg-pink" : tone === "sky" ? "bg-sky" : "bg-violet";
  return (
    <span className={`inline-flex items-center gap-2 label-tech ${color}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${dot} shadow-[0_0_8px_currentColor]`} />
      {children}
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
      <div className="pointer-events-none fixed inset-x-0 bottom-6 z-[100] flex flex-col items-center gap-2 px-4" aria-live="polite">
        {items.map((t) => (
          <motion.div
            key={t.id}
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.35, ease: EASE }}
            className="glass-overlay pointer-events-auto flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm text-ink"
          >
            <Check className="h-4 w-4 text-pass" />
            {t.text}
          </motion.div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export const useToast = () => useContext(ToastCtx);

/* ---------- Copy button ---------- */

export function CopyButton({ text, label = "Copy", toast, className = "" }: { text: string; label?: string; toast?: string; className?: string }) {
  const [done, setDone] = useState(false);
  const push = useToast();
  return (
    <button
      type="button"
      onClick={async () => {
        if (await copyText(text)) {
          setDone(true);
          push(toast ?? "Copied to clipboard");
          setTimeout(() => setDone(false), 1500);
        }
      }}
      className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 label-tech text-ink-muted transition-colors hover:bg-white/5 hover:text-white ${className}`}
    >
      {done ? <Check className="h-3.5 w-3.5 text-pass" /> : <Copy className="h-3.5 w-3.5" />}
      {label}
    </button>
  );
}

/* ---------- Empty / error state ---------- */

export function ErrorPanel({ title, message, action }: { title: string; message: string; action?: ReactNode }) {
  return (
    <Card className="mx-auto max-w-xl p-8 text-center">
      <div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-2xl border border-fail/30 bg-fail/10 text-fail-ink">!</div>
      <h2 className="font-display text-xl font-semibold text-white">{title}</h2>
      <p className="mt-2 text-ink-muted">{message}</p>
      {action && <div className="mt-6 flex justify-center gap-3">{action}</div>}
    </Card>
  );
}
