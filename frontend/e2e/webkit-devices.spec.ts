import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

// Safari-only regressions, run on demand with WebKit device projects (not in the default
// config, which has no WebKit): headline reveals must land, and the closed passport must
// show its cover, not the identity page bleeding through mirrored.
test.skip(({ browserName }) => browserName !== "webkit", "WebKit only");

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");

test.beforeEach(async ({ page }) => {
  await page.route("**/api/**", (r) => {
    const path = new URL(r.request().url()).pathname;
    if (path === "/api/scan") return r.fulfill({ contentType: "application/json", body: fixture(`scan-${r.request().postDataJSON().domain}.json`) });
    return r.fulfill({ status: 404, contentType: "application/json", body: "{}" });
  });
});

for (const route of ["/", "/learn", "/reports", "/compare?d=stripe.com,paypal.com", "/docs"]) {
  test(`headline lands fully visible on ${route}`, async ({ page }) => {
    await page.goto(route);
    const h1 = page.locator("main h1").first();
    await expect(h1).toBeVisible();
    await expect
      .poll(() =>
        h1.evaluate((el) => {
          let op = 1;
          for (let n: Element | null = el; n; n = n.parentElement) op *= Number(getComputedStyle(n).opacity);
          const pieces = [...el.querySelectorAll(".rise-piece")].map((p) => Number(getComputedStyle(p).opacity));
          return Math.min(op, ...pieces);
        }),
      )
      .toBe(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
  });
}

/** Mean luminance (0–1) of a screenshot, decoded by the page's own canvas. */
async function luminance(page: Page, png: Buffer) {
  return page.evaluate(async (src) => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const c = document.createElement("canvas");
    [c.width, c.height] = [img.width, img.height];
    const ctx = c.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
    return sum / (d.length / 4);
  }, `data:image/png;base64,${png.toString("base64")}`);
}

test("the closed passport shows its dark cover, not the paper identity page", async ({ page }) => {
  await page.goto("/");
  const cover = page.getByRole("button", { name: /Open the domain passport/ });
  await expect(cover).toBeVisible();
  await page.waitForTimeout(1500); // let the hero settle
  const box = (await cover.boundingBox())!;
  // the middle of the cover, clear of its edges and the stamp
  const shot = await page.screenshot({ clip: { x: box.x + box.width * 0.25, y: box.y + box.height * 0.2, width: box.width * 0.5, height: box.height * 0.3 } });
  expect(await luminance(page, shot)).toBeLessThan(0.35);
});
