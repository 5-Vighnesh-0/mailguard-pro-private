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
  await page.getByRole("button", { name: /Load sample: Phishing/ }).click();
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
  await expect(page.getByRole("heading", { name: "This page doesn't resolve" })).toBeVisible();
});

test("reopening a cached report shows no rescan toast", async ({ page }) => {
  await page.goto("/results/stripe.com");
  await expect(page.getByText("Grade C").first()).toBeVisible();
  await page.getByRole("contentinfo").getByRole("link", { name: "Learn" }).click();
  await page.goBack();
  await expect(page.getByText("Grade C").first()).toBeVisible();
  await page.waitForTimeout(800);
  await expect(page.getByText(/^Rescanned /)).toHaveCount(0);
});

test("a chunk that keeps failing reloads once, not forever", async ({ page }) => {
  let loads = 0;
  page.on("load", () => loads++);
  await page.route(/\/assets\/Results-.*\.js$/, (route) => route.abort());
  await page.goto("/results/stripe.com");
  await page.waitForTimeout(4000);
  expect(loads).toBeLessThanOrEqual(2);
});

test("switching live DNS tabs fast never sticks on the placeholder", async ({ page }) => {
  const answer = (record: string) => ({
    name: "stripe.com", type: record.toUpperCase(), record, checked_at: Date.now(), consistent: true, stale: [],
    authoritative: { server: "ns1", status: "ok", answers: [`${record}-answer`], ttl: 300, ms: 5 }, resolvers: [],
  });
  await page.route("**/api/propagation**", async (route) => {
    const record = new URL(route.request().url()).searchParams.get("record") ?? "";
    if (record === "spf") await new Promise((r) => setTimeout(r, 1500)); // slow first answer lands last
    await route.fulfill({ contentType: "application/json", body: JSON.stringify(answer(record)) });
  });
  await page.goto("/results/stripe.com");
  await page.getByRole("button", { name: "MX", exact: true }).click();
  await page.waitForTimeout(2500);
  await expect(page.getByText("mx-answer")).toBeVisible();
});

test("a non-JSON answer from the API shows an error, not a crash", async ({ page }) => {
  await page.route("**/api/scan", (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<html>proxy page</html>" }));
  await page.goto("/results/stripe.com");
  await expect(page.getByText("Scan failed")).toBeVisible();
});

test("the monitor dialog opens on top of the page", async ({ page }) => {
  await page.goto("/results/stripe.com");
  await page.getByRole("button", { name: "Monitor" }).click();
  const dialog = page.getByRole("dialog", { name: /Monitor stripe\.com/ });
  await expect(dialog).toBeVisible();
  const box = (await dialog.boundingBox())!;
  // Whatever sits at the dialog's centre must be the dialog, not a card covering it
  const onTop = await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('[role="dialog"]'), [box.x + box.width / 2, box.y + box.height / 2]);
  expect(onTop).toBe(true);
  // Not inside a glass card: Firefox makes a backdrop-filter ancestor the box that
  // position:fixed is relative to, which trapped the overlay inside the header
  expect(await dialog.evaluate((d) => !!d.closest(".glass"))).toBe(false);
});

test("no fixed overlay sits inside something that would trap it", async ({ page }) => {
  // Firefox makes a backdrop-filter (glass) ancestor, like a transform or filter one,
  // the box position:fixed is relative to, so an overlay inside it covers only that card
  await page.goto("/results/stripe.com");
  await expect(page.getByText("Grade C").first()).toBeVisible();
  await page.getByRole("button", { name: "Monitor" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  const trapped = await page.evaluate(() =>
    [...document.querySelectorAll("body *")]
      .filter((e) => getComputedStyle(e).position === "fixed")
      .flatMap((e) => {
        for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) {
          const cs = getComputedStyle(a);
          if (a.matches(".glass, .glass-overlay") || cs.transform !== "none" || cs.filter !== "none" || cs.perspective !== "none")
            return [`${e.className} inside ${a.className}`];
        }
        return [];
      }),
  );
  expect(trapped).toEqual([]);
});
