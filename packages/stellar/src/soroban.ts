import {
  Account,
  Address,
  BASE_FEE,
  Contract,
  Keypair,
  rpc,
  scValToNative,
  TransactionBuilder,
  xdr,
} from "@stellar/stellar-sdk";
import { REFLECTOR, TESTNET } from "./config";

// Soroban reads (Reflector oracles, the agreement registry) and the one write
// Stelink makes itself: recording an agreement fingerprint. No funds move here.

export function createRpc(url = TESTNET.rpcUrl): rpc.Server {
  return new rpc.Server(url);
}

/** A read needs a source account only to build the simulation; it is never signed or sent. */
const READER = new Account(Keypair.random().publicKey(), "0");

async function simulateRead(server: rpc.Server, contractId: string, method: string, args: xdr.ScVal[]): Promise<unknown> {
  const tx = new TransactionBuilder(READER, { fee: BASE_FEE, networkPassphrase: TESTNET.passphrase })
    .addOperation(new Contract(contractId).call(method, ...args))
    .setTimeout(30)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(`${method} failed: ${sim.error.slice(0, 200)}`);
  if (!sim.result) throw new Error(`${method} returned nothing`);
  return scValToNative(sim.result.retval);
}

// ---------- Reflector ----------

export type OraclePrice = {
  /** Symbol quoted, e.g. "XLM" or "MXN". */
  symbol: string;
  /** USD per one unit, as a decimal string. */
  usd: string;
  /** Oracle record time. */
  at: Date;
  feed: "markets" | "fx";
};

const REFLECTOR_DECIMALS = 14;
const otherAsset = (symbol: string) => xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Other"), xdr.ScVal.scvSymbol(symbol)]);

/** Formats a fixed-point integer with `decimals` places, trimming to 8 significant decimals. */
export function fixedToDecimal(value: bigint, decimals = REFLECTOR_DECIMALS): string {
  const negative = value < 0n;
  const digits = (negative ? -value : value).toString().padStart(decimals + 1, "0");
  const whole = digits.slice(0, -decimals);
  const fraction = digits.slice(-decimals).slice(0, 8).replace(/0+$/, "");
  return `${negative ? "-" : ""}${whole}${fraction ? `.${fraction}` : ""}`;
}

/** Latest USD price for a symbol from a Reflector feed, or null when the feed has none. */
export async function reflectorPrice(server: rpc.Server, feed: "markets" | "fx", symbol: string): Promise<OraclePrice | null> {
  const value = (await simulateRead(server, REFLECTOR[feed], "lastprice", [otherAsset(symbol)])) as
    | { price: bigint; timestamp: bigint }
    | null
    | undefined;
  if (!value || typeof value.price !== "bigint" || value.price <= 0n) return null;
  return { symbol, usd: fixedToDecimal(value.price), at: new Date(Number(value.timestamp) * 1000), feed };
}

// ---------- Agreement registry ----------

export type RegistryRecord = { termsHash: string; recordedAt: Date; ledger: number };

const bytes32 = (hex: string) => {
  if (!/^[0-9a-f]{64}$/.test(hex)) throw new Error("expected 32 bytes of lowercase hex");
  return xdr.ScVal.scvBytes(Buffer.from(hex, "hex"));
};

export async function readRecord(server: rpc.Server, contractId: string, recorder: string, agreementIdHex: string): Promise<RegistryRecord | null> {
  const value = (await simulateRead(server, contractId, "get", [new Address(recorder).toScVal(), bytes32(agreementIdHex)])) as
    | { terms_hash: Buffer; recorded_at: bigint; ledger: number }
    | null
    | undefined;
  if (!value) return null;
  return {
    termsHash: Buffer.from(value.terms_hash).toString("hex"),
    recordedAt: new Date(Number(value.recorded_at) * 1000),
    ledger: Number(value.ledger),
  };
}

export type RecordOutcome = { txHash: string; ledger: number };

/**
 * Writes a fingerprint to the registry, signed by `recorder`. Waits for the
 * ledger to accept it. Throws `AlreadyRecorded` (contract error #1) as an
 * Error whose message contains "Error(Contract, #1)".
 */
export async function writeRecord(
  server: rpc.Server,
  contractId: string,
  recorder: Keypair,
  agreementIdHex: string,
  termsHashHex: string,
  timeoutMs = 45_000,
): Promise<RecordOutcome> {
  const account = await server.getAccount(recorder.publicKey());
  const tx = new TransactionBuilder(account, { fee: "1000000", networkPassphrase: TESTNET.passphrase })
    .addOperation(new Contract(contractId).call("record", new Address(recorder.publicKey()).toScVal(), bytes32(agreementIdHex), bytes32(termsHashHex)))
    .setTimeout(60)
    .build();
  const prepared = await server.prepareTransaction(tx);
  prepared.sign(recorder);
  const sent = await server.sendTransaction(prepared);
  if (sent.status === "ERROR") throw new Error(`registry write rejected: ${sent.errorResult ? sent.errorResult.toXDR("base64") : "unknown"}`);
  const started = Date.now();
  for (;;) {
    const result = await server.getTransaction(sent.hash);
    if (result.status === rpc.Api.GetTransactionStatus.SUCCESS) return { txHash: sent.hash, ledger: result.ledger };
    if (result.status === rpc.Api.GetTransactionStatus.FAILED) throw new Error(`registry write failed in ledger ${result.ledger}`);
    if (Date.now() - started > timeoutMs) throw new Error("registry write not confirmed in time");
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
}


export { Keypair } from "@stellar/stellar-sdk";
