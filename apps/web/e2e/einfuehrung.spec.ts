import AxeBuilder from "@axe-core/playwright";
import { type Browser, expect, type Page, test } from "@playwright/test";

const ADMIN = { username: "admin", password: "e2e-password-123" };

test.describe.configure({ mode: "serial" });

async function signedIn(browser: Browser, viewport: { width: number; height: number }): Promise<Page> {
  const context = await browser.newContext({ reducedMotion: "reduce", locale: "de-DE", viewport });
  const page = await context.newPage();
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Benutzername").fill(ADMIN.username);
  await page.getByLabel("Passwort").fill(ADMIN.password);
  await page.getByRole("button", { name: "Anmelden" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Übersicht" })).toBeVisible();
  return page;
}

async function startTour(page: Page) {
  await page.getByRole("button", { name: "Benutzerkonto" }).click();
  await page.getByRole("button", { name: "Einführung ansehen" }).click();
  return page.getByRole("dialog");
}

test("the introduction walks through the top bar and ends with the setup for superusers", async ({ browser }) => {
  const page = await signedIn(browser, { width: 1280, height: 800 });
  const tour = await startTour(page);
  await expect(tour).toHaveAccessibleName("Willkommen bei Saldo");
  await expect(tour).toContainText(/1 von \d+/);
  await expect(tour.getByRole("button", { name: "Weiter" })).toBeFocused();

  await tour.getByRole("button", { name: "Weiter" }).click();
  await expect(tour).toHaveAccessibleName("Übersicht");
  await page.keyboard.press("ArrowRight");
  await expect(tour).toHaveAccessibleName("Konten");
  await expect(tour.locator(".tour-ring")).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await expect(tour).toHaveAccessibleName("Übersicht");

  for (const mode of ["hell", "dunkel"] as const) {
    await page.emulateMedia({ colorScheme: mode === "hell" ? "light" : "dark" });
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(
      result.violations.map((v) => v.id),
      `axe mit offener Einführung (${mode})`,
    ).toEqual([]);
  }

  await page.keyboard.press("Escape");
  await expect(tour).toBeHidden();
  await expect(page.getByRole("button", { name: "Benutzerkonto" })).toBeFocused();

  await startTour(page);
  const next = tour.getByRole("button", { name: "Weiter" });
  while (await next.isVisible()) await next.click();
  await expect(tour).toHaveAccessibleName("Zuerst einrichten");
  await expect(tour.getByRole("button", { name: "Überspringen" })).toBeHidden();
  await tour.getByRole("link", { name: "Bankzugang einrichten" }).click();
  await expect(tour).toBeHidden();
  await expect(page).toHaveURL(/\/einstellungen\/bankverbindungen$/);
  await page.context().close();
});

test("on a phone the steps for the tabs point at the menu button", async ({ browser }) => {
  const page = await signedIn(browser, { width: 375, height: 740 });
  const tour = await startTour(page);
  await tour.getByRole("button", { name: "Weiter" }).click();
  await expect(tour).toHaveAccessibleName("Übersicht");
  await expect(tour).toContainText("Auf dem Handy findest du das im Menü.");
  const ring = await tour.locator(".tour-ring").boundingBox();
  const menu = await page.getByRole("button", { name: "Menü" }).boundingBox();
  expect(ring && menu && ring.x <= menu.x && ring.x + ring.width >= menu.x + menu.width).toBe(true);
  const card = await tour.locator(".tour-card").boundingBox();
  expect(card && card.x >= 0 && card.x + card.width <= 375).toBe(true);
  await tour.getByRole("button", { name: "Überspringen" }).click();
  await expect(tour).toBeHidden();
  await page.context().close();
});
