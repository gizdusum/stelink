import { auditEvents, type Db } from "@stelink/db";

type AuditInput = {
  /** Null for actions Stelink takes itself, such as recording a fingerprint. */
  actorId: string | null;
  action: string;
  entityType: string;
  entityId: string;
  metadata?: Record<string, string | number | boolean | null>;
};

/** Records a consequential action. Keep metadata free of personal content. */
export async function recordAudit(db: Db, input: AuditInput): Promise<void> {
  await db.insert(auditEvents).values({ ...input, metadata: input.metadata ?? {} });
}
