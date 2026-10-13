/**
 * Crash reports to our own API (/api/client-error), which forwards them to Sentry.
 * No Sentry SDK in the bundle and no third-party request. At most MAX reports per page
 * load, so a render loop can't flood it; reporting itself never throws.
 */
const MAX = 5;
let sent = 0;

export function reportError(error: unknown, extra?: string) {
  if (sent >= MAX || import.meta.env.MODE === "test") return;
  sent++;
  const e = error instanceof Error ? error : new Error(String(error));
  try {
    void fetch("/api/client-error", {
      method: "POST",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        source: "web",
        message: e.message.slice(0, 300),
        stack: `${e.stack ?? ""}${extra ? `\n${extra}` : ""}`.slice(0, 4000),
        path: location.pathname,
        platform: navigator.userAgent.slice(0, 40),
      }),
    }).catch(() => {});
  } catch {
    /* reporting must never break the page */
  }
}

/** Uncaught errors and unhandled promise rejections anywhere on the page. */
export function listenForErrors() {
  addEventListener("error", (ev) => reportError(ev.error ?? ev.message));
  addEventListener("unhandledrejection", (ev) => reportError(ev.reason));
}
