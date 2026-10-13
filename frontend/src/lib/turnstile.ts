/**
 * Cloudflare Turnstile, on only when VITE_TURNSTILE_SITE_KEY is set at build time.
 *
 * One widget lives at a time: in the page's <Turnstile /> slot (scan search,
 * Message Check, Reports upload) or, for requests made elsewhere (a shared
 * /results link, Compare, Rescan), in a corner host. It runs invisibly and
 * only shows itself if Cloudflare wants a click. Tokens are single-use: each
 * request takes one and the widget is reset to fetch the next; expired tokens
 * refresh automatically.
 */

const SITE_KEY: string = import.meta.env.VITE_TURNSTILE_SITE_KEY ?? "";
export const TURNSTILE_ON = SITE_KEY !== "";
export const TURNSTILE_FAILED = "The bot check couldn't complete. Check your connection, reload the page and try again.";

interface TurnstileApi {
  render(el: HTMLElement, opts: Record<string, unknown>): string;
  reset(id: string): void;
  remove(id: string): void;
}
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let script: Promise<TurnstileApi> | null = null;
function load(): Promise<TurnstileApi> {
  script ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    s.async = true;
    s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error(TURNSTILE_FAILED)));
    s.onerror = () => {
      script = null; // let the next request try again
      s.remove();
      reject(new Error(TURNSTILE_FAILED));
    };
    document.head.appendChild(s);
  });
  return script;
}

let widget: { id: string; host: HTMLElement } | null = null;
// A fresh token nobody has used yet. It outlives its widget (a token from the search
// box is spent on the Results page), but Cloudflare expires tokens after 300 s.
let ready: { t: string; at: number } | null = null;
const TOKEN_TTL_MS = 280_000;
let waiters: { resolve: (t: string) => void; reject: (e: Error) => void }[] = [];
let slot: HTMLElement | null = null;
let ensuring: Promise<void> | null = null;

function cornerHost(): HTMLElement {
  let el = document.getElementById("turnstile-corner");
  if (!el) {
    el = document.createElement("div");
    el.id = "turnstile-corner";
    el.className = "fixed bottom-4 left-4 z-[95] print:hidden";
    document.body.appendChild(el);
  }
  return el;
}

function drop() {
  if (widget) window.turnstile?.remove(widget.id);
  widget = null;
}

/** Render the widget into the current slot (or the corner), once. */
function ensure(): Promise<void> {
  ensuring ??= (async () => {
    const host = slot ?? cornerHost();
    if (widget?.host === host) return;
    const ts = await load();
    drop();
    const id = ts.render(host, {
      sitekey: SITE_KEY,
      appearance: "interaction-only",
      theme: "dark",
      "refresh-expired": "auto",
      callback: (t: string) => {
        const next = waiters.shift();
        if (!next) return void (ready = { t, at: Date.now() });
        next.resolve(t);
        setTimeout(() => widget && window.turnstile?.reset(widget.id)); // next token for whoever waits next
      },
      "expired-callback": () => void (ready = null),
      "error-callback": () => {
        for (const w of waiters.splice(0)) w.reject(new Error(TURNSTILE_FAILED));
        ready = null;
        drop(); // re-rendered fresh on the next request
        return true; // handled: don't let the widget throw
      },
    });
    widget = { id, host };
  })().finally(() => (ensuring = null));
  return ensuring;
}

/** The page's slot mounted (el) or unmounted (null); the widget moves there and warms up a token. */
export function setTurnstileSlot(el: HTMLElement | null) {
  if (!TURNSTILE_ON) return;
  if (!el && widget?.host === slot) drop();
  slot = el;
  if (el) ensure().catch(() => {}); // a failure surfaces on the request that needs the token
}

/** A single-use token for one request, or undefined when Turnstile is off. Rejects with TURNSTILE_FAILED. */
export async function turnstileToken(): Promise<string | undefined> {
  if (!TURNSTILE_ON) return undefined;
  const warm = ready && Date.now() - ready.at < TOKEN_TTL_MS ? ready.t : null;
  ready = null;
  if (warm) {
    if (widget) window.turnstile?.reset(widget.id);
    return warm;
  }
  await ensure();
  if (ready) return turnstileToken(); // the fresh widget answered while we waited
  return new Promise<string>((resolve, reject) => {
    // Room for an interactive challenge, but never hang a request forever
    const timer = setTimeout(() => {
      waiters = waiters.filter((x) => x !== w);
      reject(new Error(TURNSTILE_FAILED));
    }, 60_000);
    const w = {
      resolve: (t: string) => (clearTimeout(timer), resolve(t)),
      reject: (e: Error) => (clearTimeout(timer), reject(e)),
    };
    waiters.push(w);
  });
}
