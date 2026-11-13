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
  await expect(page.getByText(/not affiliated with, sponsored or endorsed by the Stellar Development Foundation/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Enter demo" })).toBeVisible();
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
  await expect(client).toHaveURL(/\/console\/projects\/[0-9a-f-]{36}$/);
  await expect(client.getByRole("heading", { name: title })).toBeVisible();
  const projectId = new URL(client.url()).pathname.split("/").pop();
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
  await client.goto(`/console/projects/${projectId}`);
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

test("a guest walks the demo up to the payment step without signing up", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Enter demo" }).click();
  await expect(page).toHaveURL(/\/console\?welcome=demo/);
  await expect(page.getByText("Stellar Testnet").first()).toBeVisible();
  await expect(page.getByRole("link", { name: /Friendbot/ })).toBeVisible();

  // A plain sentence flies the globe to the city and lists what is near it, without leaving the page.
  const before = page.url();
  await page.getByLabel("Describe what you are looking for").fill("I'm a developer in Los Angeles looking for work");
  await page.getByLabel("Describe what you are looking for").press("Enter");
  await expect(page.getByText(/open development projects within 600 km of Los Angeles/)).toBeVisible();
  await expect(page.getByRole("list", { name: "Search results" }).getByRole("listitem").first()).toBeVisible();
  expect(page.url()).toBe(before);
  await page.getByRole("button", { name: /React Native developer/ }).click();
  await expect(page.getByRole("link", { name: /Open brief and send a proposal/ })).toBeVisible();
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(page.getByRole("list", { name: "Search results" })).toHaveCount(0);

  // The search box in the left rail drives the same search.
  await page.getByLabel("Search work or providers").fill("design jobs near Istanbul");
  await page.getByLabel("Search work or providers").press("Enter");
  await expect(page.getByText(/within 600 km of Istanbul/)).toBeVisible();
  await page.getByRole("button", { name: "Clear search" }).click();

  // A brief can be posted from one typed sentence.
  await page.getByLabel("Describe what you need").fill("I need a React developer to add online ordering to my bakery website.");
  await page.getByLabel("Budget in US dollars").fill("90");
  await page.getByRole("button", { name: "Post brief" }).click();
  await expect(page).toHaveURL(/\/console\/projects\//);
  await expect(page.getByRole("heading", { name: /React developer to add online ordering/ })).toBeVisible();
  await page.goto("/console");

  // The wallet can be connected from the top bar; this test stops before anything touches the network.
  await page.getByRole("button", { name: /Connect testnet wallet/ }).click();
  await expect(page.getByRole("dialog", { name: "Testnet wallet" }).getByRole("button", { name: "Connect Freighter" })).toBeVisible();
  await page.keyboard.press("Escape");

  // The sample project is private to the guest and demo providers answer it.
  await page.getByRole("button", { name: "Post a sample project" }).click();
  await expect(page).toHaveURL(/\/console\/projects\//);
  await expect(page.getByText(/only you can see this/i)).toBeVisible();
  await page.getByRole("button", { name: "Accept and create agreement" }).first().click();
  await expect(page.getByText(/Provider accepted/)).toBeVisible();

  // Payment needs a wallet and a human signature; nothing is sent by this test.
  await expect(page.getByRole("button", { name: "Use a demo wallet" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Connect Freighter" })).toBeVisible();

  // The sandbox project is not public.
  const projectUrl = new URL(page.url());
  const id = projectUrl.pathname.split("/").pop();
  const other = await page.context().browser()!.newContext();
  const stranger = await other.newPage();
  expect((await stranger.goto(`/projects/${id}`))?.status()).toBe(404);
  await other.close();
});

test("two people agree on a deal and the client reaches the payment step", async ({ browser }) => {
  const title = `Brand refresh ${run}`;
  const clientContext = await browser.newContext();
  const client = await clientContext.newPage();
  await signUp(client, "Harbor Cafe", `deal-client-${run}@example.com`);
  await completeProfile(client, { country: "Türkiye", hiring: true });
  await fillProject(client, title);
  await client.getByRole("button", { name: "Publish project" }).click();
  await expect(client).toHaveURL(/\/console\/projects\/[0-9a-f-]{36}$/);
  const workspace = new URL(client.url()).pathname;

  const providerContext = await browser.newContext();
  const provider = await providerContext.newPage();
  await signUp(provider, "Mina Park", `deal-provider-${run}@example.com`);
  await completeProfile(provider, { country: "Brazil", services: true });
  await provider.goto(workspace);
  await provider.getByLabel("Your price (USD)").fill("900");
  await provider.getByLabel("Days to deliver").fill("10");
  await provider.getByLabel("How you would do it").fill("Two rounds of concepts, then the final files and a short style guide.");
  await provider.getByRole("button", { name: "Send proposal" }).click();
  await expect(provider).toHaveURL(/sent=1/);

  await client.goto(workspace);
  await expect(client.getByText("Mina Park").first()).toBeVisible();
  await client.getByRole("button", { name: "Accept and create agreement" }).click();
  await expect(client.getByText(/Client accepted/)).toBeVisible();
  // Nobody can pay until the provider has confirmed the same version.
  await expect(client.getByRole("button", { name: "Use a demo wallet" })).toHaveCount(0);

  await provider.goto(workspace);
  await provider.getByRole("button", { name: "Accept these terms" }).click();
  await expect(provider.getByText(/Provider accepted/)).toBeVisible();
  // Only the client pays; the provider is asked for a wallet to be paid to.
  await expect(provider.getByRole("button", { name: "Use a demo wallet" })).toHaveCount(0);
  await expect(provider.getByRole("link", { name: "Link a payout wallet" })).toBeVisible();

  // Without a proven payout wallet there is nowhere to send money, so paying stays closed.
  await client.goto(workspace);
  await expect(client.getByText(/Provider accepted/)).toBeVisible();
  await expect(client.getByText(/has not linked a wallet/)).toBeVisible();
  await expect(client.getByRole("button", { name: "Use a demo wallet" })).toHaveCount(0);
  await Promise.all([clientContext.close(), providerContext.close()]);
});

test("the public ledger page loads and explains itself", async ({ page }) => {
  await page.goto("/ledger");
  await expect(page.getByRole("heading", { name: "Settled payments" })).toBeVisible();
  await expect(page.getByText(/test funds with\s+no real value/)).toBeVisible();
});
