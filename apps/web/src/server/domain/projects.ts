import { agreements, profiles, projects, type Db, type Project } from "@stelink/db";
import { findCountry, type ProjectFilters, type ProjectInput } from "@stelink/shared";
import { distanceKm, findCity } from "@stelink/shared/cities";
import { and, desc, eq, ilike, ne, notExists, or, sql } from "drizzle-orm";
import { recordAudit } from "./audit";
import { DomainError, UUID } from "./errors";
import { getProfile } from "./profiles";

/** How far from a chosen city a project may be and still be listed for it. */
export const CITY_RADIUS_KM = 600;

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

/** A project is private when it is a draft or a demo guest's sandbox project. */
function isPrivate(project: Project): boolean {
  return project.status === "draft" || project.isSandbox;
}

async function loadOwned(db: Db, actorId: string, projectId: string): Promise<Project> {
  if (!UUID.test(projectId)) throw new DomainError("NOT_FOUND", "Project not found.");
  const [row] = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
  // Someone else's private project must be indistinguishable from a missing one.
  if (!row || (row.clientId !== actorId && isPrivate(row))) {
    throw new DomainError("NOT_FOUND", "Project not found.");
  }
  if (row.clientId !== actorId) throw new DomainError("FORBIDDEN", "Only the project owner can change it.");
  return row;
}

export async function createProject(
  db: Db,
  actorId: string,
  input: ProjectInput,
  options: { publish: boolean; sandbox?: boolean },
): Promise<Project> {
  const profile = await getProfile(db, actorId);
  if (!profile) {
    throw new DomainError("PROFILE_REQUIRED", "Complete your profile before posting a project.");
  }
  const country = findCountry(profile.country);
  const now = new Date();
  const [row] = await db
    .insert(projects)
    .values({
      clientId: actorId,
      ...toColumns(input),
      locationName: profile.cityName ?? country?.name ?? null,
      lat: profile.lat ?? country?.lat ?? null,
      lng: profile.lng ?? country?.lng ?? null,
      isSandbox: options.sandbox ?? false,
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
 * public; drafts and sandbox projects exist only for their owner.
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
  if (isPrivate(row.project) && row.project.clientId !== viewerId) return null;
  return flatten(row);
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/**
 * Open projects, newest first, optionally filtered by text, category and
 * city. Sandbox projects are listed only for the guest who posted them.
 */
export async function listOpenProjects(
  db: Db,
  filters: ProjectFilters = {},
  viewerId: string | null = null,
  limit = 60,
): Promise<ProjectWithClient[]> {
  const conditions = [eq(projects.status, "published")];
  // A brief that already has an agreement is no longer open work for anyone else.
  // Shared demo briefs stay listed so every guest can try the flow on them.
  const taken = or(
    eq(projects.isDemo, true),
    notExists(
      db
        .select({ id: agreements.id })
        .from(agreements)
        .where(and(eq(agreements.projectId, projects.id), ne(agreements.status, "cancelled"))),
    ),
  );
  if (taken) conditions.push(taken);
  const sandbox = viewerId ? or(eq(projects.isSandbox, false), eq(projects.clientId, viewerId)) : eq(projects.isSandbox, false);
  if (sandbox) conditions.push(sandbox);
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
  const city = findCity(filters.city);
  const rows = await db
    .select(withClient)
    .from(projects)
    .innerJoin(profiles, eq(profiles.userId, projects.clientId))
    .where(and(...conditions))
    .orderBy(desc(projects.publishedAt))
    .limit(city ? 200 : Math.min(Math.max(limit, 1), 100));
  const list = rows.map(flatten);
  if (!city) return list;
  return list
    .filter((project) => project.lat !== null && project.lng !== null)
    .map((project) => ({ project, km: distanceKm(city, { lat: project.lat as number, lng: project.lng as number }) }))
    .filter((entry) => entry.km <= CITY_RADIUS_KM)
    .sort((a, b) => a.km - b.km)
    .slice(0, limit)
    .map((entry) => entry.project);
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
