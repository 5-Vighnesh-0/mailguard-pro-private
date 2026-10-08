import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
const resolver = (key: string, provider: string) => ({ key, provider, server: "1.1.1.1", status: "ok", answers: ["v=spf1 -all"], ttl: 300, ms: 12, matches: true });
const prop = { record: "spf", type: "TXT", name: "stripe.com", consistent: true, stale: [], checked_at: 1, authoritative: null, resolvers: [resolver("g", "Google"), resolver("c", "Cloudflare")] };

async function mock(page: Page) {
  await page.route("**/api/**", (route) => {
    const p = new URL(route.request().url()).pathname;
    if (p === "/api/scan") return route.fulfill({ contentType: "application/json", body: fixture("scan-stripe.com.json") });
    if (p.startsWith("/api/propagation")) return route.fulfill({ contentType: "application/json", body: JSON.stringify(prop) });
    return route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
  });
}
test.beforeEach(async ({ page }) => mock(page));

test("score number scrambles through other digits, then lands on 96", async ({ page }) => {
  await page.addInitScript(() => {
    const seen = new Set<string>();
    (window as any).__seen = seen;
    new MutationObserver(() => document.querySelectorAll("span[aria-hidden].tabular-nums").forEach((e) => seen.add(e.textContent ?? ""))).observe(document, { subtree: true, childList: true, characterData: true });
  });
  await page.goto("/results/stripe.com");
  await expect(page.getByText("Grade A").first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => [...(window as any).__seen].some((s: string) => /^\d\d$/.test(s) && s !== "96"))).toBe(true);
  await expect(page.locator("span[aria-hidden].tabular-nums", { hasText: /^96$/ }).first()).toBeVisible();
});

test("breakdown bars and points end at their final values", async ({ page }) => {
  await page.goto("/results/stripe.com");
  const row = page.locator("a[href='#inspect-dkim']").first();
  await row.scrollIntoViewIfNeeded();
  await expect(row.locator("span[aria-hidden].tabular-nums", { hasText: "25 / 25 pts" })).toBeVisible();
  await expect.poll(() => row.evaluate((e) => { const b = e.querySelector("div.h-full") as HTMLElement; return Math.round(b.getBoundingClientRect().width / b.parentElement!.getBoundingClientRect().width * 100); })).toBe(100);
});

test("an inspection panel unfolds and is usable; nothing stays transformed", async ({ page }) => {
  await page.goto("/results/stripe.com");
  const head = page.locator("#inspect-dmarc button[aria-expanded]");
  await head.scrollIntoViewIfNeeded();
  await head.click();
  const body = page.locator("#inspect-dmarc [data-inspect-body]").first();
  await expect(body).toBeVisible();
  await expect(body.getByRole("button", { name: "Copy record" }).first()).toBeEnabled();
  await expect.poll(() => body.evaluate((e) => getComputedStyle(e.parentElement!).transform)).toBe("none");
});

test("live DNS rows pop in with their check icons", async ({ page }) => {
  await page.goto("/results/stripe.com");
  await expect(page.getByText("Cloudflare").first()).toBeVisible();
  const icons = page.locator("tbody tr svg.text-pass");
  await expect(icons).toHaveCount(2);
  await expect.poll(() => icons.first().evaluate((e) => getComputedStyle(e.parentElement!).transform)).toBe("none");
});

test("reduced motion: everything is final immediately", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/results/stripe.com");
  await expect(page.locator("span[aria-hidden].tabular-nums", { hasText: /^96$/ }).first()).toBeVisible();
  const row = page.locator("a[href='#inspect-dkim']").first();
  await row.scrollIntoViewIfNeeded();
  await expect(row.locator("span[aria-hidden].tabular-nums", { hasText: "25 / 25 pts" })).toBeVisible();
  await page.locator("#inspect-dmarc button[aria-expanded]").click();
  await expect(page.locator("#inspect-dmarc [data-inspect-body]").first()).toBeVisible();
});
