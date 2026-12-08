import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth-schema";

export * from "./auth-schema";

export const projectCategory = pgEnum("project_category", [
  "development",
  "design",
  "writing",
  "marketing",
  "translation",
  "research",
  "other",
]);

export const projectStatus = pgEnum("project_status", ["draft", "published", "closed"]);

/** One profile per account. A single account may act as client, provider or both. */
export const profiles = pgTable(
  "profiles",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    displayName: text("display_name").notNull(),
    headline: text("headline").notNull().default(""),
    bio: text("bio").notNull().default(""),
    country: text("country").notNull(),
    timezone: text("timezone").notNull(),
    languages: text("languages").array().notNull().default(sql`'{}'::text[]`),
    skills: text("skills").array().notNull().default(sql`'{}'::text[]`),
    isClient: boolean("is_client").notNull().default(false),
    isProvider: boolean("is_provider").notNull().default(false),
    /** Optional city, used to place the person on the globe. */
    cityId: text("city_id"),
    cityName: text("city_name"),
    lat: doublePrecision("lat"),
    lng: doublePrecision("lng"),
    /** Seeded sample persona, always labelled as "Demo" in the interface. */
    isDemo: boolean("is_demo").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("profiles_country_iso2", sql`${table.country} ~ '^[A-Z]{2}$'`),
    check("profiles_has_role", sql`${table.isClient} OR ${table.isProvider}`),
  ],
);

export const projects = pgTable(
  "projects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clientId: text("client_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description").notNull(),
    category: projectCategory("category").notNull(),
    /** Budget range in minor units (cents) of `currency`. */
    budgetMinMinor: integer("budget_min_minor").notNull(),
    budgetMaxMinor: integer("budget_max_minor").notNull(),
    currency: text("currency").notNull().default("USD"),
    deadline: date("deadline", { mode: "string" }),
    skills: text("skills").array().notNull().default(sql`'{}'::text[]`),
    remoteOk: boolean("remote_ok").notNull().default(true),
    /** Where the work is based, copied from the client's profile when posted. */
    locationName: text("location_name"),
    lat: doublePrecision("lat"),
    lng: doublePrecision("lng"),
    /** Seeded sample project. */
    isDemo: boolean("is_demo").notNull().default(false),
    /** Posted by a demo guest: visible only to that guest. */
    isSandbox: boolean("is_sandbox").notNull().default(false),
    status: projectStatus("status").notNull().default("draft"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("projects_client_idx").on(table.clientId),
    index("projects_status_published_idx").on(table.status, table.publishedAt),
    check("projects_budget_positive", sql`${table.budgetMinMinor} > 0`),
    check("projects_budget_range", sql`${table.budgetMaxMinor} >= ${table.budgetMinMinor}`),
  ],
);

/** Append-only record of consequential actions. Never store secrets or message bodies here. */
export const auditEvents = pgTable(
  "audit_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    actorId: text("actor_id").references(() => user.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    metadata: jsonb("metadata").$type<Record<string, string | number | boolean | null>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("audit_events_entity_idx").on(table.entityType, table.entityId)],
);

export const proposalStatus = pgEnum("proposal_status", ["sent", "accepted", "declined", "withdrawn"]);

export const proposals = pgTable(
  "proposals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    providerId: text("provider_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    message: text("message").notNull(),
    amountMinor: integer("amount_minor").notNull(),
    durationDays: integer("duration_days").notNull(),
    status: proposalStatus("status").notNull().default("sent"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("proposals_project_provider_idx").on(table.projectId, table.providerId),
    check("proposals_amount_positive", sql`${table.amountMinor} > 0`),
    check("proposals_duration_range", sql`${table.durationDays} between 1 and 365`),
  ],
);

export const agreementStatus = pgEnum("agreement_status", ["awaiting_provider", "active", "paid", "cancelled"]);

/**
 * The terms both sides accept. Terms are immutable: changing them means a new
 * row with the next version number.
 */
