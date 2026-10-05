import { StringMagnetic, StringTune } from "@fiddle-digital/string-tune";

// StringTune effects are opted into per element with a `string="…"` attribute.
declare module "react" {
  interface HTMLAttributes<T> {
    string?: string;
  }
}

/**
 * Starts StringTune once for the app's lifetime. It watches the DOM, so
 * elements on pages mounted later are picked up without a rescan. Skipped
 * entirely for reduced motion. Headlines use RiseText (components/ui), not
 * StringSplit: StringSplit drops the space at each line wrap and doesn't
 * re-split on resize, which glued words together ("actuallyprotected?").
 */
export function startStringTune() {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const tune = StringTune.getInstance();
  // Lenis owns smooth scrolling; StringTune only reads the native scroll position.
  tune.scrollDesktopMode = "default";
  tune.scrollMobileMode = "default";
  tune.use(StringMagnetic);
  tune.start(60);
}

/** Spread onto a button (with class btn-magnetic) to make it drift toward a nearby cursor. */
export const magnetic = { string: "magnetic", "string-strength": "0.3", "string-radius": "220" } as const;

