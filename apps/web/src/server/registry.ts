import "server-only";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DEFAULT_REGISTRY_CONTRACT, TESTNET } from "@stelink/stellar/config";
import { createRpc, Keypair, readRecord, writeRecord } from "@stelink/stellar";
import { dataDir } from "./env";
import type { RegistryGateway } from "./domain/registry";

// The account Stelink uses to write agreement fingerprints. It is a testnet
// account holding only Friendbot XLM for fees; it can write records but owns
// no user funds. Set STELINK_REGISTRY_SECRET to use a fixed one, or let the
// server create one in its data directory. STELINK_REGISTRY=off disables it.

const state = globalThis as typeof globalThis & { __stelinkRegistry?: RegistryGateway; __stelinkRecorderFunded?: Promise<void> };

function recorderKey(): Keypair | null {
  if (process.env.STELINK_REGISTRY === "off") return null;
  const fromEnv = process.env.STELINK_REGISTRY_SECRET;
  if (fromEnv) {
    try {
      return Keypair.fromSecret(fromEnv);
    } catch {
      console.error("STELINK_REGISTRY_SECRET is not a valid Stellar secret key; recording is off.");
      return null;
    }
  }
  const file = path.join(dataDir(), "registry-recorder.key");
  if (existsSync(file)) return Keypair.fromSecret(readFileSync(file, "utf8").trim());
  const created = Keypair.random();
  writeFileSync(file, created.secret(), { mode: 0o600 });
  return created;
}

/** Makes sure the recorder exists on testnet, asking Friendbot once if it does not. */
async function ensureFunded(server: ReturnType<typeof createRpc>, publicKey: string): Promise<void> {
  try {
    await server.getAccount(publicKey);
  } catch {
    const response = await fetch(`${TESTNET.friendbotUrl}?addr=${publicKey}`);
    if (!response.ok && response.status !== 400) throw new Error(`Friendbot could not fund the recorder (${response.status}).`);
  }
}

export function getRegistry(): RegistryGateway {
  if (!state.__stelinkRegistry) {
    const server = createRpc();
    const key = recorderKey();
    const contractId = process.env.STELINK_REGISTRY_CONTRACT || DEFAULT_REGISTRY_CONTRACT;
    state.__stelinkRegistry = {
      recorder: key && contractId ? key.publicKey() : null,
      contractId,
      async write(agreementKeyHex, termsHashHex) {
        if (!key) throw new Error("not_configured");
        state.__stelinkRecorderFunded ??= ensureFunded(server, key.publicKey()).catch((error) => {
          state.__stelinkRecorderFunded = undefined;
          throw error;
        });
        await state.__stelinkRecorderFunded;
        return writeRecord(server, contractId, key, agreementKeyHex, termsHashHex);
      },
      read: (recorder, agreementKeyHex) => readRecord(server, contractId, recorder, agreementKeyHex),
    };
  }
  return state.__stelinkRegistry;
}
