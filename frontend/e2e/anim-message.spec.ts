import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");

async function mockApi(page: Page, delay = 0) {
  await page.route("**/api/**", async (route) => {
    if (new URL(route.request().url()).pathname === "/api/analyze-email") {
      await new Promise((r) => setTimeout(r, delay));
      return route.fulfill({ contentType: "application/json", body: fixture("verdict.json") });
    }
    return route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
  });
}

test("headline flips in and typing still works under the tilt", async ({ page }) => {
  await mockApi(page);
  await page.goto("/message");
  await expect(page.getByRole("heading", { name: "Check a suspicious message" })).toBeVisible();
  const ta = page.getByLabel("Raw email message");
  await ta.hover();
  await ta.click();
  await page.keyboard.type("From: a@b.co\nSubject: hi");
  await expect(ta).toHaveValue("From: a@b.co\nSubject: hi");
});

test("scan line sweeps while analysing and is gone after the verdict", async ({ page }) => {
  await mockApi(page, 1000);
  await page.goto("/message");
  await page.getByRole("button", { name: /Load sample: Phishing/ }).click();
  await page.getByRole("button", { name: "Analyze message" }).click();
  const line = page.getByTestId("scan-line");
  await expect(line).toBeAttached();
  await expect(line).toHaveAttribute("aria-hidden", "true");
  await expect(page).toHaveURL(/\/message\/verdict$/);
  await expect(page.getByTestId("scan-line")).toHaveCount(0);
});

test("reduced motion: no scan line, flow still works", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await mockApi(page, 600);
  await page.goto("/message");
  await expect(page.getByRole("heading", { name: "Check a suspicious message" })).toBeVisible();
  await page.getByRole("button", { name: /Load sample: Phishing/ }).click();
  await page.getByRole("button", { name: "Analyze message" }).click();
  await expect(page.getByRole("button", { name: /Analyzing/ })).toBeVisible();
  await expect(page.getByTestId("scan-line")).toHaveCount(0);
  await expect(page).toHaveURL(/\/message\/verdict$/);
});
