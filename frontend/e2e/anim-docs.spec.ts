import { expect, test } from "@playwright/test";

const CURL = (origin: string) =>
  `curl -s \\\n  -H "X-API-Key: $MAILGUARD_KEY" \\\n  -H "X-API-Secret: $MAILGUARD_SECRET" \\\n  ${origin}/api/check/example.com | jq '.overall'`;
const norm = (s: string | null) => (s ?? "").replace(/\s+/g, " ").trim();

test("curl example types itself out and screen readers get it at once", async ({ page, baseURL }) => {
  await page.goto("/docs");
  const full = norm(CURL(baseURL!));
  const visible = page.locator("pre [aria-hidden]").first();
  await visible.scrollIntoViewIfNeeded(); // the typing starts once the code scrolls into view
  // the full-text layer is the accessible one and is there from the first frame
  await expect(page.locator("pre > span > span:not([aria-hidden])").first()).toHaveText(CURL(baseURL!));
  await expect.poll(async () => norm(await visible.textContent()), { timeout: 15000 }).toBe(full);
});

test("reduced motion shows the full command straight away", async ({ page, baseURL }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/docs");
  const visible = page.locator("pre [aria-hidden]").first();
  await visible.scrollIntoViewIfNeeded(); // typing (or the instant fill) starts once in view
  await expect(visible).toHaveText(CURL(baseURL!));
  await expect(page.getByRole("heading", { level: 1 })).toContainText("MailGuard API");
});

test("switching tabs swaps the code", async ({ page }) => {
  await page.goto("/docs");
  const card = page.locator("pre").filter({ hasText: "MAILGUARD_KEY" }).first();
  await expect(card).toBeVisible();
  await page.getByRole("button", { name: "Python" }).click();
  await expect(page.getByText("import os, requests")).toBeVisible();
  await expect(page.getByText("-H \"X-API-Key", { exact: false }).first()).toBeHidden();
  await page.getByRole("button", { name: "CI gate" }).click();
  await expect(page.getByText("Fail the pipeline")).toBeVisible();
  await expect(page.getByText("import os, requests")).toHaveCount(0);
});

test("copy buttons copy the full text", async ({ page, context, browserName, baseURL }) => {
  if (browserName === "chromium") await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/docs");
  const copy = page.getByRole("button", { name: "Copy" }).first();
  await copy.scrollIntoViewIfNeeded();
  await expect(copy).toBeEnabled();
  await copy.click();
  await expect(page.getByText("Copied to clipboard")).toBeVisible({ timeout: 10000 });
  if (browserName === "chromium") expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(CURL(baseURL!));
});
