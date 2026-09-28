import { motion } from "motion/react";
import { useId } from "react";

const SHIELD = "M24 3.5 40.5 9.8v12.7c0 10.1-6.9 17.9-16.5 22-9.6-4.1-16.5-11.9-16.5-22V9.8L24 3.5Z";
const ENVELOPE = "M28.6 18.5H16.6A2.6 2.6 0 0 0 14 21.1v8.8a2.6 2.6 0 0 0 2.6 2.6h14.8a2.6 2.6 0 0 0 2.6-2.6V23.4";
const CHECK = "m15.2 20.2 7.4 6 13.2-12.6";

/** Shield + envelope whose flap becomes a check mark: "verified mail". */
export function LogoMark({ size = 32, animate = true, className = "" }: { size?: number; animate?: boolean; className?: string }) {
  const id = useId().replace(/:/g, "");
  const draw = (delay: number, duration = 0.9) =>
    animate
      ? {
          initial: { pathLength: 0, opacity: 0 },
          animate: { pathLength: 1, opacity: 1 },
          transition: { pathLength: { delay, duration, ease: [0.16, 1, 0.3, 1] as const }, opacity: { delay, duration: 0.01 } },
        }
      : {};

  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" className={className} aria-hidden>
      <defs>
        <linearGradient id={`s${id}`} x1="8" y1="4" x2="40" y2="44" gradientUnits="userSpaceOnUse">
          <stop stopColor="#8B84FF" />
          <stop offset="1" stopColor="#58A6FF" />
        </linearGradient>
        <linearGradient id={`c${id}`} x1="14" y1="28" x2="36" y2="12" gradientUnits="userSpaceOnUse">
          <stop stopColor="#C4C0FF" />
          <stop offset="1" stopColor="#F472B6" />
        </linearGradient>
        <radialGradient id={`g${id}`} cx="24" cy="20" r="22" gradientUnits="userSpaceOnUse">
          <stop stopColor="#6C63FF" stopOpacity=".35" />
          <stop offset="1" stopColor="#6C63FF" stopOpacity="0" />
        </radialGradient>
      </defs>
      <path d={SHIELD} fill={`url(#g${id})`} />
      <motion.path d={SHIELD} fill="#15141F" fillOpacity={0.6} stroke={`url(#s${id})`} strokeWidth={2.6} strokeLinejoin="round" {...draw(0)} />
      <motion.path d={ENVELOPE} stroke="#E4E1E9" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" {...draw(0.35, 0.7)} />
      <motion.path d={CHECK} stroke={`url(#c${id})`} strokeWidth={2.8} strokeLinecap="round" strokeLinejoin="round" {...draw(0.8, 0.6)} />
    </svg>
  );
}

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="group inline-flex items-center gap-2.5">
      <span className="relative transition-transform duration-300 ease-out-expo group-hover:-rotate-6 group-hover:scale-105">
        <LogoMark size={compact ? 28 : 34} />
      </span>
      <span className="flex items-center gap-1.5 font-display text-[19px] font-semibold tracking-tight text-white">
        MailGuard
        <span className="rounded-[5px] bg-gradient-to-br from-violet to-pink px-1.5 py-[1px] font-mono text-[10px] font-bold tracking-wider text-white">
          PRO
        </span>
      </span>
    </span>
  );
}
