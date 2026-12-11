import { expect, test } from "@playwright/test";

// Offline checks for passkey wallets. The full on-chain run (create a wallet,
// verify it, get test USDC, pay an agreement) needs the Stellar testnet and is
// in apps/web/scripts/live-passkey-check.mjs.

test("the passkey relay refuses anonymous and malformed requests", async ({ request }) => {
  const anonymous = await request.post("/api/passkey/relay", { data: { func: "AAAA", auth: ["AAAA"] } });
  expect(anonymous.status()).toBe(401);
  expect(await anonymous.json()).toMatchObject({ success: false });

  const foreign = await request.post("/api/passkey/relay", {
    data: { func: "AAAA", auth: ["AAAA"] },
    headers: { origin: "https://evil.example" },
  });
  expect(foreign.status()).toBe(403);
});

test("the wallet menu offers a passkey wallet first", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Enter demo" }).click();
  await expect(page).toHaveURL(/\/console/);
  await page.getByRole("button", { name: /Connect testnet wallet/ }).first().click();
  const menu = page.getByRole("dialog", { name: "Testnet wallet" });
  await expect(menu.getByRole("button", { name: "Create a passkey wallet" })).toBeVisible();
  await expect(menu.getByRole("button", { name: "I already have one" })).toBeVisible();
  await expect(menu.getByText(/No extension, no seed phrase, no XLM/)).toBeVisible();
  await expect(menu.getByRole("button", { name: /Use a demo wallet/ })).toBeVisible();
});

test("a signed-in visitor still cannot get a non-wallet call sponsored", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Enter demo" }).click();
  await expect(page).toHaveURL(/\/console/);
  const response = await page.request.post("/api/passkey/relay", { data: { xdr: "AAAA" } });
  expect([400, 403, 503]).toContain(response.status());
  expect(await response.json()).toMatchObject({ success: false });
});