export const agreements = pgTable(
  "agreements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    proposalId: uuid("proposal_id")
      .notNull()
      .references(() => proposals.id, { onDelete: "cascade" }),
    clientId: text("client_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    providerId: text("provider_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    version: integer("version").notNull().default(1),
    scope: text("scope").notNull(),
    amountMinor: integer("amount_minor").notNull(),
    durationDays: integer("duration_days").notNull(),
    // The kickoff meeting the client proposed when accepting. Part of the terms.
    kickoffAt: timestamp("kickoff_at", { withTimezone: true }),
    network: text("network").notNull(),
    assetCode: text("asset_code").notNull(),
    assetIssuer: text("asset_issuer").notNull(),
    status: agreementStatus("status").notNull().default("awaiting_provider"),
    clientAcceptedAt: timestamp("client_accepted_at", { withTimezone: true }),
    providerAcceptedAt: timestamp("provider_accepted_at", { withTimezone: true }),
    // Fingerprint of the accepted terms, and where it was recorded on Soroban.
    termsHash: text("terms_hash"),
    registryContract: text("registry_contract"),
    registryRecorder: text("registry_recorder"),
    registryTxHash: text("registry_tx_hash"),
    registryLedger: integer("registry_ledger"),
    registryRecordedAt: timestamp("registry_recorded_at", { withTimezone: true }),
    registryError: text("registry_error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // One live agreement per project.
    uniqueIndex("agreements_project_live_idx").on(table.projectId).where(sql`${table.status} <> 'cancelled'`),
    index("agreements_provider_idx").on(table.providerId),
    check("agreements_amount_positive", sql`${table.amountMinor} > 0`),
  ],
);

/** A user's verified Stellar address for receiving payments. Public keys only. */
export const walletLinks = pgTable("wallet_links", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  network: text("network").notNull(),
  publicKey: text("public_key"),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  pendingPublicKey: text("pending_public_key"),
  pendingHash: text("pending_hash"),
  pendingExpiresAt: timestamp("pending_expires_at", { withTimezone: true }),
});

export const paymentState = pgEnum("payment_state", [
  "awaiting_wallet",
  "submitted",
  "confirmed",
  "failed",
  "expired",
  "cancelled",
]);

export const payments = pgTable(
  "payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agreementId: uuid("agreement_id")
      .notNull()
      .references(() => agreements.id, { onDelete: "cascade" }),
    payerId: text("payer_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    payeeId: text("payee_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    payerPublicKey: text("payer_public_key").notNull(),
    payeePublicKey: text("payee_public_key").notNull(),
    network: text("network").notNull(),
    assetCode: text("asset_code").notNull(),
    assetIssuer: text("asset_issuer").notNull(),
    /** Exact amount the payee receives, as a Stellar decimal string. */
    amount: text("amount").notNull(),
    mode: text("mode").notNull(),
    sendMax: text("send_max"),
    feeStroops: text("fee_stroops").notNull(),
    memo: text("memo").notNull(),
    /** Hash of the prepared transaction; a signed copy must match it exactly. */
    txHash: text("tx_hash").notNull().unique(),
    unsignedXdr: text("unsigned_xdr").notNull(),
    state: paymentState("state").notNull().default("awaiting_wallet"),
    failureReason: text("failure_reason"),
    ledger: integer("ledger"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
  },
  (table) => [
    // At most one payment per agreement may be in flight or completed.
    uniqueIndex("payments_agreement_live_idx")
      .on(table.agreementId)
      .where(sql`${table.state} in ('awaiting_wallet', 'submitted', 'confirmed')`),
  ],
);

/** Append-only history of every payment state change. */
export const paymentEvents = pgTable(
  "payment_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    paymentId: uuid("payment_id")
      .notNull()
      .references(() => payments.id, { onDelete: "cascade" }),
    fromState: paymentState("from_state"),
    toState: paymentState("to_state").notNull(),
    detail: text("detail").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("payment_events_payment_idx").on(table.paymentId)],
);

export type Profile = typeof profiles.$inferSelect;
export type Proposal = typeof proposals.$inferSelect;
export type Agreement = typeof agreements.$inferSelect;
export type WalletLink = typeof walletLinks.$inferSelect;
export type Payment = typeof payments.$inferSelect;
export type PaymentEvent = typeof paymentEvents.$inferSelect;
export type Project = typeof projects.$inferSelect;
export type AuditEvent = typeof auditEvents.$inferSelect;
