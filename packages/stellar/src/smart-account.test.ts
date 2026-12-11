import { randomBytes } from "node:crypto";
import { Address, hash, Keypair, xdr } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import {
  checkSignedEntry,
  checkWalletDeployment,
  parseFuncSubmission,
  SHARED_DEPLOYER,
  SMART_ACCOUNT,
  SmartAccountError,
  transferFunc,
  usdcContractId,
  type UnsignedWalletCall,
} from "./smart-account";

const OTHER_CONTRACT = "CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63";

type DeployShape = {
  wasmHash?: string;
  deployer?: string;
  verifier?: string;
  credentialId?: Buffer;
  saltFrom?: Buffer;
  signers?: number;
  policies?: boolean;
  authDeployer?: string;
};

/** Builds the deployment the kit sends for a one-passkey wallet, with optional tampering. */
function deployment(shape: DeployShape = {}) {
  const credentialId = shape.credentialId ?? randomBytes(32);
  const keyData = Buffer.concat([Buffer.from([0x04]), randomBytes(64), credentialId]);
  const signer = xdr.ScVal.scvVec([
    xdr.ScVal.scvSymbol("External"),
    new Address(shape.verifier ?? SMART_ACCOUNT.webauthnVerifier).toScVal(),
    xdr.ScVal.scvBytes(keyData),
  ]);
  const policies = shape.policies
    ? [new xdr.ScMapEntry({ key: new Address(OTHER_CONTRACT).toScVal(), val: xdr.ScVal.scvVoid() })]
    : [];
  const preimage = xdr.ContractIdPreimage.contractIdPreimageFromAddress(
    new xdr.ContractIdPreimageFromAddress({
      address: new Address(shape.deployer ?? SHARED_DEPLOYER).toScAddress(),
      salt: hash(shape.saltFrom ?? credentialId),
    }),
  );
  const args = new xdr.CreateContractArgsV2({
    contractIdPreimage: preimage,
    executable: xdr.ContractExecutable.contractExecutableWasm(Buffer.from(shape.wasmHash ?? SMART_ACCOUNT.accountWasmHash, "hex")),
    constructorArgs: [xdr.ScVal.scvVec(Array.from({ length: shape.signers ?? 1 }, () => signer)), xdr.ScVal.scvMap(policies)],
  });
  const func = xdr.HostFunction.hostFunctionTypeCreateContractV2(args);
  const entry = new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(
      new xdr.SorobanAddressCredentials({
        address: new Address(shape.authDeployer ?? shape.deployer ?? SHARED_DEPLOYER).toScAddress(),
        nonce: xdr.Int64.fromString("7"),
        signatureExpirationLedger: 100,
        signature: xdr.ScVal.scvVoid(),
      }),
    ),
    rootInvocation: new xdr.SorobanAuthorizedInvocation({
      function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeCreateContractV2HostFn(args),
      subInvocations: [],
    }),
  });
  return { func, auth: [entry] };
}

function rejects(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(SmartAccountError);
    return (error as Error).message;
  }
  throw new Error("expected a rejection");
}

describe("checkWalletDeployment", () => {
  it("accepts the kit's one-passkey wallet deployment and derives its address", () => {
    const { contractId } = checkWalletDeployment(deployment());
    expect(contractId).toMatch(/^C[A-Z2-7]{55}$/);
  });

  it("refuses other code, deployers, verifiers, extra signers and policies", () => {
    rejects(() => checkWalletDeployment(deployment({ wasmHash: "00".repeat(32) })));
    rejects(() => checkWalletDeployment(deployment({ deployer: Keypair.random().publicKey() })));
    rejects(() => checkWalletDeployment(deployment({ verifier: OTHER_CONTRACT })));
    rejects(() => checkWalletDeployment(deployment({ signers: 2 })));
    rejects(() => checkWalletDeployment(deployment({ policies: true })));
  });

  it("refuses a salt that is not bound to the passkey and auth from someone else", () => {
    rejects(() => checkWalletDeployment(deployment({ saltFrom: randomBytes(32) })));
    rejects(() => checkWalletDeployment(deployment({ authDeployer: Keypair.random().publicKey() })));
  });

  it("refuses contract calls; this path only deploys wallets", () => {
    const func = transferFunc(usdcContractId(), OTHER_CONTRACT, Keypair.random().publicKey(), 1n);
    expect(rejects(() => checkWalletDeployment({ func, auth: deployment().auth }))).toMatch(/deployments/);
  });
});

