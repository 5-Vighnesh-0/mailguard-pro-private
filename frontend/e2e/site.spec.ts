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
    if (url.pathname === "/api/dmarc-report") return route.fulfill({ contentType: "application/json", body: fixture("dmarc-report-not-ready.json") });
    return route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: `not mocked: ${url.pathname}` }) });
  });
}

test.beforeEach(async ({ page }) => mockApi(page));

test("scan a domain from the home page", async ({ page }) => {
  await page.goto("/");
  // The search is the story's last chapter
  const chapters = page.getByRole("navigation", { name: "Chapters" });
  await chapters.getByRole("button", { name: /Chapter 8/ }).click();
  await expect(chapters.locator("[aria-current=step]")).toHaveAccessibleName(/Chapter 8/); // until then it's inert
  const hero = page.locator("form").filter({ has: page.getByRole("textbox", { name: "Domain name" }) }).first();
  await hero.getByRole("textbox", { name: "Domain name" }).fill("https://www.Stripe.com/pricing");
  await hero.getByRole("button", { name: /Analyze/ }).click();
  await expect(page).toHaveURL(/\/results\/stripe\.com$/);
  await expect(page.getByText("Grade A").first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/found across 5 checks/)).toBeVisible();
  // Blocklists is an unscored health check under the scored layers
  await expect(page.getByRole("heading", { name: "Health checks" })).toBeVisible();
  await expect(page.locator("a[href='#inspect-blacklist']").first()).toContainText(/Blocklists[\s\S]*Clean/);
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
  await expect(page.getByText("Grade A").first()).toBeVisible();
  await page.getByRole("contentinfo").getByRole("link", { name: "Learn" }).click();
  await page.goBack();
  await expect(page.getByText("Grade A").first()).toBeVisible();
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
  await expect(page.getByText("mx-answer")).toBeVisible({ timeout: 30_000 });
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
  await expect(page.getByText("Grade A").first()).toBeVisible();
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

test("the PDF report prints every fix on clean pages", async ({ page }) => {
  const report = JSON.parse(fixture("scan-stripe.com.json"));
  const extra = [1, 2, 3].map((n) => ({ ...report.recommendations[0], priority: 5 + n, description: `Extra fix number ${n}` }));
  report.recommendations = [...report.recommendations, ...extra]; // more than the 5 shown on screen
  await page.route("**/api/scan", (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify(report) }));
  await page.goto("/results/stripe.com");
  await expect(page.getByText("Grade A").first()).toBeVisible();
  await page.getByRole("button", { name: "Export" }).click();
  await expect(page.getByRole("menuitem", { name: /PDF report/ })).toBeVisible();
  await page.keyboard.press("Escape");

  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("navigation", { name: "Main" })).toBeHidden();
  await expect(page.getByText("Email authentication report")).toBeVisible();
  await expect(page.getByText(/Generated from public DNS on/)).toBeVisible();
  for (const r of report.recommendations) {
    const fix = page.getByText(r.description, { exact: true }).first();
    await expect(fix).toBeVisible();
    expect(await fix.evaluate((e) => { // scroll-reveal must not leave it see-through
      for (let a: Element | null = e; a; a = a.parentElement) if (getComputedStyle(a).opacity !== "1") return false;
      return true;
    })).toBe(true);
  }

  if (test.info().project.name === "desktop") { // page.pdf() is Chromium desktop only
    const pdf = (await page.pdf({ format: "A4", printBackground: true })).toString("latin1");
    expect((pdf.match(/\/Type\s*\/Page[^s]/g) ?? []).length).toBeGreaterThan(1);
  }
});

