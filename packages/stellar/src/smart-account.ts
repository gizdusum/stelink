import {
  Account,
  Address,
  Asset,
  hash,
  Keypair,
  nativeToScVal,
  Operation,
  rpc,
  StrKey,
  Transaction,
  TransactionBuilder,
  xdr,
} from "@stellar/stellar-sdk";
import { TESTNET, type StellarNetwork } from "./config";

// Passkey smart wallets (OpenZeppelin smart accounts driven by Stellar's Smart
// Account Kit). Stelink never holds a key that controls these wallets: each
// wallet's only signer is the user's passkey. What Stelink does hold is a
// testnet "sponsor" account that pays network fees for two kinds of calls,
// and nothing else:
//   1. deploying a new wallet from the approved account code, and
//   2. a USDC transfer that exactly matches a payment Stelink prepared.
// The validation here is fail-closed and follows the shape checks of the
// Smart Account Kit relayer proxy (github.com/stellar/smart-account-kit,
// Apache-2.0), narrowed to what Stelink needs.

export const SMART_ACCOUNT = {
  /** stellar-accounts v0.8.0 account build, uploaded on testnet and mainnet. */
  accountWasmHash: "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1",
  /** WebAuthn (secp256r1) verifier contract on testnet. */
  webauthnVerifier: "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F",
  /** Most a single sponsored call may cost in resource fees (0.1 XLM). */
  maxResourceFeeStroops: 1_000_000n,
} as const;

/** The kit's public, sign-only deployer. It salts wallet addresses and never pays fees. */
export const SHARED_DEPLOYER = Keypair.fromRawEd25519Seed(hash(new TextEncoder().encode("openzeppelin-smart-account-kit"))).publicKey();

export class SmartAccountError extends Error {
  constructor(
    message: string,
    public readonly status: number = 400,
  ) {
    super(message);
    this.name = "SmartAccountError";
  }
}

export function isContractId(value: string): boolean {
  return StrKey.isValidContract(value);
}

/** The Stellar Asset Contract for the network's USDC. */
export function usdcContractId(network: StellarNetwork = TESTNET): string {
  return new Asset(network.usdc.code, network.usdc.issuer).contractId(network.passphrase);
}

const toHex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");
const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((byte, i) => byte === b[i]);

function contractIdOf(address: xdr.ScAddress, message: string): string {
  if (address.type !== "scAddressTypeContract") throw new SmartAccountError(message, 403);
  return Address.fromScAddress(address).toString();
}

function accountOrContractOf(address: xdr.ScAddress, message: string): string {
  if (address.type !== "scAddressTypeAccount" && address.type !== "scAddressTypeContract") throw new SmartAccountError(message, 403);
  return Address.fromScAddress(address).toString();
}

function credentialAddress(entry: xdr.SorobanAuthorizationEntry): xdr.SorobanAddressCredentials {
  // Protocol 30 simulation issues V2 address credentials; the kit may send V1. Both carry the same fields.
  const credentials = entry.credentials;
  if (credentials.type === "sorobanCredentialsAddress") return credentials.address;
  if (credentials.type === "sorobanCredentialsAddressV2") return credentials.addressV2;
  throw new SmartAccountError("Only address credentials are accepted.", 403);
}

export type FuncSubmission = { func: xdr.HostFunction; auth: xdr.SorobanAuthorizationEntry[] };

/** Parses the `{ func, auth }` body the Smart Account Kit posts to a relayer. */
export function parseFuncSubmission(body: unknown): FuncSubmission {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new SmartAccountError("Request body must be a JSON object.");
  const record = body as Record<string, unknown>;
  if (Object.keys(record).some((key) => key !== "func" && key !== "auth")) throw new SmartAccountError("Only 'func' and 'auth' are accepted.");
  const { func, auth } = record;
  if (typeof func !== "string" || !func || func.length > 20_000) throw new SmartAccountError("'func' must be base64 XDR.");
  if (!Array.isArray(auth) || auth.length === 0 || auth.length > 4 || !auth.every((a) => typeof a === "string" && a.length > 0 && a.length < 20_000)) {
    throw new SmartAccountError("'auth' must be a short list of base64 XDR entries.");
  }
  try {
    return {
      func: xdr.HostFunction.fromXdr(func, "base64"),
      auth: (auth as string[]).map((entry) => xdr.SorobanAuthorizationEntry.fromXdr(entry, "base64")),
    };
  } catch {
    throw new SmartAccountError("'func' or 'auth' is not valid XDR.");
  }
}

