import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");

async function mockApi(page: Page) {
  // scans only: the page also posts usage counts, which carry no domain
  await page.route("**/api/scan", async (route) => {
    const { domain } = route.request().postDataJSON();
    // third domain reuses the stripe scan under another name
    const body = domain === "third.com" ? fixture("scan-stripe.com.json").replaceAll("stripe.com", "third.com") : fixture(`scan-${domain}.json`);
    return route.fulfill({ contentType: "application/json", body });
  });
}

// tall viewport so the whole matrix is in view at once (cells animate on scroll-in)
test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 2600 });
  await mockApi(page);
});

test("cards, matrix and a single crown render final", async ({ page }) => {
  await page.goto("/compare?d=stripe.com,paypal.com");
  await expect(page.getByRole("heading", { name: "stripe.com" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "paypal.com" })).toBeVisible();
  await expect(page.getByText("Protocol diff matrix")).toBeVisible();
  await expect(page.getByTestId("crown")).toHaveCount(1);
  await expect(page.getByText("Recommended baseline")).toHaveCount(1);
  const cells = page.getByTestId("matrix-cell");
  await cells.last().scrollIntoViewIfNeeded();
  for (const c of await cells.all()) await expect(c).toHaveCSS("opacity", "1");
});

test("matrix wave is staggered, and cells end visible after a filter change", async ({ page }) => {
  const cells = page.getByTestId("matrix-cell");
  await page.goto("/compare?d=stripe.com,paypal.com");
  await cells.last().scrollIntoViewIfNeeded();
  // the cascade is declared per cell: the delay grows along the row+column diagonal
  const delays = await cells.evaluateAll((l) => l.map((e) => +(e as HTMLElement).dataset.delay!));
  expect(new Set(delays).size).toBeGreaterThan(2);
  expect(delays[delays.length - 1]).toBeGreaterThan(delays[0]);
  await expect(cells.last()).toHaveCSS("opacity", "1");
  await page.getByRole("button", { name: /Failures/ }).click();
  await page.getByRole("button", { name: /Differences/ }).click();
  await page.getByRole("button", { name: /Show all/ }).click();
  for (const c of await cells.all()) await expect(c).toHaveCSS("opacity", "1");
});

test("adding a third domain flies its card in", async ({ page }) => {
  await page.goto("/compare?d=stripe.com,paypal.com");
  await page.getByRole("button", { name: /Add domain/ }).click();
  await page.getByLabel("Domain to add").fill("third.com");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("button", { name: "Remove third.com" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "third.com" })).toBeVisible();
  await page.getByRole("button", { name: "Remove third.com" }).click();
  await expect(page.getByRole("button", { name: "Remove third.com" })).toHaveCount(0);
});

test("reduced motion: everything final immediately", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/compare?d=stripe.com,paypal.com");
  const cells = page.getByTestId("matrix-cell");
  await cells.last().scrollIntoViewIfNeeded();
  await expect(cells.last()).toHaveCSS("opacity", "1");
  await expect(page.getByTestId("crown")).toHaveCSS("box-shadow", "none");
});