test("the export menu is never covered by the cards below it", async ({ page }) => {
  await page.goto("/results/stripe.com");
  await expect(page.getByText("Grade A").first()).toBeVisible();
  const exportButton = page.getByRole("button", { name: "Export" });
  // The glass header is its own stacking context; unless it's lifted, later glass
  // cards paint over its dropdown (seen in Chrome and Firefox on live scans)
  expect(await exportButton.evaluate((b) => getComputedStyle(b.closest(".glass")!).zIndex)).not.toBe("auto");
  await exportButton.click();
  for (const name of ["Full report (JSON)", "Fix list (CSV)", "PDF report (print)"]) {
    const box = (await page.getByRole("menuitem", { name }).boundingBox())!;
    const onTop = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('[role="menuitem"]')?.textContent, [box.x + box.width / 2, box.y + box.height / 2]);
    expect(onTop).toBe(name);
  }
});

const sectionOrder = (page: Page) => page.locator("[data-section]").evaluateAll((els) => els.map((e) => e.getAttribute("data-section")));

test("report sections can be reordered by keyboard and the order is remembered", async ({ page }) => {
  await page.goto("/results/stripe.com");
  await expect(page.getByText("Grade A").first()).toBeVisible();
  const before = await sectionOrder(page);
  expect(before.slice(0, 3)).toEqual(["overview", "severity", "fixes"]);
  await page.getByRole("button", { name: "Move Priority fixes" }).focus();
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await expect.poll(() => sectionOrder(page)).toEqual(["fixes", "overview", "severity", ...before.slice(3)]);
  await page.reload();
  await expect(page.getByText("Grade A").first()).toBeVisible();
  expect((await sectionOrder(page))[0]).toBe("fixes");
  await page.getByRole("button", { name: "Reset layout" }).click();
  await expect.poll(() => sectionOrder(page)).toEqual(before);
});

test("report sections can be dragged by their handle", async ({ page }, info) => {
  test.skip(info.project.name === "mobile", "mouse drag; touch uses the same handle");
  await page.goto("/results/stripe.com");
  await expect(page.getByText("Grade A").first()).toBeVisible();
  const handle = page.getByRole("button", { name: "Move Priority fixes" });
  await handle.scrollIntoViewIfNeeded();
  const from = (await handle.boundingBox())!;
  const target = (await page.locator('[data-section="overview"]').boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2, target.y + 5, { steps: 25 });
  await page.mouse.up();
  await expect.poll(async () => (await sectionOrder(page)).indexOf("fixes")).toBe(0);
});

test("the PDF report doesn't push tall cards to the next page", async ({ page }) => {
  // A card that may not break but is taller than what's left of a page leaves the page blank
  await page.setViewportSize({ width: 794, height: 1123 }); // A4 at 96 dpi
  await page.goto("/results/stripe.com");
  await expect(page.getByText("Grade A").first()).toBeVisible();
  await page.emulateMedia({ media: "print" });
  const unbreakableTall = await page.evaluate(() =>
    [...document.querySelectorAll("body *")]
      .filter((e) => getComputedStyle(e).breakInside === "avoid" && e.getBoundingClientRect().height > 500)
      .map((e) => `${Math.round(e.getBoundingClientRect().height)}px ${e.className}`),
  );
  expect(unbreakableTall).toEqual([]);
  // Browsers never split a transformed box across pages (even an identity transform)
  const transformedTall = await page.evaluate(() =>
    [...document.querySelectorAll("body *:not(svg)")]
      .filter((e) => getComputedStyle(e).transform !== "none" && e.getBoundingClientRect().height > 500)
      .map((e) => `${getComputedStyle(e).transform} ${e.className}`),
  );
  expect(transformedTall).toEqual([]);
  // Chromium won't split a tall card that's a stretched flex column either
  const flexTall = await page.evaluate(() =>
    [...document.querySelectorAll(".glass")]
      .filter((e) => getComputedStyle(e).display === "flex" && e.getBoundingClientRect().height > 500)
      .map((e) => e.className),
  );
  expect(flexTall).toEqual([]);
  // Firefox's print copy let full-card decorative overlays (tilt glare) hide the content
  const overlays = await page.evaluate(() =>
    [...document.querySelectorAll('[aria-hidden="true"]')].filter((e) => {
      const cs = getComputedStyle(e);
      return cs.display !== "none" && cs.position === "absolute" && cs.inset === "0px" && e.getBoundingClientRect().height > 100;
    }).length,
  );
  expect(overlays).toBe(0);
  // Firefox ignores forced page breaks inside flex containers
  expect(await page.locator("#main").evaluate((m) => getComputedStyle(m.parentElement!).display)).not.toBe("flex");
});

