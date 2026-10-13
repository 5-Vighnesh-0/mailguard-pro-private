import type { ReactNode } from "react";

/**
 * Endless ticker (adapted from 21st.dev "Marquee" by kevingirelli): one CSS
 * transform animation over two copies of the content, the second hidden from
 * screen readers and focus. Pauses on hover; holds still under reduced motion.
 */
export default function Marquee({ children, duration = 40, className = "" }: { children: ReactNode; duration?: number; className?: string }) {
  return (
    <div className={`group/marquee flex overflow-hidden [mask-image:linear-gradient(to_right,transparent,#000_8%,#000_92%,transparent)] ${className}`}>
      <div className="flex w-max shrink-0 animate-marquee motion-reduce:animate-none group-hover/marquee:[animation-play-state:paused]" style={{ animationDuration: `${duration}s` }}>
        {[0, 1].map((copy) => (
          <div key={copy} aria-hidden={copy > 0 || undefined} inert={copy > 0 || undefined} className="flex shrink-0 items-center">
            {children}
          </div>
        ))}
      </div>
    </div>
  );
}
