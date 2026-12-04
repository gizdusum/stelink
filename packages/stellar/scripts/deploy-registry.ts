// Deploys contracts/agreement-registry to Stellar testnet.
//
//   pnpm --filter @stelink/stellar deploy-registry <path to .wasm>
//
// Uses a throwaway account funded by Friendbot and forgets its key afterwards:
// the contract has no admin, so nobody needs to hold that key.
import { readFileSync } from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import { Address, Keypair, Operation, rpc, TransactionBuilder } from "@stellar/stellar-sdk";
import { TESTNET } from "../src/config";
import { createRpc } from "../src/soroban";

async function submit(server: rpc.Server, signer: Keypair, build: (account: Awaited<ReturnType<rpc.Server["getAccount"]>>) => ReturnType<TransactionBuilder["build"]>) {
  const account = await server.getAccount(signer.publicKey());
  const prepared = await server.prepareTransaction(build(account));
  prepared.sign(signer);
  const sent = await server.sendTransaction(prepared);
  if (sent.status === "ERROR") throw new Error(`rejected: ${JSON.stringify(sent.errorResult)}`);
  for (let i = 0; i < 40; i++) {
    const result = await server.getTransaction(sent.hash);
    if (result.status === rpc.Api.GetTransactionStatus.SUCCESS) return result;
    if (result.status === rpc.Api.GetTransactionStatus.FAILED) throw new Error(`failed: ${sent.hash}`);
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  throw new Error(`not confirmed: ${sent.hash}`);
}

async function main() {
  const wasmPath = process.argv[2];
  if (!wasmPath) throw new Error("usage: deploy-registry <path to .wasm>");
  const wasm = readFileSync(wasmPath);
  const server = createRpc();
  const deployer = Keypair.random();
  const funded = await fetch(`${TESTNET.friendbotUrl}?addr=${deployer.publicKey()}`);
  if (!funded.ok) throw new Error(`friendbot: ${funded.status}`);

  const builder = (account: Awaited<ReturnType<rpc.Server["getAccount"]>>) =>
    new TransactionBuilder(account, { fee: "10000000", networkPassphrase: TESTNET.passphrase }).setTimeout(120);

  await submit(server, deployer, (account) => builder(account).addOperation(Operation.uploadContractWasm({ wasm })).build());
  const wasmHash = createHash("sha256").update(wasm).digest();
  const created = await submit(server, deployer, (account) =>
    builder(account)
      .addOperation(Operation.createCustomContract({ address: new Address(deployer.publicKey()), wasmHash, salt: randomBytes(32) }))
      .build(),
  );
  const contractId = Address.fromScVal(created.returnValue!).toString();
  console.log(JSON.stringify({ contractId, wasmSha256: wasmHash.toString("hex") }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
