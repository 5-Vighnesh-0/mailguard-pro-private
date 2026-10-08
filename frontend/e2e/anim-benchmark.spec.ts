import { expect, test, type Page } from "@playwright/test";

const mk = (domain: string, score: number, grade: string, policy: string | null, lookups: number | null = 5) => ({
  domain, score, grade, components: {}, spf_exists: lookups !== null, spf_lookups: lookups, spf_limit: 10,
  dmarc_exists: policy !== null, dmarc_policy: policy, dkim_exists: true, dkim_key_bits: 2048,
  severity_counts: { critical: 0, high: 0, medium: 1, low: 0 }, top_issue: null,
});
const DOMAINS = [
  mk("alpha.com", 96, "A", "reject"),
  mk("bravo.com", 91, "A", "reject"),
  mk("charlie.com", 84, "B", "quarantine"),
  mk("delta.com", 77, "C", "quarantine", 10),
  mk("echo.com", 70, "C", "none"),
  mk("foxtrot.com", 64, "D", "none"),
  mk("golf.com", 52, "F", null, null),
  mk("hotel.com", 41, "F", null),
];

async function open(page: Page) {
  await page.route("**/api/**", (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify({ generated_at: Date.now() / 1000, elapsed_seconds: 1, domains: DOMAINS }) }),
  );
  await page.goto("/benchmark");
}

const table = (page: Page) => page.locator("tbody tr");

test("all domains render with final scores after count-up", async ({ page }) => {
  await open(page);
  await expect(table(page)).toHaveCount(DOMAINS.length);
  for (const d of DOMAINS) {
    const cell = table(page).filter({ hasText: d.domain }).locator("td").nth(1);
    await cell.scrollIntoViewIfNeeded(); // count-up starts when the row scrolls into view
    await expect(cell).toContainText(String(d.score));
  }
});

test("podium shows the top 3 in order", async ({ page }) => {
  await open(page);
  const podium = page.getByTestId("podium");
  await expect(podium).toContainText("alpha.com");
  const text = (await podium.innerText()).replace(/\s+/g, " ");
  expect(text.indexOf("alpha.com")).toBeLessThan(text.indexOf("bravo.com"));
  expect(text.indexOf("bravo.com")).toBeLessThan(text.indexOf("charlie.com"));
  expect(text).not.toContain("delta.com");
  await expect(podium).toContainText("#1");
});

test("filters leave only matching visible rows", async ({ page }) => {
  await open(page);
  // the chip is idempotent, so retry the click if it landed before the page was interactive
  await expect(async () => {
    await page.getByRole("button", { name: "quarantine", exact: true }).click();
    await expect(table(page)).toHaveCount(2, { timeout: 4000 });
  }).toPass({ timeout: 30_000 });
  await expect(table(page).first()).toBeVisible();
  await expect(table(page).first()).toHaveCSS("opacity", "1");
  await expect(page.getByText("No domains match these filters.")).toBeHidden();
  await expect(table(page).nth(1)).toHaveCSS("opacity", "1");
  await page.getByRole("button", { name: "F", exact: true }).first().click();
  await expect(page.getByText("No domains match these filters.")).toBeVisible();
  await page.getByRole("button", { name: "all", exact: true }).first().click();
  await page.getByRole("button", { name: "all", exact: true }).nth(1).click();
  await expect(table(page)).toHaveCount(DOMAINS.length);
  await expect(table(page).last()).toHaveCSS("opacity", "1");
});

test("reduced motion shows final numbers immediately", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  await expect(table(page)).toHaveCount(DOMAINS.length);
  const first = table(page).first().locator("td").nth(1);
  await expect(first).toContainText("96");
  await expect(page.getByTestId("podium")).toContainText("96");
});
