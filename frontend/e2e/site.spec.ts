import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");

// Answer the API from recorded responses; anything unexpected fails loudly
async function mockApi(page: Page) {
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/scan") {
      const { domain } = route.request().postDataJSON();
      return route.fulfill({ contentType: "application/json", body: fixture(`scan-${domain}.json`) });
    }
    if (url.pathname === "/api/analyze-email") return route.fulfill({ contentType: "application/json", body: fixture("verdict.json") });
    return route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: `not mocked: ${url.pathname}` }) });
  });
}

test.beforeEach(async ({ page }) => mockApi(page));

test("scan a domain from the home page", async ({ page }) => {
  await page.goto("/");
  // The hero search; the page repeats it at the bottom
  const hero = page.locator("form").filter({ has: page.getByRole("textbox", { name: "Domain name" }) }).first();
  await hero.getByRole("textbox", { name: "Domain name" }).fill("https://www.Stripe.com/pricing");
  await hero.getByRole("button", { name: /Analyze/ }).click();
  await expect(page).toHaveURL(/\/results\/stripe\.com$/);
  await expect(page.getByText("Grade C").first()).toBeVisible();
  await expect(page.getByText(/found across 11 checks/)).toBeVisible();
});

test("compare two domains side by side", async ({ page }) => {
  await page.goto("/compare?d=stripe.com,paypal.com");
  await expect(page.getByText("Top scorer")).toBeVisible();
  await expect(page.getByText("Protocol diff matrix")).toBeVisible();
});

test("check a suspicious message", async ({ page }) => {
  await page.goto("/message");
  await page.getByRole("button", { name: /Load sample phishing message/ }).click();
  await expect(page.getByLabel("Raw email message")).not.toBeEmpty();
  await page.getByRole("button", { name: "Analyze message" }).click();
  await expect(page).toHaveURL(/\/message\/verdict$/);
  await expect(page.getByRole("heading", { name: "Likely phishing or spam" })).toBeVisible();
});

test("privacy and terms are linked from every page", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("contentinfo").getByRole("link", { name: "Privacy" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Privacy Policy" })).toBeVisible();
  await expect(page.getByText("These logs are deleted after 30 days.")).toBeVisible();
  await page.getByRole("link", { name: "Terms of Use" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Terms of Use" })).toBeVisible();
});

test("unknown pages show the 404", async ({ page }) => {
  await page.goto("/definitely-not-a-page");
  await expect(page.getByText("This page doesn't resolve")).toBeVisible();
});
