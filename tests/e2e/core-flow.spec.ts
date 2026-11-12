import { expect, test, type Page } from "@playwright/test";

const PASSWORD = "correct horse battery";
const run = Date.now();

async function signUp(page: Page, name: string, email: string) {
  await page.goto("/sign-up");
  await page.getByLabel("Your name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/console\/profile/);
}

async function completeProfile(page: Page, options: { country: string; hiring?: boolean; services?: boolean }) {
  if (options.services) await page.getByLabel(/I offer services/).check();
  if (options.hiring) await page.getByLabel(/I'm hiring/).check();
  await page.getByLabel("Country").selectOption({ label: options.country });
  await page.getByLabel("Time zone").selectOption("Europe/Istanbul");
  await page.getByRole("button", { name: "Save and continue" }).click();
  await expect(page).toHaveURL(/\/console\?welcome=1/);
}

async function fillProject(page: Page, title: string) {
  await page.goto("/console/projects/new");
  await page.getByLabel("Project title").fill(title);
  await page.getByLabel("Category").selectOption("design");
  await page
    .getByLabel("The brief")
    .fill("Redesign a five page marketing site with a responsive layout and a refreshed identity.");
  await page.getByLabel("Budget from (USD)").fill("800");
  await page.getByLabel("Budget to (USD)").fill("1500");
  await page.getByLabel("Skills needed").fill("Figma, Webflow");
}

test("signed-out visitors are sent to sign in, then back", async ({ page }) => {
  await page.goto("/console");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fconsole/);
  await expect(page.getByRole("heading", { name: "Sign in to Stelink" })).toBeVisible();
});

test("the landing page states the product status honestly", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Get paid.");
  await expect(page.getByText("USDC payments on Stellar testnet")).toBeVisible();
  await expect(page.getByText("Not affiliated with or endorsed by the Stellar Development Foundation")).toBeVisible();
});

test("a client posts a project and a provider discovers it", async ({ browser }) => {
  const title = `Marketing site redesign ${run}`;
  const draftTitle = `Private draft ${run}`;

  // --- Client: account, profile, validation, publish, draft ---
  const clientContext = await browser.newContext();
  const client = await clientContext.newPage();
  await signUp(client, "Acme Studio", `client-${run}@example.com`);

  // Submitting an empty profile shows every problem in plain language.
  await client.getByRole("button", { name: "Save and continue" }).click();
  await expect(client.getByText("Choose a country.")).toBeVisible();
  await expect(client.getByText(/Choose at least one/)).toBeVisible();
  await completeProfile(client, { country: "Türkiye", hiring: true });
  await expect(client.getByText("Welcome, Acme Studio.")).toBeVisible();

  // An inverted budget is rejected and the typed values survive.
  await fillProject(client, title);
  await client.getByLabel("Budget to (USD)").fill("100");
  await client.getByRole("button", { name: "Publish project" }).click();
  await expect(client.getByText("Maximum budget must be at least the minimum.")).toBeVisible();
  await expect(client.getByLabel("Project title")).toHaveValue(title);
  await client.getByLabel("Budget to (USD)").fill("1500");
  await client.getByRole("button", { name: "Publish project" }).click();
  await expect(client).toHaveURL(/mode=hire&p=/);
  await expect(client.getByRole("heading", { name: title })).toBeVisible();
  const projectId = new URL(client.url()).searchParams.get("p");
  expect(projectId).toMatch(/^[0-9a-f-]{36}$/);

  await fillProject(client, draftTitle);
  await client.getByRole("button", { name: "Save as draft" }).click();
  await expect(client.getByText("Drafts are visible only to you.")).toBeVisible();
  const draftId = new URL(client.url()).searchParams.get("p");

  // --- Provider: separate account sees only the published project ---
  const providerContext = await browser.newContext();
  const provider = await providerContext.newPage();
  await signUp(provider, "Dana Reyes", `provider-${run}@example.com`);
  await completeProfile(provider, { country: "Brazil", services: true });

  await provider.goto(`/console?q=${encodeURIComponent(String(run))}`);
  await expect(provider.getByRole("link", { name: new RegExp(title) })).toBeVisible();
  await expect(provider.getByText(draftTitle)).toHaveCount(0);

  await provider.getByRole("link", { name: new RegExp(title) }).click();
  await expect(provider.getByRole("heading", { name: title })).toBeVisible();
  await expect(provider.getByText("$800 – $1,500").first()).toBeVisible();
  await expect(provider.getByText(/Türkiye · remote OK/)).toBeVisible();
  // No owner controls for someone else's project.
  await expect(provider.getByRole("button", { name: "Close project" })).toHaveCount(0);
  await expect(provider.getByRole("link", { name: "Edit", exact: true })).toHaveCount(0);

  // Direct URLs do not bypass ownership.
  // (The console streams, so the status is already sent; assert on what is shown.)
  await provider.goto(`/console/projects/${projectId}/edit`);
  await expect(provider.getByRole("heading", { name: "This page is not here" })).toBeVisible();
  await expect(provider.getByLabel("Project title")).toHaveCount(0);
  const draftResponse = await provider.goto(`/projects/${draftId}`);
  expect(draftResponse?.status()).toBe(404);
  await provider.goto(`/console?p=${draftId}`);
  await expect(provider.getByText("That project is not available")).toBeVisible();

  // A search with no matches explains itself.
  await provider.goto("/console?q=nothing-matches-this-query");
  await expect(provider.getByText("Nothing matches those filters")).toBeVisible();

  // --- Public page works signed out; drafts stay hidden ---
  const guestContext = await browser.newContext();
  const guest = await guestContext.newPage();
  await guest.goto(`/projects/${projectId}`);
  await expect(guest.getByRole("heading", { level: 1, name: title })).toBeVisible();
  expect((await guest.goto(`/projects/${draftId}`))?.status()).toBe(404);

  // --- Client closes the project; it leaves discovery ---
  await client.goto(`/console?mode=hire&p=${projectId}`);
  await client.getByRole("button", { name: "Close project" }).click();
  await expect(client.getByText(/This project is closed/)).toBeVisible();
  await provider.goto(`/console?q=${encodeURIComponent(String(run))}`);
  await expect(provider.getByRole("link", { name: new RegExp(title) })).toHaveCount(0);

  // --- Sign out ends the session ---
  await client.getByRole("button", { name: "Sign out" }).click();
  await expect(client).toHaveURL(/\/$/);
  await client.goto("/console");
  await expect(client).toHaveURL(/\/sign-in/);

  // --- Signing back in works, and a wrong password does not ---
  await client.getByLabel("Email").fill(`client-${run}@example.com`);
  await client.getByLabel("Password").fill("definitely the wrong one");
  await client.getByRole("button", { name: "Sign in" }).click();
  await expect(client.getByText("Email or password is incorrect.")).toBeVisible();
  await client.getByLabel("Password").fill(PASSWORD);
  await client.getByRole("button", { name: "Sign in" }).click();
  await expect(client).toHaveURL(/\/console$/);

  await Promise.all([clientContext.close(), providerContext.close(), guestContext.close()]);
});
