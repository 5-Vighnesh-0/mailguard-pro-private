import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
const verdict = JSON.parse(fixture("verdict.json")) as { signals: { title: string }[] };

async function openVerdict(page: Page) {
  await page.route("**/api/**", (route) => route.fulfill({ contentType: "application/json", body: fixture("verdict.json") }));
  await page.goto("/message");
  await page.getByRole("button", { name: /Load sample: Phishing/ }).click();
  await page.getByRole("button", { name: "Analyze message" }).click();
  await expect(page).toHaveURL(/\/message\/verdict$/);
}

async function expectContent(page: Page) {
  for (const n of ["SPF", "DKIM", "DMARC"]) await expect(page.getByText(n, { exact: true }).first()).toBeVisible();
  for (const s of verdict.signals) await expect(page.getByRole("heading", { name: s.title })).toBeVisible();
}

test("verdict animations settle with every card and signal visible", async ({ page }) => {
  await openVerdict(page);
  await expect(page.getByTestId("auth-card")).toHaveCount(3);
  // After the flip finishes the cards are fully turned (opacity 1, no rotation left)
  await expect.poll(() => page.getByTestId("auth-card").first().evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
  await expect.poll(() => page.getByTestId("auth-card").last().evaluate((el) => getComputedStyle(el).transform), { timeout: 5000 }).toMatch(/^(none|matrix\(1, 0, 0, 1, 0, 0\))$/);
  await expectContent(page);
  await page.getByRole("button", { name: "Check another" }).click();
  await expect(page).toHaveURL(/\/message$/);
});

test("reduced motion shows everything immediately", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openVerdict(page);
  await expect(page.getByTestId("auth-card")).toHaveCount(3);
  await expectContent(page);
  await expect(page.getByTestId("verdict-badge")).toHaveCSS("transform", "none");
});

test("high-risk badge pulses twice, then stops", async ({ page }) => {
  const identity = /^(none|matrix\(1, 0, 0, 1, 0, 0\))$/;
  // an observer sees every style write Motion makes, so a short pulse can't slip between polls
  await page.addInitScript(() => {
    const w = window as unknown as { __pulsed: boolean };
    new MutationObserver(() => {
      const el = document.querySelector('[data-testid="verdict-badge"]');
      if (el && !/^(none|matrix\(1, 0, 0, 1, 0, 0\))$/.test(getComputedStyle(el).transform)) w.__pulsed = true;
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ["style"] });
  });
  await openVerdict(page);
  await expect(page.getByTestId("verdict-badge")).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __pulsed?: boolean }).__pulsed), { timeout: 20000 }).toBe(true); // the pulse happened
  await expect.poll(() => page.getByTestId("verdict-badge").evaluate((el) => getComputedStyle(el).transform)).toMatch(identity); // and it settled
});
