import { createHash } from "node:crypto";
import { schema, type DbHandle } from "@stelink/db";
import { createTestDb } from "@stelink/db/testing";
import { profileSchema, projectSchema, proposalSchema } from "@stelink/shared";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { acceptProposal, confirmAgreement, submitProposal } from "./deals";
import { currencyForCountry, localValue, marketCheck, type OracleGateway } from "./oracle";
import { saveProfile } from "./profiles";
import { createProject } from "./projects";
import {
  agreementKey,
  canonicalTerms,
  checkAgreementRecord,
  listRecordedAgreements,
  recordAgreement,
  recordAgreementFor,
  termsFingerprint,
  type RegistryGateway,
} from "./registry";

let handle: DbHandle;
const CLIENT = "client-reg";
const PROVIDER = "provider-reg";
const OUTSIDER = "outsider-reg";

/** An in-memory stand-in for the Soroban contract with the same write-once rule. */
function fakeRegistry(recorder: string | null = "GRECORDER") {
  const store = new Map<string, { termsHash: string; recordedAt: Date; ledger: number }>();
  let ledger = 100;
  let failNext: string | null = null;
  let loseAnswer = false;
  const gateway: RegistryGateway = {
    recorder,
    contractId: "CREGISTRY",
    async write(key, hash) {
      if (failNext) {
        const message = failNext;
        failNext = null;
        throw new Error(message);
      }
      const id = `${recorder}:${key}`;
      if (store.has(id)) throw new Error("HostError: Error(Contract, #1)");
      store.set(id, { termsHash: hash, recordedAt: new Date(), ledger: ++ledger });
      if (loseAnswer) {
        loseAnswer = false;
        throw new Error("registry write not confirmed in time");
      }
      return { txHash: `tx${ledger}`, ledger };
    },
    async read(who, key) {
      return store.get(`${who}:${key}`) ?? null;
    },
  };
  return {
    gateway,
    store,
    failOnce: (message: string) => (failNext = message),
    loseNextAnswer: () => (loseAnswer = true),
  };
}

async function activeAgreement(n: number) {
  const project = await createProject(
    handle.db,
    CLIENT,
    projectSchema.parse({
      title: `Registry test ${n}`,
      description: "A small job used to test agreement records on Stellar.",
      category: "development",
      budgetMin: "100",
      budgetMax: "200",
      deadline: "",
      skills: "TypeScript",
      remoteOk: "on",
    }),
    { publish: true },
  );
  const proposal = await submitProposal(
    handle.db,
    { id: PROVIDER, isGuest: false },
    project.id,
    proposalSchema.parse({ amount: "150", durationDays: "5", message: "I can do this in five days with tests and a short handover." }),
  );
  const agreement = await acceptProposal(handle.db, CLIENT, proposal.id);
  return confirmAgreement(handle.db, PROVIDER, agreement.id);
}

beforeAll(async () => {
  handle = await createTestDb();
  for (const [id, name, role] of [
    [CLIENT, "Client", "isClient"],
    [PROVIDER, "Provider", "isProvider"],
    [OUTSIDER, "Outsider", "isProvider"],
  ] as const) {
    await handle.db.insert(schema.user).values({ id, name, email: `${id}@example.com` });
    await saveProfile(
      handle.db,
      id,
      profileSchema.parse({
        displayName: name,
        headline: "",
        bio: "",
        country: "MX",
        timezone: "America/Mexico_City",
        languages: "English",
        skills: "TypeScript",
        cityId: "3530597",
        [role]: "on",
      }),
    );
  }
});
afterAll(async () => {
  await handle.close();
});

describe("agreement fingerprint", () => {
  it("is the SHA-256 of a fixed, readable text of the terms", async () => {
    const agreement = await activeAgreement(1);
    const text = canonicalTerms(agreement);
    expect(text.split("\n")[0]).toBe("stelink-agreement/v1");
    expect(text).toContain("amount: 150.00 USDC");
    expect(text).toContain(`scope_sha256: ${createHash("sha256").update(agreement.scope).digest("hex")}`);
    expect(termsFingerprint(agreement)).toBe(createHash("sha256").update(text).digest("hex"));
    expect(agreementKey(agreement.id)).toMatch(/^[0-9a-f]{64}$/);
  });

  it("changes when any term changes", async () => {
    const agreement = await activeAgreement(2);
    const original = termsFingerprint(agreement);
    expect(termsFingerprint({ ...agreement, amountMinor: agreement.amountMinor + 1 })).not.toBe(original);
    expect(termsFingerprint({ ...agreement, scope: `${agreement.scope} ` })).not.toBe(original);
    expect(termsFingerprint({ ...agreement, durationDays: agreement.durationDays + 1 })).not.toBe(original);
  });

  it("includes the kickoff only when one was agreed, so older fingerprints still match", async () => {
    const agreement = await activeAgreement(3);
    expect(agreement.kickoffAt).toBeNull();
    expect(canonicalTerms(agreement)).not.toContain("kickoff_at");
    const kickoffAt = new Date("2027-01-05T07:00:00.000Z");
    const withKickoff = { ...agreement, kickoffAt };
    expect(canonicalTerms(withKickoff)).toContain("kickoff_at: 2027-01-05T07:00:00.000Z");
    expect(termsFingerprint(withKickoff)).not.toBe(termsFingerprint(agreement));
    expect(termsFingerprint({ ...agreement, kickoffAt: new Date(kickoffAt.getTime() + 60_000) })).not.toBe(termsFingerprint(withKickoff));
  });
});