describe("parseFuncSubmission", () => {
  it("reads the kit's relayer body and refuses anything else", () => {
    const { func, auth } = deployment();
    const body = { func: func.toXdr("base64"), auth: auth.map((entry) => entry.toXdr("base64")) };
    expect(parseFuncSubmission(body).auth).toHaveLength(1);
    rejects(() => parseFuncSubmission({ ...body, xdr: "AAAA" }));
    rejects(() => parseFuncSubmission({ func: body.func, auth: [] }));
    rejects(() => parseFuncSubmission({ func: "not xdr", auth: body.auth }));
    rejects(() => parseFuncSubmission(null));
  });
});

describe("checkSignedEntry", () => {
  const wallet = "CDL6QZ5PEGCXNTTOQYESV6VOCOFDO6ZERFBKLAM7BFJWZ5FZ5G2MLLIL";
  const payee = Keypair.random().publicKey();
  const func = transferFunc(usdcContractId(), wallet, payee, 32_000_000n);

  function entry(opts: { nonce?: string; to?: string; expiry?: number; signed?: boolean; address?: string } = {}) {
    const target = opts.to ? transferFunc(usdcContractId(), wallet, opts.to, 32_000_000n) : func;
    if (target.type !== "hostFunctionTypeInvokeContract") throw new Error("expected a contract call");
    const invoke = target.invokeContract;
    return new xdr.SorobanAuthorizationEntry({
      credentials: xdr.SorobanCredentials.sorobanCredentialsAddressV2(
        new xdr.SorobanAddressCredentials({
          address: new Address(opts.address ?? wallet).toScAddress(),
          nonce: xdr.Int64.fromString(opts.nonce ?? "12345"),
          signatureExpirationLedger: opts.expiry ?? 0,
          signature: opts.signed ? xdr.ScVal.scvVec([xdr.ScVal.scvBytes(randomBytes(70))]) : xdr.ScVal.scvVoid(),
        }),
      ),
      rootInvocation: new xdr.SorobanAuthorizedInvocation({
        function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(invoke),
        subInvocations: [],
      }),
    });
  }

  const issued: UnsignedWalletCall = { func: func.toXdr("base64"), entry: entry().toXdr("base64"), nonce: "12345", latestLedger: 1000 };

  it("accepts the issued entry with a signature and a near expiry", () => {
    const signed = checkSignedEntry(issued, entry({ signed: true, expiry: 1500 }).toXdr("base64"), wallet);
    expect(signed.credentials.type).toBe("sorobanCredentialsAddressV2");
  });

  it("refuses unsigned, re-pointed, replayed or long-lived signatures", () => {
    rejects(() => checkSignedEntry(issued, entry({ expiry: 1500 }).toXdr("base64"), wallet));
    rejects(() => checkSignedEntry(issued, entry({ signed: true, expiry: 1500, to: Keypair.random().publicKey() }).toXdr("base64"), wallet));
    rejects(() => checkSignedEntry(issued, entry({ signed: true, expiry: 1500, nonce: "999" }).toXdr("base64"), wallet));
    rejects(() => checkSignedEntry(issued, entry({ signed: true, expiry: 900 }).toXdr("base64"), wallet));
    rejects(() => checkSignedEntry(issued, entry({ signed: true, expiry: 1_000_000 }).toXdr("base64"), wallet));
    rejects(() => checkSignedEntry(issued, entry({ signed: true, expiry: 1500 }).toXdr("base64"), OTHER_CONTRACT));
    rejects(() => checkSignedEntry(issued, "junk", wallet));
  });
});