/**
 * Accepts only the deployment the kit builds for a new one-passkey wallet:
 * approved account code, the shared deployer as salt source, the salt bound
 * to the passkey's credential id, and the Stelink WebAuthn verifier.
 * Returns the address the wallet will have.
 */
export function checkWalletDeployment({ func, auth }: FuncSubmission, network: StellarNetwork = TESTNET): { contractId: string } {
  if (func.type !== "hostFunctionTypeCreateContractV2") throw new SmartAccountError("Only wallet deployments are accepted here.", 403);
  const deploy = func.createContractV2;
  if (deploy.executable.type !== "contractExecutableWasm" || toHex(deploy.executable.wasmHash.toBytes()) !== SMART_ACCOUNT.accountWasmHash) {
    throw new SmartAccountError("The wallet code is not the approved smart account build.", 403);
  }
  const preimage = deploy.contractIdPreimage;
  if (preimage.type !== "contractIdPreimageFromAddress") throw new SmartAccountError("Unexpected deployment preimage.", 403);
  const deployer = accountOrContractOf(preimage.fromAddress.address, "Unexpected deployer address.");
  if (deployer !== SHARED_DEPLOYER) throw new SmartAccountError("Unexpected deployer.", 403);

  const args = deploy.constructorArgs;
  if (args.length !== 2 || args[0]?.type !== "scvVec" || args[1]?.type !== "scvMap") throw new SmartAccountError("Unexpected wallet constructor.", 403);
  const signers = args[0].vec ?? [];
  const signer = signers.length === 1 && signers[0]?.type === "scvVec" ? (signers[0].vec ?? []) : [];
  if (
    signer.length !== 3 ||
    signer[0]?.type !== "scvSymbol" ||
    signer[0].sym.toString() !== "External" ||
    signer[1]?.type !== "scvAddress" ||
    signer[2]?.type !== "scvBytes"
  ) {
    throw new SmartAccountError("A new wallet must start with exactly one passkey signer.", 403);
  }
  if (contractIdOf(signer[1].address, "Unexpected verifier.") !== SMART_ACCOUNT.webauthnVerifier) {
    throw new SmartAccountError("The passkey verifier is not the approved one.", 403);
  }
  const keyData = signer[2].bytes.toBytes();
  if (keyData.length <= 65 || keyData[0] !== 0x04) throw new SmartAccountError("The passkey public key is malformed.", 403);
  if (!sameBytes(hash(Buffer.from(keyData.subarray(65))), preimage.fromAddress.salt.toBytes())) {
    throw new SmartAccountError("The wallet salt does not match the passkey.", 403);
  }
  if ((args[1].map ?? []).length !== 0) throw new SmartAccountError("New wallets may not install policies here.", 403);

  if (auth.length !== 1) throw new SmartAccountError("A deployment carries exactly one authorization.", 403);
  const [entry] = auth;
  if (!entry) throw new SmartAccountError("Missing authorization.", 403);
  const signerAddress = accountOrContractOf(credentialAddress(entry).address, "Unexpected authorizer.");
  const root = entry.rootInvocation;
  if (
    signerAddress !== deployer ||
    root.subInvocations.length !== 0 ||
    root.function.type !== "sorobanAuthorizedFunctionTypeCreateContractV2HostFn" ||
    !sameBytes(root.function.createContractV2HostFn.toXdr(), deploy.toXdr())
  ) {
    throw new SmartAccountError("The deployment authorization does not match the deployment.", 403);
  }
  const contractId = StrKey.encodeContract(
    hash(
      xdr.HashIdPreimage.envelopeTypeContractId(
        new xdr.HashIdPreimageContractId({ networkId: hash(Buffer.from(network.passphrase)), contractIdPreimage: preimage }),
      ).toXdr(),
    ),
  );
  return { contractId };
}

// ---------- Transfers authorized by a wallet ----------

/** The host function for `token.transfer(from, to, amount)`. */
export function transferFunc(token: string, from: string, to: string, amountStroops: bigint): xdr.HostFunction {
  if (amountStroops < 0n) throw new RangeError("negative amount");
  return xdr.HostFunction.hostFunctionTypeInvokeContract(
    new xdr.InvokeContractArgs({
      contractAddress: Address.fromString(token).toScAddress(),
      functionName: "transfer",
      args: [new Address(from).toScVal(), new Address(to).toScVal(), nativeToScVal(amountStroops, { type: "i128" })],
    }),
  );
}

/** A throwaway source for simulations; it is never signed or sent. */
const simulationSource = () => new Account(Keypair.random().publicKey(), "0");

