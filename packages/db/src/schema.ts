import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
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

export type Profile = typeof profiles.$inferSelect;
export type Project = typeof projects.$inferSelect;
export type AuditEvent = typeof auditEvents.$inferSelect;
