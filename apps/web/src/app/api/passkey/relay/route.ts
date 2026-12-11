import { checkWalletDeployment, parseFuncSubmission, SmartAccountError } from "@stelink/stellar";
import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { baseUrl } from "@/server/env";
import { recordAudit } from "@/server/domain/audit";
import { allow, clientAddress } from "@/server/rate-limit";
import { getViewer } from "@/server/session";
import { getSponsor } from "@/server/sponsor";

// The relayer endpoint the Smart Account Kit posts to when a signed-in user
// creates a passkey wallet. Stelink's testnet sponsor pays the fee for that
// deployment and nothing else: payments go through the payment flow, which
// checks each transfer against the agreement first. Fail-closed.

function reply(status: number, body: Record<string, unknown>) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  // Behind the reverse proxy the request URL is internal, so the public origin comes from BETTER_AUTH_URL.
  const origin = request.headers.get("origin");
  const allowed = new Set([new URL(request.url).origin, ...(baseUrl() ? [new URL(baseUrl() as string).origin] : [])]);
  if (origin && !allowed.has(origin)) return reply(403, { success: false, error: "Origin is not allowed." });
  const viewer = await getViewer();
  if (!viewer) return reply(401, { success: false, error: "Sign in to create a passkey wallet." });
  const sponsor = getSponsor();
  if (!sponsor) return reply(503, { success: false, error: "Passkey wallets are switched off on this server." });
  if (!allow(`passkey-deploy:${viewer.id}`, 3, 60 * 60_000) || !allow(`passkey-deploy-ip:${await clientAddress()}`, 10, 60 * 60_000)) {
    return reply(429, { success: false, error: "Too many wallets created. Try again later." });
  }

  const text = await request.text();
  if (text.length > 40_000) return reply(413, { success: false, error: "Request is too large." });
  try {
    const submission = parseFuncSubmission(JSON.parse(text));
    const { contractId } = checkWalletDeployment(submission);
    const tx = await sponsor.sponsor(submission.func, submission.auth);
    const sent = await sponsor.send(tx);
    if (sent.status !== "success") {
      return reply(502, { success: false, error: sent.status === "failed" ? "The wallet deployment failed on the ledger." : "The network is slow; try again." });
    }
    await recordAudit(await getDb(), {
      actorId: viewer.id,
      action: "wallet.passkey_deployed",
      entityType: "wallet",
      entityId: viewer.id,
      metadata: { contractId, txHash: sent.hash },
    });
    return reply(200, { success: true, data: { hash: sent.hash, status: "success" } });
  } catch (error) {
    if (error instanceof SmartAccountError) return reply(error.status, { success: false, error: error.message });
    if (error instanceof SyntaxError) return reply(400, { success: false, error: "Invalid JSON body." });
    console.error("passkey relay failed", error);
    return reply(502, { success: false, error: "The Stellar testnet did not respond. Try again." });
  }
}
