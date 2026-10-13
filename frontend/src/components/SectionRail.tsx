import { useEffect, useState } from "react";
import { scrollToY, useLenis } from "./SmoothScroll";

export interface RailItem {
  label: string;
  /** CSS selector of the section; items must be in document order */
  target: string;
}

/**
 * Slim section rail on the right edge, styled like the Home story's chapter
 * dots: the section under the reading line is highlighted, a dot scrolls to
 * its section, and its name shows on hover or focus (so it never covers content). Wide screens only, never printed.
 */
export default function SectionRail({ items }: { items: RailItem[] }) {
  const lenis = useLenis();
  const [active, setActive] = useState(0);
  const key = items.map((i) => i.target).join();

  useEffect(() => {
    let raf = 0;
    // Read-only, once per frame at most: the last section whose top has passed 40% of the viewport
    const measure = () => {
      raf = 0;
      const line = window.innerHeight * 0.4;
      let k = 0;
      items.forEach((it, i) => {
        const el = document.querySelector(it.target);
        if (el && el.getBoundingClientRect().top <= line) k = i;
      });
      setActive(k);
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps -- key is items' identity

  return (
    <nav aria-label="Sections" className="fixed right-3 top-1/2 z-30 hidden -translate-y-1/2 lg:block print:hidden">
      <ol className="flex flex-col items-center rounded-full bg-void/60 px-1 py-1.5 backdrop-blur">
        {items.map((it, i) => (
          <li key={it.target} className="relative">
            <button
              type="button"
              onClick={() => {
                const el = document.querySelector<HTMLElement>(it.target);
                if (el) scrollToY(lenis, el, { offset: -88 });
              }}
              aria-label={`Section ${i + 1}: ${it.label}`}
              aria-current={active === i ? "location" : undefined}
              className="group grid h-7 w-7 place-items-center rounded-full"
            >
              <span className={`block rounded-full transition-all duration-300 ease-out-expo ${active === i ? "h-4 w-1.5 bg-signal shadow-[0_0_10px_rgb(212_255_63_/_0.55)]" : "h-1.5 w-1.5 bg-white/40 group-hover:scale-150 group-hover:bg-white/80"}`} />
              <span aria-hidden className={`pointer-events-none absolute right-9 top-1/2 -translate-y-1/2 whitespace-nowrap rounded-md bg-void/80 px-2 py-0.5 font-mono text-[11px] text-ink-muted opacity-0 transition-[opacity,translate] duration-200 ease-out-expo translate-x-1 group-hover:translate-x-0 group-hover:opacity-100 group-focus-visible:translate-x-0 group-focus-visible:opacity-100`}>
                {it.label}
              </span>
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}
