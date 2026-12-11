// Live end-to-end check for passkey wallets on the Stellar testnet.
//
// It signs up a provider (demo wallet, USDC enabled) and a client who creates
// a passkey wallet with a virtual authenticator, verifies it, takes test USDC
// from the faucet and pays a 3.20 USDC agreement. Every step runs against the
// real testnet; nothing is mocked.
//
//   pnpm --filter @stelink/web start -p 3310        # in one terminal, wallet gate and registry on
//   STELINK_BASE=http://localhost:3310 node apps/web/scripts/live-passkey-check.mjs
import { chromium } from "@playwright/test";

const BASE = process.env.STELINK_BASE ?? "http://localhost:3000";
const PASSWORD = "stelink live passkey check";
const run = Date.now();
const log = (...args) => console.log(new Date().toISOString().slice(11, 19), ...args);

async function signUp(page, name, email) {
  await page.goto(`${BASE}/sign-up`);
  await page.getByLabel("Your name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL(/\/console\/profile/);
}

async function profile(page, { services, hiring, headline, skills }) {
  if (services) await page.getByLabel(/I offer services/).check();
  if (hiring) await page.getByLabel(/I'm hiring/).check();
  await page.getByLabel("Headline").fill(headline);
  await page.getByLabel("Country").selectOption({ label: "Türkiye" });
  await page.getByLabel("Time zone").selectOption("Europe/Istanbul");
  await page.getByLabel("Languages").fill("Turkish, English");
  await page.getByRole("textbox", { name: "Skills" }).fill(skills);
  await page.getByRole("button", { name: "Save and continue" }).click();
  await page.waitForURL(/\/console\?welcome=1/);
}

async function withPasskey(browser) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });
  return page;
}

const browser = await chromium.launch();
try {
  // Provider: demo wallet with USDC enabled, so it can be paid.
  const provider = await (await browser.newContext()).newPage();
  await signUp(provider, "Daniel Moreau", `live-provider-${run}@example.com`);
  await profile(provider, { services: true, headline: "Pastry chef", skills: "Pastry, Baking" });
  await provider.getByRole("button", { name: /Connect testnet wallet/ }).first().click();
  await provider.getByRole("button", { name: /Use a demo wallet/ }).click();
  await provider.getByRole("button", { name: /Get test XLM from Friendbot/ }).click();
  await provider.getByText("Ownership proven by signature").waitFor({ timeout: 90_000 });
  await provider.goto(`${BASE}/console/profile#payout`);
  await provider.getByRole("button", { name: "Enable USDC on this wallet" }).click();
  await provider.getByText("USDC is enabled").waitFor({ timeout: 90_000 });
  log("provider ready");

  // Client: passkey wallet, verified, funded from the faucet.
  const client = await withPasskey(browser);
  await signUp(client, "Golden Crust Bakery", `live-client-${run}@example.com`);
  await profile(client, { hiring: true, headline: "Neighbourhood bakery", skills: "Baking" });
  await client.getByRole("button", { name: /Connect testnet wallet/ }).first().click();
  let started = Date.now();
  await client.getByRole("button", { name: "Create a passkey wallet" }).click();
  await client.getByText("Ownership proven by your passkey").waitFor({ timeout: 120_000 });
  log(`passkey wallet deployed and verified in ${(Date.now() - started) / 1000}s`);
  started = Date.now();
  await client.getByRole("button", { name: "Get 25 test USDC" }).click();
  await client.locator(".wallet-balances dd", { hasText: "25" }).waitFor({ timeout: 120_000 });
  log(`faucet in ${(Date.now() - started) / 1000}s, wallet ${(await client.locator(".wallet-key").innerText()).trim()}`);
  await client.keyboard.press("Escape");

  // A small job, a proposal, an agreement recorded on Soroban.
  await client.goto(`${BASE}/console/projects/new`);
  await client.getByLabel("Project title").fill("Taste-test our new simit recipe");
  await client.getByLabel("Category").selectOption("other");
  await client.getByLabel("The brief").fill("Bake one small batch with our recipe card and send short notes on crust, sesame and salt.");
  await client.getByLabel("Budget from (USD)").fill("3");
  await client.getByLabel("Budget to (USD)").fill("5");
  await client.getByLabel("Skills needed").fill("Baking, Pastry");
  await client.getByRole("button", { name: "Publish project" }).click();
  await client.waitForURL(/\/console\/projects\/[0-9a-f-]{36}$/);
  const project = client.url();
  await provider.goto(project);
  await provider.getByLabel("Your price (USD)").fill("3.20");
  await provider.getByLabel("Days to deliver").fill("1");
  await provider.getByLabel("How you would do it").fill("Pastry chef, 12 years. I can bake a test batch tomorrow.");
  await provider.getByRole("button", { name: "Send proposal" }).click();
  await provider.waitForURL(/sent=1/);
  await client.goto(project);
  await client.getByRole("button", { name: "Accept and create agreement" }).first().click();
  await client.getByText("Waiting for the provider to accept").waitFor({ timeout: 30_000 });
  await provider.goto(project);
  await provider.getByRole("button", { name: "Accept these terms" }).click();
  await provider.getByText(/Terms recorded on Stellar/).waitFor({ timeout: 120_000 });
  log("agreement recorded on Soroban");

  // Pay with the passkey; the fee is sponsored.
  await client.goto(project);
  await client.getByRole("button", { name: "Review payment" }).click();
  started = Date.now();
  await client.getByRole("button", { name: "Approve with passkey" }).click();
  await client.getByText(/Paid · confirmed on the ledger/).waitFor({ timeout: 180_000 });
  log(`paid in ${(Date.now() - started) / 1000}s`);
  log((await client.locator(".pay-receipt").innerText()).replace(/\s+/g, " "));
} finally {
  await browser.close();
}
