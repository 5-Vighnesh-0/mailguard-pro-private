import { expect, test, type Page } from "@playwright/test";

const tokenOpacities = (page: Page) => page.locator(".code-shell").first().locator("span").evaluateAll((els) => els.map((e) => Number(getComputedStyle(e).opacity)));

for (const reduced of [false, true]) {
  test.describe(reduced ? "reduced motion" : "full motion", () => {
    test.beforeEach(async ({ page }) => {
      if (reduced) await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/learn");
    });

    test("switching protocol shows the new title and all its tokens", async ({ page }) => {
      await expect(page.getByRole("heading", { level: 2, name: /^SPF/ })).toBeVisible();
      await page.getByRole("navigation").getByRole("button", { name: /DMARC/ }).click();
      await expect(page.getByRole("heading", { level: 2, name: /^DMARC/ })).toBeVisible();
      await expect.poll(async () => {
        const o = await tokenOpacities(page);
        return o.length > 0 && o.every((x) => x === 1);
      }).toBe(true);
      if (reduced) expect(await page.locator(".code-shell").first().locator("span").count()).toBeGreaterThan(2);
    });

    test("checklist ring counts ticks and persists across reload", async ({ page }) => {
      const ring = page.getByTestId("checklist-ring");
      await expect(ring).toContainText(/^0 \/ \d+$/);
      await page.getByRole("heading", { name: "Rollout checklist" }).locator("xpath=ancestor::div[contains(@class,'rounded-2xl')][1]").locator("ul button").first().click();
      await expect(ring).toContainText(/^1 \/ \d+$/);
      await page.getByRole("heading", { name: "Rollout checklist" }).locator("xpath=ancestor::div[contains(@class,'rounded-2xl')][1]").locator("ul button").nth(1).click();
      await expect(ring).toContainText(/^2 \/ \d+$/);
      await page.reload();
      await expect(page.getByTestId("checklist-ring")).toContainText(/^2 \/ \d+$/);
    });

    test("record tester still checks a record", async ({ page }) => {
      const input = page.getByRole("textbox", { name: "SPF record" });
      await input.fill("v=spf1 include:_spf.example.com ~all");
      await page.getByRole("button", { name: "Check", exact: true }).click();
      await expect(page.getByText(/Top-level lookups: 1 \/ 10/)).toBeVisible();
      await expect(page.getByText(/STATUS:/)).toBeVisible();
    });
  });
}
