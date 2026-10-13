import { motion, useReducedMotion, useScroll, useTransform } from "motion/react";
import { useRef, type ReactNode } from "react";
import { Eyebrow } from "./ui";

/** Inner-page headline, set like the Home story's chapter titles. */
export const HERO_TITLE = "display-wide font-display text-[clamp(2.3rem,1.1rem+3.4vw,4.6rem)] font-extrabold leading-[0.96] tracking-[-0.03em] text-balance";

/**
 * The inner pages' opening, in the Home story's language: a full-bleed photo
 * plane that opens like a shutter on arrival and then sinks and zooms as you
 * scroll past (the copy lifts away faster, so the two planes separate), a
 * scrim only where the copy sits, a violet glow, and the page's own heading
 * as the foreground plane. Still under reduced motion; the photo is left out
 * of print.
 */
export default function PageHero({
  photo,
  position = "70% 50%",
  blur = 0,
  opacity = 0.75,
  eyebrow,
  className = "",
  children,
}: {
  photo: string;
  /** object-position of the photo, so its subject sits clear of the copy */
  position?: string;
  blur?: number;
  opacity?: number;
  eyebrow?: ReactNode;
  /** layout of the foreground (the page's heading row) */
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress: p } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const photoY = useTransform(p, [0, 1], ["0%", "26%"]);
  const photoScale = useTransform(p, [0, 1], [1.08, 1.32]);
  const glowY = useTransform(p, [0, 1], ["0%", "-30%"]);
  const copyO = useTransform(p, [0.25, 0.8], [1, 0]);
  const copyY = useTransform(p, [0, 1], [0, -140]);
  return (
    // z-20: the copy's transform makes it a stacking context, and menus inside it (Results' Export) must still paint over the page below
    <section ref={ref} className="relative z-20 flex min-h-[clamp(16rem,42vh,27rem)] flex-col justify-end pb-10 pt-16 lg:pb-14 print:block print:min-h-0 print:p-0">
      <div aria-hidden className="pointer-events-none absolute inset-y-0 left-1/2 -z-10 w-screen -translate-x-1/2 overflow-hidden [mask-image:linear-gradient(to_bottom,black_60%,transparent)] print:hidden">
        {/* the shutter: on arrival the photo opens out from a centre band */}
        <motion.div
          className="absolute inset-0"
          initial={reduce ? false : { clipPath: "inset(42% 0% 42% 0%)", scale: 1.12 }}
          animate={{ clipPath: "inset(0% 0% 0% 0%)", scale: 1 }}
          transition={{ duration: 1.25, ease: [0.16, 1, 0.3, 1] }}
        >
        <motion.img
          src={photo}
          alt=""
          width={1600}
          height={900}
          decoding="async"
          fetchPriority="high"
          className="absolute inset-0 h-full w-full max-w-none object-cover"
          style={{ objectPosition: position, opacity, filter: blur ? `blur(${blur}px)` : undefined, ...(reduce ? { scale: 1.08 } : { y: photoY, scale: photoScale }) }}
        />
        </motion.div>
        {/* scrims only where the copy sits: the left on wide screens, the bottom on phones */}
        <div className="absolute inset-0 hidden lg:block" style={{ background: "linear-gradient(90deg, rgb(7 6 13 / 0.92) 0%, rgb(7 6 13 / 0.7) 38%, rgb(7 6 13 / 0.15) 68%, transparent 85%)" }} />
        <div className="absolute inset-0 lg:hidden" style={{ background: "linear-gradient(0deg, rgb(7 6 13 / 0.97) 0%, rgb(7 6 13 / 0.85) 55%, rgb(7 6 13 / 0.35) 100%)" }} />
        <motion.div className="absolute -left-40 bottom-0 h-[70%] w-[60%] rounded-full bg-violet/25 blur-[120px]" style={reduce ? undefined : { y: glowY }} />
      </div>
      <motion.div style={reduce ? undefined : { opacity: copyO, y: copyY }}>
        {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
        <div className={eyebrow ? `mt-4 ${className}` : className}>{children}</div>
      </motion.div>
    </section>
  );
}
