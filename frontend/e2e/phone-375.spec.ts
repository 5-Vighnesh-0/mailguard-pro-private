import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

// Phone-width regressions on Results: the domain heading went blank, the score overflowed
// its ring, "quarantine" split mid-word, and nothing may scroll sideways.
const base = JSON.parse(readFileSync(new URL("./fixtures/scan-stripe.com.json", import.meta.url), "utf8"));
const report = JSON.parse(JSON.stringify(base).replaceAll("stripe.com", "github.com"));
report.overall.overall_score = 100; // widest number the ring has to hold
report.results.dmarc.analysis.policy = "quarantine"; // longest word in the stat strip

test.use({ viewport: { width: 375, height: 812 } });

test.beforeEach(async ({ page }) => {
  await page.route("**/api/**", (route) =>
    new URL(route.request().url()).pathname === "/api/scan"
      ? route.fulfill({ contentType: "application/json", body: JSON.stringify(report) })
      : route.fulfill({ status: 404, contentType: "application/json", body: "{}" }),
  );
  await page.goto("/results/github.com");
  await expect(page.getByText("Grade A").first()).toBeVisible();
});

test("the Results domain heading is visible at 375px, and nothing scrolls sideways", async ({ page }) => {
  const h1 = page.getByRole("heading", { level: 1, name: "github.com" });
  await expect(h1).toBeVisible();
  const seen = await h1.evaluate((el) => {
    // Every ancestor is opaque and the drawn text sits inside both the viewport and the heading's box
    for (let n: Element | null = el; n; n = n.parentElement) if (Number(getComputedStyle(n).opacity) === 0) return "transparent ancestor";
    const box = el.getBoundingClientRect();
    const range = document.createRange();
    const text = [...el.querySelectorAll("span")].find((s) => getComputedStyle(s).display !== "none" && !s.classList.contains("sr-only") && s.textContent === "github.com");
    if (!text) return "no visible text span";
    range.selectNodeContents(text);
    const r = range.getBoundingClientRect();
    if (r.width < 40 || r.left < box.left - 1 || r.right > box.right + 1 || r.right > window.innerWidth) return `text box ${JSON.stringify(r)} vs ${JSON.stringify(box)}`;
    return "ok";
  });
  expect(seen).toBe("ok");
  // Walk the whole page so scroll reveals have fired before measuring
  await page.evaluate(async () => {
    for (let y = 0; y < document.documentElement.scrollHeight; y += 500) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 60));
    }
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test("the score fits inside its ring and the DMARC policy never splits mid-word", async ({ page }) => {
  const ring = page.locator("svg.-rotate-90").first();
  await ring.scrollIntoViewIfNeeded();
  // the card rises and scales in on scroll: measure once it has stopped moving
  let last = "";
  await expect.poll(async () => {
    const now = JSON.stringify(await ring.boundingBox());
    const still = now === last;
    last = now;
    return still;
  }).toBe(true);
  const ringBox = (await ring.boundingBox())!;
  // the drawn digits (the screen-reader copy is a 1px sr-only span)
  const num = ring.locator("xpath=..").locator("span.tabular-nums").first();
  await expect(num).toBeVisible();
  const numBox = (await num.boundingBox())!;
  // every corner of the digits' box stays inside the ring's inner edge (stroke is 16/244 of the ring)
  const cx = ringBox.x + ringBox.width / 2;
  const cy = ringBox.y + ringBox.height / 2;
  const innerR = (ringBox.width / 2) * (1 - 16 / 244);
  for (const [x, y] of [[numBox.x, numBox.y], [numBox.x + numBox.width, numBox.y], [numBox.x, numBox.y + numBox.height], [numBox.x + numBox.width, numBox.y + numBox.height]])
    expect(Math.hypot(x - cx, y - cy)).toBeLessThan(innerR);

  const policy = page.getByText("quarantine", { exact: true }).first();
  const lines = await policy.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
  });
  expect(lines).toBe(1);
});

// Every main route at common phone widths (390 = iPhone 12–15, 430 = iPhone 15 Pro Max): nothing scrolls sideways.
const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
const bench = (domain: string, score: number, grade: string, policy: string | null, lookups: number | null = 5) => ({
  domain, score, grade, components: {}, spf_exists: lookups !== null, spf_lookups: lookups, spf_limit: 10,
  dmarc_exists: policy !== null, dmarc_policy: policy, dkim_exists: true, dkim_key_bits: 2048,
  severity_counts: { critical: 0, high: 0, medium: 1, low: 0 }, top_issue: null,
});
const ROUTES = ["/", "/results/stripe.com", "/message", "/reports", "/benchmark", "/compare?d=stripe.com,paypal.com", "/learn", "/docs", "/monitor/tok123", "/privacy"];

for (const width of [390, 430]) {
  test.describe(`no sideways scroll at ${width}px`, () => {
    test.use({ viewport: { width, height: 844 } });
    for (const route of ROUTES) {
      test(route, async ({ page }) => {
        await page.unrouteAll();
        await page.route("**/api/**", (r) => {
          const path = new URL(r.request().url()).pathname;
          const json = (body: string) => r.fulfill({ contentType: "application/json", body });
          if (path === "/api/scan") return json(fixture(`scan-${r.request().postDataJSON().domain}.json`));
          if (path === "/api/benchmark") return json(JSON.stringify({ generated_at: Date.now() / 1000, elapsed_seconds: 1, domains: [bench("alpha.com", 96, "A", "reject"), bench("charlie.com", 84, "B", "quarantine"), bench("golf.com", 52, "F", null, null)] }));
          if (path.startsWith("/api/monitor/"))
            return json(JSON.stringify({ domain: "stripe.com", email: "you@example.com", confirmed: true, created_at: 1, last_checked: 2, last_score: 96, last_grade: "A", interval_hours: 24, events: [] }));
          return r.fulfill({ status: 404, contentType: "application/json", body: "{}" });
        });
        await page.goto(route);
        await expect(page.locator("main")).toBeVisible();
        await page.evaluate(async () => {
          for (let y = 0; y < document.documentElement.scrollHeight; y += 600) {
            window.scrollTo(0, y);
            await new Promise((r) => setTimeout(r, 50));
          }
        });
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      });
    }
  });
}