function hostTx(source: Account, func: xdr.HostFunction, auth: xdr.SorobanAuthorizationEntry[], network: StellarNetwork, fee = "100"): Transaction {
  return new TransactionBuilder(source, { fee, networkPassphrase: network.passphrase })
    .addOperation(Operation.invokeHostFunction({ func, auth }))
    .setTimeout(120)
    .build();
}

export type UnsignedWalletCall = {
  /** base64 HostFunction */
  func: string;
  /** base64 SorobanAuthorizationEntry the wallet's passkey must sign */
  entry: string;
  /** Nonce the entry was issued with; a signed copy must keep it. */
  nonce: string;
  latestLedger: number;
};

/**
 * Simulates `func` to learn the authorization the wallet must give, and
 * returns it unsigned. The nonce comes from the simulation, so every entry
 * is single-use on the network.
 */
export async function requestWalletAuth(server: rpc.Server, wallet: string, func: xdr.HostFunction, network: StellarNetwork = TESTNET): Promise<UnsignedWalletCall> {
  const sim = await server.simulateTransaction(hostTx(simulationSource(), func, [], network));
  if (rpc.Api.isSimulationError(sim)) throw new SmartAccountError(`The network refused this call: ${sim.error.slice(0, 160)}`, 422);
  const entries = (sim.result?.auth ?? []).filter((entry) => {
    try {
      return Address.fromScAddress(credentialAddress(entry).address).toString() === wallet;
    } catch {
      return false;
    }
  });
  if (entries.length !== 1 || (sim.result?.auth ?? []).length !== 1) throw new SmartAccountError("Unexpected authorization request for this call.", 422);
  const [entry] = entries as [xdr.SorobanAuthorizationEntry];
  return {
    func: func.toXdr("base64"),
    entry: entry.toXdr("base64"),
    nonce: credentialAddress(entry).nonce.toString(),
    latestLedger: sim.latestLedger,
  };
}

/** Longest a signed entry may stay valid: about one hour of ledgers. */
const MAX_SIGNATURE_LEDGERS = 1000;

/**
 * Checks that `signedB64` is the entry Stelink issued (same wallet, nonce and
 * invocation) with only the signature and its expiry filled in.
 */
export function checkSignedEntry(issued: UnsignedWalletCall, signedB64: string, wallet: string): xdr.SorobanAuthorizationEntry {
  let signed: xdr.SorobanAuthorizationEntry;
  try {
    signed = xdr.SorobanAuthorizationEntry.fromXdr(signedB64, "base64");
  } catch {
    throw new SmartAccountError("The signed authorization could not be read.");
  }
  const original = xdr.SorobanAuthorizationEntry.fromXdr(issued.entry, "base64");
  const credentials = credentialAddress(signed);
  if (Address.fromScAddress(credentials.address).toString() !== wallet) throw new SmartAccountError("The authorization is for another wallet.", 403);
  if (credentials.nonce.toString() !== issued.nonce) throw new SmartAccountError("The authorization is not the one that was requested.", 403);
  if (!sameBytes(signed.rootInvocation.toXdr(), original.rootInvocation.toXdr())) {
    throw new SmartAccountError("The signed authorization covers a different call.", 403);
  }
  const expiry = credentials.signatureExpirationLedger;
  if (expiry <= issued.latestLedger || expiry > issued.latestLedger + MAX_SIGNATURE_LEDGERS) {
    throw new SmartAccountError("The signature expiry is out of range. Sign again.", 403);
  }
  if (credentials.signature.type === "scvVoid") throw new SmartAccountError("The authorization is not signed.", 403);
  return signed;
}

/**
 * Proves the passkey controls the wallet without sending anything: the
 * signed entry is checked by running the wallet's own `__check_auth` in a
 * simulation. A zero transfer to itself is used because it is harmless even
 * if someone later submitted the signed entry.
 */
export function ownershipFunc(wallet: string, network: StellarNetwork = TESTNET): xdr.HostFunction {
  return transferFunc(usdcContractId(network), wallet, wallet, 0n);
}

/**
 * Re-reads XDR through this module's copy of the SDK. A bundler can load the
 * SDK twice (ESM and CJS); objects from the other copy fail its type checks
 * when a transaction is re-encoded, so anything crossing in is normalized.
 */
function own<T extends { toXdr(format: "base64"): string }>(value: T | string, read: (b64: string) => T): T {
  return read(typeof value === "string" ? value : value.toXdr("base64"));
}
const ownFunc = (func: xdr.HostFunction | string) => own(func, (b64) => xdr.HostFunction.fromXdr(b64, "base64"));
const ownEntry = (entry: xdr.SorobanAuthorizationEntry | string) => own(entry, (b64) => xdr.SorobanAuthorizationEntry.fromXdr(b64, "base64"));

