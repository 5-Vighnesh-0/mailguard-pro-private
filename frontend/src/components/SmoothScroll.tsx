import Lenis from "lenis";
import "lenis/dist/lenis.css";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

const LenisCtx = createContext<Lenis | null>(null);

/** The shared smooth-scroll instance, or null (reduced motion / not ready). */
export const useLenis = () => useContext(LenisCtx);

/**
 * Document Y of an element's layout box, minus its scroll-margin-top. Uses
 * offsetTop rather than getBoundingClientRect so reveal animations that are
 * still mid-transform don't skew the target.
 */
function layoutTop(el: HTMLElement): number {
  let y = 0;
  for (let n: HTMLElement | null = el; n; n = n.offsetParent as HTMLElement | null) y += n.offsetTop;
  return y - (parseFloat(getComputedStyle(el).scrollMarginTop) || 0);
}

/** Scroll the page, smoothly via Lenis when available. */
export function scrollToY(lenis: Lenis | null, y: number | HTMLElement, opts: { immediate?: boolean; offset?: number } = {}) {
  const top = (typeof y === "number" ? y : layoutTop(y)) + (opts.offset ?? 0);
  if (lenis) {
    lenis.scrollTo(top, { immediate: opts.immediate, duration: 1.1 });
    return;
  }
  window.scrollTo({ top, behavior: opts.immediate ? ("instant" as ScrollBehavior) : "smooth" });
}

export default function SmoothScroll({ children }: { children: ReactNode }) {
  const [lenis, setLenis] = useState<Lenis | null>(null);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const instance = new Lenis({
      // Exponential ease-out: quick to respond, long soft landing
      duration: 1.15,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      wheelMultiplier: 1,
      // Native momentum feels best on touch devices
      syncTouch: false,
      // In-page anchors are handled explicitly (see Results) so they can
      // open their section before scrolling
      anchors: false,
      // Textareas and marked panels scroll themselves
      prevent: (node) => node.nodeName === "TEXTAREA" || node.hasAttribute("data-lenis-prevent"),
      autoRaf: true,
    });
    setLenis(instance);
    return () => {
      instance.destroy();
      setLenis(null);
    };
  }, []);

  return <LenisCtx.Provider value={lenis}>{children}</LenisCtx.Provider>;
}
