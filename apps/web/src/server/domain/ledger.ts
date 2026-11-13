import { payments, type Db } from "@stelink/db";
import { desc, eq, sql } from "drizzle-orm";

export type LedgerEntry = {
  txHash: string;
  amount: string;
  assetCode: string;
  mode: string;
  ledger: number | null;
  confirmedAt: Date | null;
  payer: string;
  payee: string;
};

/**
 * Confirmed payments, newest first. Everything here is already public on the
 * Stellar ledger; no names, projects or messages are included.
 */
export async function listConfirmedPayments(db: Db, limit = 50): Promise<{ entries: LedgerEntry[]; count: number; total: number }> {
  const rows = await db
    .select({
      txHash: payments.txHash,
      amount: payments.amount,
      assetCode: payments.assetCode,
      mode: payments.mode,
      ledger: payments.ledger,
      confirmedAt: payments.confirmedAt,
      payer: payments.payerPublicKey,
      payee: payments.payeePublicKey,
    })
    .from(payments)
    .where(eq(payments.state, "confirmed"))
    .orderBy(desc(payments.confirmedAt))
    .limit(limit);
  const [sum] = await db
    .select({ count: sql<number>`count(*)::int`, total: sql<string>`coalesce(sum(${payments.amount}::numeric), 0)::text` })
    .from(payments)
    .where(eq(payments.state, "confirmed"));
  return { entries: rows, count: sum?.count ?? 0, total: Number(sum?.total ?? 0) };
}