export async function verifyByEnforcedSimulation(
  server: rpc.Server,
  func: xdr.HostFunction | string,
  signed: xdr.SorobanAuthorizationEntry | string,
  network: StellarNetwork = TESTNET,
): Promise<boolean> {
  const sim = await server.simulateTransaction(hostTx(simulationSource(), ownFunc(func), [ownEntry(signed)], network));
  return !rpc.Api.isSimulationError(sim);
}

// ---------- Sponsored submission ----------

/**
 * Wraps a validated call in a transaction paid by `sponsor`, simulates it with
 * the signed authorization (so the wallet's signature is enforced), checks the
 * fee ceiling and signs it. The returned transaction's hash is final.
 */
export async function sponsorCall(
  server: rpc.Server,
  sponsor: Keypair,
  func: xdr.HostFunction | string,
  auth: (xdr.SorobanAuthorizationEntry | string)[],
  network: StellarNetwork = TESTNET,
): Promise<Transaction> {
  const account = await server.getAccount(sponsor.publicKey());
  const raw = hostTx(account, ownFunc(func), auth.map(ownEntry), network, "10000");
  const sim = await server.simulateTransaction(raw);
  if (rpc.Api.isSimulationError(sim)) throw new SmartAccountError(`The network refused this call: ${sim.error.slice(0, 200)}`, 422);
  if (rpc.Api.isSimulationRestore(sim)) throw new SmartAccountError("The wallet's ledger data needs a restore first. Try again later.", 409);
  if (BigInt(sim.minResourceFee) > SMART_ACCOUNT.maxResourceFeeStroops) throw new SmartAccountError("This call would cost more than Stelink sponsors.", 413);
  const tx = rpc.assembleTransaction(raw, sim).build();
  tx.sign(sponsor);
  return tx;
}

export type SentCall = { hash: string } & ({ status: "success"; ledger: number } | { status: "failed"; ledger: number } | { status: "pending" });

/** Sends a signed transaction and waits up to `timeoutMs` for the ledger. */
export async function sendAndWait(server: rpc.Server, tx: Transaction, timeoutMs = 40_000): Promise<SentCall> {
  const sent = await server.sendTransaction(tx);
  if (sent.status === "ERROR") throw new SmartAccountError("The network rejected the transaction. Nothing changed.", 422);
  const started = Date.now();
  for (;;) {
    const result = await server.getTransaction(sent.hash);
    if (result.status === rpc.Api.GetTransactionStatus.SUCCESS) return { hash: sent.hash, status: "success", ledger: result.ledger };
    if (result.status === rpc.Api.GetTransactionStatus.FAILED) return { hash: sent.hash, status: "failed", ledger: result.ledger };
    if (Date.now() - started > timeoutMs) return { hash: sent.hash, status: "pending" };
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
}

/** Whether a contract exists at `contractId` and runs approved wallet code. */
export async function isApprovedWallet(server: rpc.Server, contractId: string): Promise<boolean> {
  if (!isContractId(contractId)) return false;
  try {
    const entry = await server.getContractData(contractId, xdr.ScVal.scvLedgerKeyContractInstance(), rpc.Durability.Persistent);
    const data = entry.val;
    if (data.type !== "contractData") return false;
    const value = data.contractData.val;
    if (value.type !== "scvContractInstance") return false;
    const executable = value.instance.executable;
    if (executable.type !== "contractExecutableWasm") return false;
    return toHex(executable.wasmHash.toBytes()) === SMART_ACCOUNT.accountWasmHash;
  } catch {
    return false;
  }
}

/** USDC held by a contract address, as a 7-decimal string, read from the token contract. */
export async function contractUsdcBalance(server: rpc.Server, contractId: string, network: StellarNetwork = TESTNET): Promise<string> {
  const func = xdr.HostFunction.hostFunctionTypeInvokeContract(
    new xdr.InvokeContractArgs({
      contractAddress: Address.fromString(usdcContractId(network)).toScAddress(),
      functionName: "balance",
      args: [new Address(contractId).toScVal()],
    }),
  );
  const sim = await server.simulateTransaction(hostTx(simulationSource(), func, [], network));
  if (rpc.Api.isSimulationError(sim) || !sim.result) return "0";
  const value = sim.result.retval;
  const stroops = value.type === "scvI128" ? (BigInt(value.i128.hi.toString()) << 64n) + BigInt(value.i128.lo.toString()) : 0n;
  return `${stroops / 10_000_000n}.${(stroops % 10_000_000n).toString().padStart(7, "0")}`;
}
