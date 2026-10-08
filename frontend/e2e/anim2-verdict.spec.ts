import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const fixture = readFileSync(new URL("./fixtures/verdict.json", import.meta.url), "utf8");
const v = JSON.parse(fixture) as { spam_score: number; parsed: { from: string; reply_to: string; subject: string } };
const RED = "rgb(248, 81, 73)"; // toneHex.fail

async function openVerdict(page: Page) {
  await page.route("**/api/**", (route) => route.fulfill({ contentType: "application/json", body: fixture }));
  await page.goto("/message");
  await page.getByRole("button", { name: /Load sample: Phishing/ }).click();
  await page.getByRole("button", { name: "Analyze message" }).click();
  await expect(page).toHaveURL(/\/message\/verdict$/);
}

const shadow = (page: Page) => page.getByTestId("verdict-title").evaluate((el) => getComputedStyle(el).textShadow);
const offsets = (s: string) => [...s.matchAll(/(-?[\d.]+)px (-?[\d.]+)px/g)].some((m) => Math.abs(+m[1]) > 0.5);

test("score counts up and lands on the fixture value in the final tone", async ({ page }) => {
  // record every text the counter shows (observer sees each update, unlike polling)
  await page.addInitScript(() => {
    const seen: string[] = ((window as unknown as { __seen: string[] }).__seen = []);
    new MutationObserver(() => {
      const t = document.querySelector('[data-testid="risk-score"]')?.textContent;
      if (t && seen[seen.length - 1] !== t) seen.push(t);
    }).observe(document, { subtree: true, childList: true, characterData: true });
  });
  await openVerdict(page);
  const num = page.getByTestId("risk-score");
  await expect(num).toHaveText(String(v.spam_score));
  await expect(num).toHaveCSS("color", RED);
  await expect(page.getByTestId("risk-ring")).toHaveCSS("stroke", RED);
  const seen = await page.evaluate(() => (window as unknown as { __seen: string[] }).__seen);
  expect(+seen[0]).toBeLessThan(v.spam_score); // it counted up from below, not a jump-cut
});

test("high-risk headline glitches once, then settles", async ({ page }) => {
  await openVerdict(page);
  // Motion marks the headline once the glitch keyframes have played out
  await expect(page.getByTestId("verdict-title")).toHaveAttribute("data-glitched", "true", { timeout: 15000 });
  await expect.poll(async () => offsets(await shadow(page))).toBe(false);
});

test("stamps show their final labels, headers type to full text", async ({ page }) => {
  await openVerdict(page);
  await expect(page.getByTestId("auth-stamp")).toHaveCount(3);
  for (const s of await page.getByTestId("auth-stamp").all()) await expect(s).toBeVisible();
  await expect(page.getByTestId("auth-stamp").first()).toHaveText(/No result|fail|Pass/i);
  const row = page.getByText("Subject:", { exact: true }).locator("xpath=..");
  await row.scrollIntoViewIfNeeded();
  await expect(row).toContainText(v.parsed.subject);
  await expect.poll(async () => (await row.innerText()).split(v.parsed.subject).length - 1).toBeGreaterThanOrEqual(1);
});

test("reduced motion: final score, no glitch, static stamps and headers", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openVerdict(page);
  await expect(page.getByTestId("risk-score")).toHaveText(String(v.spam_score));
  await expect(page.getByTestId("risk-score")).toHaveCSS("color", RED);
  await expect(page.getByTestId("verdict-title")).not.toHaveAttribute("data-glitched", "true");
  expect(offsets(await shadow(page))).toBe(false);
  await expect(page.getByTestId("auth-stamp").first()).toBeVisible();
  await expect(page.getByTestId("auth-stamp").first()).toHaveCSS("opacity", "1");
  const row = page.getByText("From:", { exact: true }).first().locator("xpath=..");
  await row.scrollIntoViewIfNeeded();
  await expect(row).toContainText(v.parsed.from);
});