test("the PDF report is a full detailed report", async ({ page }) => {
  const report = JSON.parse(fixture("scan-stripe.com.json"));
  await page.goto("/results/stripe.com");
  await expect(page.getByText("Grade A").first()).toBeVisible();
  await page.emulateMedia({ media: "print" });
  // 1. executive summary with the top risks
  await expect(page.getByRole("heading", { name: "Executive summary" })).toBeVisible();
  await expect(page.getByTestId("print-top-risks").getByText(report.recommendations[0].description)).toBeVisible();
  // 2. every protocol's detail, including panels collapsed on screen
  const panels = page.locator("[data-inspect-body]");
  expect(await panels.count()).toBe(5);
  for (const p of await panels.all()) await expect(p).toBeVisible();
  await expect(page.getByRole("button", { name: /Expand all|Collapse all/ })).toBeHidden();
  // 5. appendix: how the score works
  await expect(page.getByRole("heading", { name: "How the score works" })).toBeVisible();
  await expect(page.getByText(/A\s*90\s*[–-]\s*100/)).toBeVisible();
});

test("the PDF report includes the header and Live DNS results for every record", async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { __printed: number }).__printed = 0;
    window.print = () => void (window as unknown as { __printed: number }).__printed++;
  });
  await page.route("**/api/propagation**", (route) => {
    const record = new URL(route.request().url()).searchParams.get("record") ?? "";
    return route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        name: "stripe.com", type: record.toUpperCase(), record, checked_at: 1, consistent: true, stale: [],
        authoritative: { server: "ns1", status: "ok", answers: [`${record}-live-answer`], ttl: 300, ms: 5 }, resolvers: [],
      }),
    });
  });
  await page.goto("/results/stripe.com");
  await expect(page.getByText("Grade A").first()).toBeVisible();
  await page.getByRole("button", { name: "Export" }).click();
  await page.getByRole("menuitem", { name: /PDF report/ }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __printed: number }).__printed)).toBe(1);
  await page.emulateMedia({ media: "print" });
  await expect(page.getByText("Public DNS audit")).toBeVisible();
  for (const record of ["spf", "dmarc", "mx", "ns"]) {
    await expect(page.getByText(`${record}-live-answer`).filter({ visible: true })).toHaveCount(1);
  }
});

test("a blocklisted mail server caps the grade and tops the fixes", async ({ page }) => {
  await page.goto("/results/listed.example");
  await expect(page.getByText("Grade F").first()).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("#inspect-blacklist").first()).toContainText("Listed (1)");
  await expect(page.getByText(/is on zen\.spamhaus\.org/).filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText("Request removal from blacklist").filter({ visible: true }).first()).toBeVisible();
});

test("a scan with a failed check shows an unknown grade, not a letter", async ({ page }) => {
  await page.goto("/results/incomplete.example");
  await expect(page.getByText("Grade ?").first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Grade unknown").filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText(/SPF\s+couldn't be checked/).filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText("At risk")).toHaveCount(0);
});

test("without DMARC reports the rollout adds rua first and blocks tightening", async ({ page }) => {
  await page.goto("/results/norua.example");
  await expect(page.getByText("Add rua= reporting to your DMARC record").filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/Blocked until rua reports arrive/).filter({ visible: true }).first()).toBeVisible();
});

test("a DMARC aggregate report shows the p=reject verdict and a misaligned sender", async ({ page }) => {
  await page.goto("/reports");
  await page.getByRole("button", { name: /Load sample \(not ready\)/ }).click();
  await expect(page.getByRole("heading", { name: "Not ready: 1 legitimate source would be blocked" })).toBeVisible();
  const row = page.getByRole("row").filter({ hasText: "198.51.100.25" });
  await expect(row).toContainText("Misaligned");
  await expect(row).toContainText("340");
});