describe("recording on Stellar", () => {
  it("records an active agreement once and verifies it against the ledger", async () => {
    const registry = fakeRegistry();
    const agreement = await activeAgreement(3);
    const recorded = await recordAgreement(handle.db, registry.gateway, agreement.id);
    expect(recorded.registryTxHash).toMatch(/^tx\d+$/);
    expect(recorded.termsHash).toBe(termsFingerprint(agreement));
    expect(recorded.registryRecorder).toBe("GRECORDER");
    expect(recorded.registryError).toBeNull();

    // A second call does not write again.
    const again = await recordAgreement(handle.db, registry.gateway, agreement.id);
    expect(again.registryTxHash).toBe(recorded.registryTxHash);
    expect(registry.store.size).toBe(1);

    const check = await checkAgreementRecord(handle.db, registry.gateway, CLIENT, agreement.id);
    expect(check).toMatchObject({ state: "matches", termsHash: recorded.termsHash });
  });

  it("notices when the stored terms no longer match the ledger", async () => {
    const registry = fakeRegistry();
    const agreement = await activeAgreement(4);
    await recordAgreement(handle.db, registry.gateway, agreement.id);
    await handle.db.update(schema.agreements).set({ scope: "Something else entirely, edited after the fact." }).where(eq(schema.agreements.id, agreement.id));
    const check = await checkAgreementRecord(handle.db, registry.gateway, PROVIDER, agreement.id);
    expect(check.state).toBe("mismatch");
  });

  it("keeps the error and lets a party retry after a network failure", async () => {
    const registry = fakeRegistry();
    const agreement = await activeAgreement(5);
    registry.failOnce("socket hang up");
    const failed = await recordAgreement(handle.db, registry.gateway, agreement.id);
    expect(failed.registryTxHash).toBeNull();
    expect(failed.registryError).toBe("socket hang up");
    const retried = await recordAgreementFor(handle.db, registry.gateway, CLIENT, agreement.id);
    expect(retried.registryTxHash).toBeTruthy();
    expect(retried.registryError).toBeNull();
  });

  it("accepts a write whose answer was lost, but only if the ledger agrees", async () => {
    const registry = fakeRegistry();
    const agreement = await activeAgreement(6);
    registry.loseNextAnswer();
    const first = await recordAgreement(handle.db, registry.gateway, agreement.id);
    expect(first.registryTxHash).toBeNull();
    const second = await recordAgreement(handle.db, registry.gateway, agreement.id);
    expect(second.registryTxHash).toBe("recorded-earlier");
    expect(second.registryError).toBeNull();
  });

  it("refuses to adopt a different fingerprint already on the ledger", async () => {
    const registry = fakeRegistry();
    const agreement = await activeAgreement(7);
    registry.store.set(`GRECORDER:${agreementKey(agreement.id)}`, { termsHash: "f".repeat(64), recordedAt: new Date(), ledger: 1 });
    const row = await recordAgreement(handle.db, registry.gateway, agreement.id);
    expect(row.registryTxHash).toBeNull();
    expect(row.registryError).toMatch(/different fingerprint/);
  });

  it("only fingerprints when recording is not set up, and hides records from outsiders", async () => {
    const registry = fakeRegistry(null);
    const agreement = await activeAgreement(8);
    const row = await recordAgreement(handle.db, registry.gateway, agreement.id);
    expect(row.termsHash).toBe(termsFingerprint(agreement));
    expect(row.registryError).toBe("not_configured");
    await expect(recordAgreementFor(handle.db, registry.gateway, OUTSIDER, agreement.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(checkAgreementRecord(handle.db, registry.gateway, OUTSIDER, agreement.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("lists only hashes and transactions publicly", async () => {
    const rows = await listRecordedAgreements(handle.db);
    expect(rows.length).toBeGreaterThan(0);
    expect(Object.keys(rows[0] ?? {}).sort()).toEqual(["contract", "ledger", "recordedAt", "termsHash", "txHash"]);
  });
});

describe("oracle helpers", () => {
  const oracle: OracleGateway = {
    market: async (symbol) => (symbol === "XLM" ? { usd: 0.1, at: new Date("2026-12-04T19:25:00Z") } : symbol === "USDC" ? { usd: 1, at: new Date("2026-12-04T19:20:00Z") } : null),
    fx: async (currency) => (currency === "MXN" ? { usd: 0.05, at: new Date("2026-12-04T19:25:00Z") } : null),
  };

  it("maps countries to the currencies Reflector publishes", () => {
    expect(currencyForCountry("mx")).toBe("MXN");
    expect(currencyForCountry("DE")).toBe("EUR");
    expect(currencyForCountry("TR")).toBeNull();
    expect(currencyForCountry(null)).toBeNull();
  });

  it("converts USD to the viewer's currency", async () => {
    expect(await localValue(oracle, 150, "MX")).toMatchObject({ currency: "MXN", amount: 3000 });
    expect(await localValue(oracle, 150, "TR")).toBeNull();
    expect(await localValue({ ...oracle, fx: async () => { throw new Error("rpc down"); } }, 150, "MX")).toBeNull();
  });

  it("reports how much more a path payment may spend than it delivers", async () => {
    const check = await marketCheck(oracle, 100, 1100);
    expect(check).toMatchObject({ receivedUsd: 100, maxSpendUsd: 110, xlmUsd: 0.1 });
    expect(check?.premiumPct).toBeCloseTo(10);
    expect((await marketCheck(oracle, 100, null))?.premiumPct).toBeNull();
    expect(await marketCheck({ ...oracle, market: async () => null }, 100, 1100)).toBeNull();
  });
});
