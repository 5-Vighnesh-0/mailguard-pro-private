import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");

test.beforeEach(async ({ page }) => {
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/scan") {
      const { domain } = route.request().postDataJSON();
      return route.fulfill({ contentType: "application/json", body: fixture(`scan-${domain}.json`) });
    }
    return route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
  });
});

const chapters = (page: Page) => page.getByRole("navigation", { name: "Chapters" });
const current = (page: Page) => chapters(page).locator("[aria-current=step]");
const blur = (page: Page) => page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

for (const reduced of [false, true]) {
  test.describe(reduced ? "reduced motion" : "full motion", () => {
    test.beforeEach(async ({ page }) => {
      if (reduced) await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/");
    });

    test("opening the passport carries the story into chapter 1", async ({ page }) => {
      await expect(current(page)).toHaveAccessibleName(/Chapter 1: Arrival/);
      await expect(page.getByRole("heading", { level: 1 })).toContainText("billing@github.com");
      await page.getByRole("button", { name: "Open it" }).click();
      await expect(page.getByRole("button", { name: "Opened" })).toBeDisabled();
      await expect(current(page)).toHaveAccessibleName(/Chapter 2: The question/);
      await expect(page.getByRole("heading", { name: /asks DNS who may send for github\.com/ })).toBeVisible();
    });

    test("the passport itself opens from the keyboard", async ({ page }) => {
      const passport = page.getByRole("button", { name: "Open the domain passport of github.com" });
      await passport.focus();
      await page.keyboard.press("Enter");
      await expect(passport).toHaveCount(0);
      await expect(current(page)).toHaveAccessibleName(/Chapter 2: The question/);
    });

    test("keys move a whole chapter and the gate verdict follows the chosen domain", async ({ page }) => {
      await page.getByRole("button", { name: "Open it" }).click();
      await expect(current(page)).toHaveAccessibleName(/Chapter 2/);
      await blur(page);
      await page.keyboard.press("PageDown");
      await expect(current(page)).toHaveAccessibleName(/Chapter 3: The answer/);
      await page.keyboard.press("ArrowDown");
      await expect(current(page)).toHaveAccessibleName(/Chapter 4: The checks/);
      const verdict = page.locator("[aria-live=polite]").filter({ hasText: /SPF softfail/ });
      await expect(verdict).toContainText("Spam folder.");
      await page.getByRole("group", { name: "Recorded example domain" }).getByRole("button", { name: "stripe.com" }).click();
      await expect(verdict).toContainText("Rejected.");
      await page.getByRole("button", { name: "Genuine, forwarded" }).click();
      await expect(verdict).toContainText("DKIM pass · DMARC pass");
      await blur(page);
      await page.keyboard.press("ArrowLeft");
      await expect(current(page)).toHaveAccessibleName(/Chapter 3/);
    });

    test("only the current chapter can be focused", async ({ page }) => {
      await expect(page.locator("section[aria-labelledby=ch-7]")).toHaveAttribute("inert", "");
      await chapters(page).getByRole("button", { name: /Chapter 8/ }).click();
      await expect(current(page)).toHaveAccessibleName(/Chapter 8: Your turn/);
      await expect(page.locator("section[aria-labelledby=ch-7]")).not.toHaveAttribute("inert", "");
      await expect(page.locator("section[aria-labelledby=ch-0]")).toHaveAttribute("inert", "");
    });
  });
}

test("reduced motion shows each chapter as a settled frame", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await chapters(page).getByRole("button", { name: /Chapter 5/ }).click();
  const section = page.locator("section[aria-labelledby=ch-4]");
  // no in-between: the chapter is fully there and its neighbours fully gone
  await expect.poll(() => section.evaluate((e) => getComputedStyle(e).opacity)).toBe("1");
  expect(await page.locator("section[aria-labelledby=ch-3]").evaluate((e) => getComputedStyle(e).opacity)).toBe("0");
});

test("your turn: the domain search opens the real results page", async ({ page }) => {
  await page.goto("/");
  await chapters(page).getByRole("button", { name: /Chapter 8/ }).click();
  await expect(current(page)).toHaveAccessibleName(/Chapter 8/); // earlier chapters are inert
  const input = page.getByRole("textbox", { name: "Domain name" });
  await input.fill("stripe.com");
  await input.press("Enter");
  await expect(page).toHaveURL(/\/results\/stripe\.com$/);
  await expect(page.getByText("Grade A").first()).toBeVisible({ timeout: 30_000 });
});

test("typing toggles the fast beam class and it clears when idle", async ({ page }) => {
  // the class lasts ~600ms: record that it was ever set instead of sampling for it
  await page.addInitScript(() => {
    const w = window as unknown as { __typing: boolean };
    new MutationObserver(() => { if (document.querySelector("form.search-shell.is-typing")) w.__typing = true; }).observe(document, { subtree: true, attributes: true, attributeFilter: ["class"] });
  });
  await page.goto("/");
  await chapters(page).getByRole("button", { name: /Chapter 8/ }).click();
  await expect(current(page)).toHaveAccessibleName(/Chapter 8/);
  const form = page.locator("form.search-shell").first();
  await expect(form).not.toHaveClass(/is-typing/);
  await form.getByRole("textbox", { name: "Domain name" }).pressSequentially("stri");
  await expect.poll(() => page.evaluate(() => (window as unknown as { __typing?: boolean }).__typing)).toBe(true);
  await expect(form).not.toHaveClass(/is-typing/);
});
