import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const PASSWORD = "e2e-password-123";
const unique = () => Math.random().toString(36).slice(2, 8);

async function signUp(page: Page, name: string, email: string, next?: string) {
  await page.goto(next ? `/sign-up?next=${encodeURIComponent(next)}` : "/sign-up");
  await page.getByLabel("Your name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
}

test("sign up, create a group, add an expense, see the balance, settle up", async ({ page, browser }) => {
  const id = unique();

  // Ana signs up and creates a group.
  await signUp(page, "Ana Test", `ana-${id}@example.com`);
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.getByRole("link", { name: "New group" }).click();
  await page.getByLabel("Group name").fill(`Ski trip ${id}`);
  await page.getByLabel("Currency").fill("EUR");
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page.getByRole("heading", { level: 1, name: `Ski trip ${id}` })).toBeVisible();
  const groupUrl = page.url();

  // Ana creates an invite link.
  await page.getByRole("button", { name: "Create invite link" }).click();
  const inviteUrl = await page.getByLabel(/Share this link/).inputValue();
  expect(inviteUrl).toMatch(/\/join\/[a-z0-9]+$/);

  // Ben cannot see the group before joining, then joins through the link.
  const benContext = await browser.newContext();
  const ben = await benContext.newPage();
  await signUp(ben, "Ben Test", `ben-${id}@example.com`);
  await expect(ben).toHaveURL(/\/dashboard$/);
  await ben.goto(groupUrl);
  await expect(ben.getByRole("heading", { name: "Nothing here" })).toBeVisible();
  await ben.goto(inviteUrl);
  await expect(ben.getByRole("heading", { name: `Ski trip ${id}` })).toBeVisible();
  await ben.getByRole("button", { name: "Join group" }).click();
  await expect(ben).toHaveURL(groupUrl);

  // Ana adds a €90 dinner split equally; the form previews each share live.
  await page.goto(groupUrl);
  await page.getByRole("link", { name: "Add expense" }).first().click();
  await page.getByLabel("Description").fill("Fondue dinner");
  await page.getByLabel(/Amount/).fill("90.01");
  const previews = [
    await page.getByLabel("Ana Test owes").textContent(),
    await page.getByLabel("Ben Test owes").textContent(),
  ];
  expect(previews.sort()).toEqual(["€45.00", "€45.01"]);
  await page.getByLabel(/Amount/).fill("90.00");
  await expect(page.getByLabel("Ben Test owes")).toHaveText("€45.00");
  await page.getByRole("button", { name: "Add expense" }).click();

  // Balances: Ben owes Ana €45.00; one payment settles it.
  await expect(page).toHaveURL(groupUrl);
  const balances = page.getByRole("list", { name: "Balances" });
  await expect(balances).toContainText("Ben Test");
  await expect(balances.getByText("owes €45.00")).toBeAttached();
  await expect(page.getByText("1 payment clears every balance.")).toBeVisible();

  await page.getByRole("button", { name: /Record Ben Test paying Ana Test €45.00/ }).click();
  await expect(page.getByText("Everyone is even.")).toBeVisible();
  await expect(page.getByText("recorded Ben Test paying Ana Test €45.00")).toBeVisible();

  // Ben sees the same settled state.
  await ben.reload();
  await expect(ben.getByText("You're settled up.")).toBeVisible();
  await benContext.close();
});

test("percentages that do not add up are rejected", async ({ page }) => {
  const id = unique();
  await signUp(page, "Cy Test", `cy-${id}@example.com`);
  await page.getByRole("link", { name: "New group" }).click();
  await page.getByLabel("Group name").fill(`Flat ${id}`);
  await page.getByRole("button", { name: "Create group" }).click();
  await page.getByRole("link", { name: "Add expense" }).first().click();
  await page.getByLabel("Description").fill("Rent");
  await page.getByLabel(/Amount/).fill("100");
  await page.getByText("Percentages").click();
  await page.getByLabel("Cy Test, %").fill("99");
  await expect(page.getByText("1.00% left")).toBeVisible();
  await page.getByRole("button", { name: "Add expense" }).click();
  await expect(page.getByText("Percentages add up to 99.00%, they must add up to 100%")).toBeVisible();
});

test("the demo account can sign in and see the seeded trip", async ({ page }) => {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill("demo@tabby.test");
  await page.getByLabel("Password").fill("tabby-demo-2026");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.getByRole("link", { name: /Lisbon long weekend/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Lisbon long weekend" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Expense list" }).getByRole("listitem")).toHaveCount(11);

  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Export CSV" }).click();
  const text = readFileSync(await (await download).path(), "utf8");
  expect(text.split("\r\n")[0]).toContain("Date,Description,Category,Paid by,Amount");
});

test("signed-out visitors are sent to sign in", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fdashboard$/);
});
