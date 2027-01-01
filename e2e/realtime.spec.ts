import { expect, test, type Browser, type Page } from "@playwright/test";

// `npm run test:e2e` passes the local login from .env (see scripts/with-local-db.mjs).
const EMAIL = process.env.SHARED_LOGIN_EMAIL!;
const PASSWORD = process.env.SHARED_LOGIN_PASSWORD!;

async function openScreen(browser: Browser): Promise<Page> {
  const context = await browser.newContext(); // separate context = separate office computer
  const page = await context.newPage();
  await page.goto("/login");
  await page.fill("#email", EMAIL);
  await page.fill("#password", PASSWORD);
  await page.click("button[type=submit]");
  await page.waitForURL("**/");
  await expect(page.getByTestId("connection")).toHaveAttribute("data-state", "live", { timeout: 20_000 });
  await expect(page.getByTestId("board").locator("tr[data-driver]").first()).toBeVisible();
  return page;
}

const notes = (page: Page, driver: string) => page.locator(`tr[data-driver="${driver}"] input[data-field="notes"]`);

test("unauthenticated visitors only see the login page", async ({ page }) => {
  await page.goto("/loads");
  await expect(page).toHaveURL(/\/login$/);
});

test("a typed character appears on another screen in under 1 second", async ({ browser }) => {
  const a = await openScreen(browser);
  const b = await openScreen(browser);
  // at least these two (a dispatcher may have the app open while the tests run)
  await expect(a.getByTestId("connection")).toContainText(/([2-9]|\d{2,}) screens online/);

  const driver = "Jasur";
  const before = await notes(a, driver).inputValue();
  const char = "Z";

  await notes(a, driver).focus();
  await a.keyboard.press("End");
  const started = Date.now();
  await a.keyboard.type(char);
  await expect(notes(b, driver)).toHaveValue(before + char, { timeout: 1000 });
  const elapsed = Date.now() - started;
  console.log(`keystroke A -> B: ${elapsed} ms`);
  expect(elapsed).toBeLessThan(1000);

  // B sees that someone is editing that cell (colored outline) ...
  await expect(b.locator(`tr[data-driver="${driver}"] td.notes`)).toHaveAttribute("data-remote", "");

  // ... and the value is persisted (debounced save -> Broadcast from Database), surviving a reload.
  await notes(a, driver).blur();
  await expect(b.locator(`tr[data-driver="${driver}"] td.notes`)).not.toHaveAttribute("data-remote", "");
  await b.reload();
  await expect(notes(b, driver)).toHaveValue(before + char);

  // restore
  await notes(a, driver).fill(before);
  await notes(a, driver).blur();
  await expect(notes(b, driver)).toHaveValue(before);
  await a.context().close();
  await b.context().close();
});

test("a load added on one screen appears on the Update Board and Loads page of another without reload", async ({ browser }) => {
  const a = await openScreen(browser);
  const boardB = await openScreen(browser);
  const loadsB = await boardB.context().newPage();
  await loadsB.goto("/loads");
  await expect(loadsB.getByTestId("connection")).toHaveAttribute("data-state", "live", { timeout: 20_000 });

  const driver = "Jasur";
  const loadId = `E2E${Date.now().toString(36).toUpperCase()}`;
  const row = boardB.locator(`tr[data-driver="${driver}"]`);
  const grossBefore = await row.locator('td[data-field="current"]').innerText();

  // pickup in ~2h, drop-off tomorrow (wall-clock in New York)
  const local = (offsetHours: number) => {
    const p = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(new Date(Date.now() + offsetHours * 3_600_000));
    const g = (t: string) => p.find((x) => x.type === t)!.value;
    return `${g("year")}-${g("month")}-${g("day")}T${g("hour")}:${g("minute")}`;
  };

  await a.getByRole("button", { name: "Add load" }).click();
  await a.fill("#load_id", loadId);
  await expect(a.getByRole("button", { name: "Driver" })).toBeDisabled();
  await a.locator("#company").selectOption({ label: "SDH" });
  await a.getByRole("button", { name: "Driver" }).click();
  await expect(a.locator("[cmdk-item]")).toHaveCount(5); // only SDH drivers
  await a.getByPlaceholder("Search driver…").fill(driver);
  await a.getByRole("option", { name: new RegExp(driver) }).click();
  await a.locator("#dispatcher").selectOption({ index: 1 });
  await a.fill("#pickup_local", local(2).slice(0, 10));
  await a.fill("#pickup_local_time", local(2).slice(11));
  await a.fill("#pickup_location", "Dallas, TX");
  await a.fill("#dropoff_local", local(26).slice(0, 10));
  await a.fill("#dropoff_local_time", local(26).slice(11));
  await a.fill("#dropoff_location", "Memphis, TN");
  await a.fill("#miles", "450");
  await a.fill("#rate", "1350.50");
  await expect(a.getByTestId("preview-rpm")).toHaveText("$3.00");
  await a.getByRole("button", { name: "Save load" }).click();
  await expect(a.getByText(`Load ${loadId} added`)).toBeVisible();

  // Loads page on the other screen: the row shows up without a reload
  await expect(loadsB.locator(`tr[data-load="${loadId}"]`)).toBeVisible({ timeout: 3000 });
  await expect(loadsB.locator(`tr[data-load="${loadId}"]`)).toContainText("Memphis, TN");

  // Update Board on the other screen: driver is covered, PU location + week gross updated
  await expect(row.locator('select[aria-label="status"]')).toHaveValue("covered", { timeout: 3000 });
  await expect(row.locator('input[data-field="pu_location"]')).toHaveValue("Dallas, TX");
  await expect(row.locator('td[data-field="current"]')).not.toHaveText(grossBefore);

  // duplicate check: the same ID (different case / spaces) is rejected live
  await a.getByRole("button", { name: "Add load" }).click();
  await a.fill("#load_id", ` ${loadId.toLowerCase()} `);
  await expect(a.getByText("This load already exists")).toBeVisible();

  // a second load inside the first one's hours: red at once, cannot be saved
  await a.fill("#load_id", `${loadId}B`);
  await a.locator("#company").selectOption({ label: "SDH" });
  await a.getByRole("button", { name: "Driver" }).click();
  await a.getByPlaceholder("Search driver…").fill(driver);
  await a.getByRole("option", { name: new RegExp(driver) }).click();
  await a.fill("#pickup_local", local(1).slice(0, 10));
  await a.fill("#pickup_local_time", local(1).slice(11));
  await a.fill("#dropoff_local", local(4).slice(0, 10));
  await a.fill("#dropoff_local_time", local(4).slice(11));
  await expect(a.getByText(`Must end before the driver's next load ${loadId}`)).toBeVisible();
  await a.fill("#pickup_local", local(3).slice(0, 10));
  await a.fill("#pickup_local_time", local(3).slice(11));
  await expect(a.getByText(`Driver is still on load ${loadId}`)).toBeVisible();
  await a.keyboard.press("Escape");

  // leave nothing behind: the next run books the same driver for the same hours
  await loadsB.locator(`tr[data-load="${loadId}"]`).click();
  await loadsB.getByRole("button", { name: "Delete" }).click();
  await loadsB.getByTestId("confirm-delete-load").click();
  await expect(loadsB.locator(`tr[data-load="${loadId}"]`)).toHaveCount(0);

  await a.context().close();
  await boardB.context().close();
});
