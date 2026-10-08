import { expect, test } from "@playwright/test";
import { SNAPSHOT } from "../src/data/scanSnapshot";

test.beforeEach(async ({ page }) => {
  await page.route("**/api/**", (route) => route.fulfill({ status: 404, contentType: "application/json", body: "{}" }));
});

const board = (page: import("@playwright/test").Page) => page.locator("#scoreboard-title").locator("xpath=ancestor::section[1]").locator("ol > li");

for (const reduced of [false, true]) {
  test.describe(reduced ? "reduced motion" : "full motion", () => {
    test.beforeEach(async ({ page }) => {
      if (reduced) await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/");
    });

    test("scoreboard scores land on their real values", async ({ page }) => {
      const row = board(page).first();
      await row.scrollIntoViewIfNeeded();
      const shown = row.locator("span[aria-hidden].tabular-nums").filter({ hasNot: page.locator("*") }).first();
      await expect(shown).toHaveText(String(SNAPSHOT[0].score));
      await expect(row.locator(".sr-only")).toHaveText(String(SNAPSHOT[0].score));
    });

    test("switching demo tabs shows the new tab and a single detail panel", async ({ page }) => {
      const tabs = page.getByRole("tablist", { name: "Protocols" }).getByRole("tab");
      await tabs.nth(1).scrollIntoViewIfNeeded();
      const name = (await tabs.nth(1).locator("span.font-display").textContent())!;
      await tabs.nth(1).click();
      await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
      const shell = page.locator(".code-shell").filter({ has: page.locator("h3") }).first();
      await expect(shell.locator("h3")).toHaveCount(1);
      await expect(shell.locator("h3")).toContainText(name.split(" ")[0]);
    });
  });
}

test("typing toggles the fast beam class and it clears when idle", async ({ page }) => {
  // the class lasts ~600ms: record that it was ever set instead of sampling for it
  await page.addInitScript(() => {
    const w = window as unknown as { __typing: boolean };
    new MutationObserver(() => { if (document.querySelector("form.search-shell.is-typing")) w.__typing = true; }).observe(document, { subtree: true, attributes: true, attributeFilter: ["class"] });
  });
  await page.goto("/");
  const form = page.locator("form.search-shell").first();
  await expect(form).not.toHaveClass(/is-typing/);
  await form.getByRole("textbox", { name: "Domain name" }).pressSequentially("stri");
  await expect.poll(() => page.evaluate(() => (window as unknown as { __typing?: boolean }).__typing)).toBe(true);
  await expect(form).not.toHaveClass(/is-typing/);
});
