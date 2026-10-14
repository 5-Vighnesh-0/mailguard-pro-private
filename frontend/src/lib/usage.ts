/**
 * Anonymous usage counts (server: email_checker/usage.py). Only a page *type* or action
 * name is sent, never the domain, a user id or a cookie; the server keeps a count per day.
 */
const TEMPLATES: [RegExp, string][] = [
  [/^\/results\/[^/]+$/, "/results/:domain"],
  [/^\/learn\/[^/]+$/, "/learn/:protocol"],
  [/^\/monitor\/[^/]+$/, "/monitor/:token"],
];
const PAGES = new Set(["/", "/message", "/message/verdict", "/reports", "/benchmark", "/compare", "/learn", "/docs", "/privacy", "/terms", "/security"]);

/** The route template for a path: "/results/stripe.com" -> "/results/:domain"; unknown -> "404". */
export function pageTemplate(path: string): string {
  const p = path.replace(/\/+$/, "") || "/";
  if (PAGES.has(p)) return p;
  return TEMPLATES.find(([re]) => re.test(p))?.[1] ?? "404";
}

export function track(event: string) {
  if (import.meta.env.MODE === "test") return;
  try {
    void fetch("/api/event", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ event }) }).catch(() => {});
  } catch {
    /* counting must never affect the page */
  }
}

export const trackView = (path: string) => track(`view:${pageTemplate(path)}`);
