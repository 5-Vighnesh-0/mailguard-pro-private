import { animate, motion, useInView, useMotionTemplate, useMotionValue, useReducedMotion, useSpring, useTransform, type MotionValue } from "motion/react";
import { Mail } from "lucide-react";
import { useEffect, useRef } from "react";
import { PROTOCOLS } from "../data/protocols";
import { toneHex, type Tone } from "../lib/format";

const tagline = (id: string) => PROTOCOLS.find((p) => p.id === id)?.tagline ?? "";

/** The nine checks a scan runs, top to bottom. Verdicts are an illustrative example scan. */
export const LAYERS: { id: string; name: string; ref: string; tone: Tone; verdict: string; note: string }[] = [
  { id: "spf", name: "SPF", ref: "RFC 7208", tone: "pass", verdict: "8/10 lookups", note: tagline("spf") },
  { id: "dkim", name: "DKIM", ref: "RFC 6376", tone: "pass", verdict: "2048-bit", note: tagline("dkim") },
  { id: "dmarc", name: "DMARC", ref: "RFC 7489", tone: "warn", verdict: "p=quarantine", note: tagline("dmarc") },
  { id: "mx", name: "MX", ref: "RFC 5321", tone: "pass", verdict: "2 hosts", note: tagline("mx") },
  { id: "dnssec", name: "DNSSEC", ref: "RFC 4033", tone: "fail", verdict: "unsigned", note: tagline("dnssec") },
  { id: "tlsrpt", name: "TLS-RPT", ref: "RFC 8460", tone: "pass", verdict: "reporting", note: tagline("tlsrpt") },
  { id: "bimi", name: "BIMI", ref: "draft", tone: "neutral", verdict: "not set", note: tagline("bimi") },
  { id: "ptr", name: "PTR", ref: "rDNS", tone: "pass", verdict: "matches", note: "Reverse DNS for each mail server IP should resolve back to a name that points at the same IP." },
  { id: "rbl", name: "Blocklists", ref: "DNSBL", tone: "pass", verdict: "0 listings", note: "Your mail server IPs are checked against the major DNS blocklists receivers consult." },
];

const N = LAYERS.length;
const MID = (N - 1) / 2;

function Plate({ i, gap, pos }: { i: number; gap: MotionValue<number>; pos: MotionValue<number> }) {
  const l = LAYERS[i];
  const hex = toneHex[l.tone];
  const z = useTransform(gap, (g) => (MID - i) * g);
  // 1 while the packet is inside this plate, fading over one plate of travel
  const lit = useTransform(pos, (p) => Math.max(0, 1 - Math.abs(p - i)));
  // Plates the packet has passed keep their verdict
  const done = useTransform(pos, (p) => (p > i + 0.35 ? 1 : 0));
  const border = useTransform(lit, (v) => `rgb(255 255 255 / ${0.1 + v * 0.35})`);
  const glow = useTransform(lit, (v) => `0 ${18 + v * 12}px ${40 + v * 30}px -12px ${hex}${Math.round(v * 150).toString(16).padStart(2, "0")}`);

  return (
    <motion.div
      className="absolute inset-0 rounded-[22px] border [transform-style:preserve-3d]"
      style={{
        z,
        borderColor: border,
        boxShadow: glow,
        background: "linear-gradient(135deg, rgb(255 255 255 / 0.075), rgb(255 255 255 / 0.015) 60%), rgb(14 14 22 / 0.55)",
      }}
    >
      <motion.div className="absolute inset-0 rounded-[22px]" style={{ opacity: lit, background: `radial-gradient(circle at 50% 50%, ${hex}40, transparent 70%)` }} />
      <div className="absolute left-4 top-3.5 font-display text-[22px] font-semibold tracking-tight text-white">{l.name}</div>
      <div className="absolute left-4 top-10 font-mono text-[9.5px] uppercase tracking-[0.08em] text-ink-dim">{l.ref}</div>
      <motion.div className="absolute bottom-3.5 right-4 flex items-center gap-1.5 font-mono text-[10px]" style={{ opacity: done, color: hex }}>
        <span className="h-1.5 w-1.5 rounded-full" style={{ background: hex }} />
        {l.verdict}
      </motion.div>
    </motion.div>
  );
}

