import { test } from "@playwright/test";

// Regenerates the README screenshots in docs/. Run with `npm run screenshots`.
test.use({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1 });

test("capture screenshots", async ({ page }) => {
  await page.goto("/");
  await page.screenshot({ path: "docs/landing.png" });

  await page.goto("/sign-in");
  await page.getByLabel("Email").fill("demo@tabby.test");
  await page.getByLabel("Password").fill("tabby-demo-2026");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/dashboard$/);
  await page.screenshot({ path: "docs/dashboard.png" });

  await page.getByRole("link", { name: /Lisbon long weekend/ }).click();
  await page.waitForURL(/\/groups\//);
  const groupUrl = page.url();
  await page.screenshot({ path: "docs/group.png", fullPage: true });

  await page.getByRole("link", { name: "Dinner at Taberna da Rua" }).click();
  await page.waitForURL(/\/edit$/);
  await page.screenshot({ path: "docs/expense-form.png", fullPage: true });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(groupUrl);
  await page.screenshot({ path: "docs/group-mobile.png" });
});
