import { profiles, projects, type Db, type Project } from "@stelink/db";
import type { ProjectFilters, ProjectInput } from "@stelink/shared";
import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { recordAudit } from "./audit";
import { DomainError } from "./errors";
import { getProfile } from "./profiles";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type ProjectWithClient = Project & {
  clientName: string;
  clientHeadline: string;
  clientCountry: string;
};

function toColumns(input: ProjectInput) {
  return {
    title: input.title,
    description: input.description,
    category: input.category,
    budgetMinMinor: input.budgetMin,
    budgetMaxMinor: input.budgetMax,
    deadline: input.deadline,
    skills: input.skills,
    remoteOk: input.remoteOk,
  };
}

async function loadOwned(db: Db, actorId: string, projectId: string): Promise<Project> {
  if (!UUID.test(projectId)) throw new DomainError("NOT_FOUND", "Project not found.");
  const [row] = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
  // Someone else's draft must be indistinguishable from a missing project.
  if (!row || (row.clientId !== actorId && row.status === "draft")) {
    throw new DomainError("NOT_FOUND", "Project not found.");
  }
  if (row.clientId !== actorId) throw new DomainError("FORBIDDEN", "Only the project owner can change it.");
  return row;
}

export async function createProject(
  db: Db,
  actorId: string,
  input: ProjectInput,
  options: { publish: boolean },
): Promise<Project> {
  const profile = await getProfile(db, actorId);
  if (!profile) {
    throw new DomainError("PROFILE_REQUIRED", "Complete your profile before posting a project.");
  }
  const now = new Date();
  const [row] = await db
    .insert(projects)
    .values({
      clientId: actorId,
      ...toColumns(input),
      status: options.publish ? "published" : "draft",
      publishedAt: options.publish ? now : null,
    })
    .returning();
  if (!row) throw new Error("project insert returned no row");
  await recordAudit(db, {
    actorId,
    action: options.publish ? "project.published" : "project.drafted",
    entityType: "project",
    entityId: row.id,
  });
  return row;
}

export async function updateProject(
  db: Db,
  actorId: string,
  projectId: string,
  input: ProjectInput,
): Promise<Project> {
  const existing = await loadOwned(db, actorId, projectId);
  if (existing.status === "closed") {
    throw new DomainError("INVALID_STATE", "Closed projects can no longer be edited.");
  }
  const [row] = await db
    .update(projects)
    .set({ ...toColumns(input), updatedAt: new Date() })
    .where(and(eq(projects.id, projectId), eq(projects.clientId, actorId)))
    .returning();
  if (!row) throw new DomainError("NOT_FOUND", "Project not found.");
  await recordAudit(db, { actorId, action: "project.updated", entityType: "project", entityId: row.id });
  return row;
}

/** draft -> published */
export async function publishProject(db: Db, actorId: string, projectId: string): Promise<Project> {
  const existing = await loadOwned(db, actorId, projectId);
  if (existing.status !== "draft") {
    throw new DomainError("INVALID_STATE", "Only drafts can be published.");
  }
  const now = new Date();
  const [row] = await db
    .update(projects)
    .set({ status: "published", publishedAt: now, updatedAt: now })
    .where(and(eq(projects.id, projectId), eq(projects.clientId, actorId), eq(projects.status, "draft")))
    .returning();
  if (!row) throw new DomainError("INVALID_STATE", "Only drafts can be published.");
  await recordAudit(db, { actorId, action: "project.published", entityType: "project", entityId: row.id });
  return row;
}

/** published -> closed. Closing is final. */
export async function closeProject(db: Db, actorId: string, projectId: string): Promise<Project> {
  const existing = await loadOwned(db, actorId, projectId);
  if (existing.status !== "published") {
    throw new DomainError("INVALID_STATE", "Only open projects can be closed.");
  }
  const now = new Date();
  const [row] = await db
    .update(projects)
    .set({ status: "closed", closedAt: now, updatedAt: now })
    .where(and(eq(projects.id, projectId), eq(projects.clientId, actorId), eq(projects.status, "published")))
    .returning();
  if (!row) throw new DomainError("INVALID_STATE", "Only open projects can be closed.");
  await recordAudit(db, { actorId, action: "project.closed", entityType: "project", entityId: row.id });
  return row;
}

const withClient = {
  project: projects,
  clientName: profiles.displayName,
  clientHeadline: profiles.headline,
  clientCountry: profiles.country,
};

function flatten(row: {
  project: Project;
  clientName: string;
  clientHeadline: string;
  clientCountry: string;
}): ProjectWithClient {
  return {
    ...row.project,
    clientName: row.clientName,
    clientHeadline: row.clientHeadline,
    clientCountry: row.clientCountry,
  };
}

/**
 * A project as a given viewer may see it. Published and closed projects are
 * public; drafts exist only for their owner.
 */
export async function getProjectForViewer(
  db: Db,
  viewerId: string | null,
  projectId: string,
): Promise<ProjectWithClient | null> {
  if (!UUID.test(projectId)) return null;
  const [row] = await db
    .select(withClient)
    .from(projects)
    .innerJoin(profiles, eq(profiles.userId, projects.clientId))
    .where(eq(projects.id, projectId))
    .limit(1);
  if (!row) return null;
  if (row.project.status === "draft" && row.project.clientId !== viewerId) return null;
  return flatten(row);
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/** Open projects, newest first, optionally filtered by text and category. */
export async function listOpenProjects(
  db: Db,
  filters: ProjectFilters = {},
  limit = 60,
): Promise<ProjectWithClient[]> {
  const conditions = [eq(projects.status, "published")];
  if (filters.category) conditions.push(eq(projects.category, filters.category));
  if (filters.q) {
    const pattern = `%${escapeLike(filters.q)}%`;
    const text = or(
      ilike(projects.title, pattern),
      ilike(projects.description, pattern),
      sql`exists (select 1 from unnest(${projects.skills}) as skill where skill ilike ${pattern})`,
    );
    if (text) conditions.push(text);
  }
  const rows = await db
    .select(withClient)
    .from(projects)
    .innerJoin(profiles, eq(profiles.userId, projects.clientId))
    .where(and(...conditions))
    .orderBy(desc(projects.publishedAt))
    .limit(Math.min(Math.max(limit, 1), 100));
  return rows.map(flatten);
}

/** Every project the actor owns, including drafts and closed ones. */
export async function listOwnProjects(db: Db, actorId: string): Promise<ProjectWithClient[]> {
  const rows = await db
    .select(withClient)
    .from(projects)
    .innerJoin(profiles, eq(profiles.userId, projects.clientId))
    .where(eq(projects.clientId, actorId))
    .orderBy(desc(projects.updatedAt));
  return rows.map(flatten);
}