/**
 * Nine protocol plates stacked in isometric 3D. `spread` (0..1) pulls them
 * apart; `scan` (0..1) drops a message through the stack, lighting each layer
 * as it is checked.
 */
export function LayerStack({
  spread,
  scan,
  tiltX,
  tiltY,
  className = "",
}: {
  spread: MotionValue<number>;
  scan: MotionValue<number>;
  tiltX?: MotionValue<number>;
  tiltY?: MotionValue<number>;
  className?: string;
}) {
  const zero = useMotionValue(0);
  const tx = tiltX ?? zero;
  const ty = tiltY ?? zero;
  const gap = useTransform(spread, [0, 1], [9, 40]);
  // Packet enters one plate above the stack and leaves one below
  const pos = useTransform(scan, (s) => -1 + s * (N + 1));
  const packetZ = useTransform([pos, gap], ([p, g]: number[]) => (MID - p) * g + 26);
  const packetOpacity = useTransform(pos, [-1, -0.4, N - 0.6, N], [0, 1, 1, 0]);
  const rx = useTransform(ty, (v) => 58 - v * 7);
  const rz = useTransform(tx, (v) => -42 + v * 9);
  const scene = useMotionTemplate`rotateX(${rx}deg) rotateZ(${rz}deg)`;
  // Billboard: undo the scene rotation so the packet faces the viewer
  const nrx = useTransform(rx, (v) => -v);
  const nrz = useTransform(rz, (v) => -v);
  const packet = useMotionTemplate`translateZ(${packetZ}px) rotateZ(${nrz}deg) rotateX(${nrx}deg)`;

  return (
    <div aria-hidden className={`pointer-events-none relative grid place-items-center [perspective:1600px] ${className}`}>
      <motion.div className="relative h-[230px] w-[230px] [transform-style:preserve-3d]" style={{ transform: scene }}>
        {/* Ground shadow */}
        <div className="absolute inset-[-12%] rounded-[40px] bg-violet/25 blur-3xl" style={{ transform: "translateZ(-220px)" }} />
        {LAYERS.map((_, i) => (
          <Plate key={i} i={i} gap={gap} pos={pos} />
        ))}
        <motion.div className="absolute left-1/2 top-1/2 -ml-5 -mt-5 grid h-10 w-10 place-items-center rounded-xl border border-white/30 bg-white text-void shadow-[0_10px_30px_-6px_rgb(196_192_255_/_0.9)]" style={{ transform: packet, opacity: packetOpacity }}>
          <Mail className="h-[18px] w-[18px]" strokeWidth={2.25} />
        </motion.div>
      </motion.div>
    </div>
  );
}

/** Hero version: idles on its own and leans toward the pointer. */
export function HeroLayerStack({ className = "" }: { className?: string }) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);
  const spread = useMotionValue(reduce ? 0.7 : 0);
  const scan = useMotionValue(reduce ? 1 : 0);
  const tx = useSpring(0, { stiffness: 60, damping: 20 });
  const ty = useSpring(0, { stiffness: 60, damping: 20 });

  useEffect(() => {
    if (reduce || !inView) return;
    const open = animate(spread, 0.72, { duration: 1.6, delay: 0.4, ease: [0.16, 1, 0.3, 1] });
    const loop = animate(scan, [0, 1], { duration: 5.2, delay: 1.2, ease: "linear", repeat: Infinity, repeatDelay: 1.4 });
    const onMove = (e: PointerEvent) => {
      tx.set((e.clientX / window.innerWidth) * 2 - 1);
      ty.set((e.clientY / window.innerHeight) * 2 - 1);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      open.stop();
      loop.stop();
      window.removeEventListener("pointermove", onMove);
    };
  }, [reduce, inView, spread, scan, tx, ty]);

  return (
    <div ref={ref} className={className}>
      <LayerStack spread={spread} scan={scan} tiltX={tx} tiltY={ty} className="h-full w-full" />
    </div>
  );
}
