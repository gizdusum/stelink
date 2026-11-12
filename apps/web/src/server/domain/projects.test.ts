import { schema, type DbHandle } from "@stelink/db";
import { createTestDb } from "@stelink/db/testing";
import { profileSchema, projectSchema } from "@stelink/shared";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DomainError } from "./errors";
import { getProfile, saveProfile } from "./profiles";
import {
  closeProject,
  createProject,
  getProjectForViewer,
  listOpenProjects,
  listOwnProjects,
  publishProject,
  updateProject,
} from "./projects";

let handle: DbHandle;
const CLIENT = "client-1";
const OTHER = "provider-1";
const NO_PROFILE = "newcomer-1";

const profile = (overrides: Record<string, unknown> = {}) =>
  profileSchema.parse({
    displayName: "Acme Studio",
    headline: "Small product studio",
    bio: "",
    country: "TR",
    timezone: "Europe/Istanbul",
    languages: "English",
    skills: "",
    isClient: "on",
    ...overrides,
  });

const project = (overrides: Record<string, unknown> = {}) =>
  projectSchema.parse({
    title: "Marketing site redesign",
    description: "Redesign a five page marketing site with a responsive layout.",
    category: "design",
    budgetMin: "800",
    budgetMax: "1500",
    deadline: "",
    skills: "Figma, Webflow",
    remoteOk: "on",
    ...overrides,
  });

async function expectDomainError(promise: Promise<unknown>, code: DomainError["code"]) {
  await expect(promise).rejects.toMatchObject({ name: "DomainError", code });
}

beforeAll(async () => {
  handle = await createTestDb();
  await handle.db.insert(schema.user).values([
    { id: CLIENT, name: "Client", email: "client@example.com" },
    { id: OTHER, name: "Other", email: "other@example.com" },
    { id: NO_PROFILE, name: "New", email: "new@example.com" },
  ]);
  await saveProfile(handle.db, CLIENT, profile());
  await saveProfile(handle.db, OTHER, profile({ displayName: "Dana", country: "BR", isClient: undefined, isProvider: "on" }));
});
afterAll(() => handle.close());

describe("profiles", () => {
  it("updates in place instead of creating a second profile", async () => {
    await saveProfile(handle.db, CLIENT, profile({ headline: "Updated headline" }));
    const rows = await handle.db.select().from(schema.profiles).where(eq(schema.profiles.userId, CLIENT));
    expect(rows).toHaveLength(1);
    expect((await getProfile(handle.db, CLIENT))?.headline).toBe("Updated headline");
  });
});

describe("project lifecycle", () => {
  it("requires a profile before posting", async () => {
    await expectDomainError(createProject(handle.db, NO_PROFILE, project(), { publish: true }), "PROFILE_REQUIRED");
  });

  it("keeps drafts private to their owner", async () => {
    const draft = await createProject(handle.db, CLIENT, project({ title: "Secret draft plan" }), { publish: false });
    expect(draft.status).toBe("draft");
    expect(draft.publishedAt).toBeNull();

    expect(await getProjectForViewer(handle.db, CLIENT, draft.id)).not.toBeNull();
    expect(await getProjectForViewer(handle.db, OTHER, draft.id)).toBeNull();
    expect(await getProjectForViewer(handle.db, null, draft.id)).toBeNull();
    expect((await listOpenProjects(handle.db)).some((row) => row.id === draft.id)).toBe(false);

    // Other users cannot learn that the draft exists.
    await expectDomainError(updateProject(handle.db, OTHER, draft.id, project()), "NOT_FOUND");
    await expectDomainError(publishProject(handle.db, OTHER, draft.id), "NOT_FOUND");
  });

  it("moves draft -> published -> closed and rejects every other transition", async () => {
    const draft = await createProject(handle.db, CLIENT, project(), { publish: false });
    await expectDomainError(closeProject(handle.db, CLIENT, draft.id), "INVALID_STATE");

    const published = await publishProject(handle.db, CLIENT, draft.id);
    expect(published.status).toBe("published");
    expect(published.publishedAt).toBeInstanceOf(Date);
    await expectDomainError(publishProject(handle.db, CLIENT, draft.id), "INVALID_STATE");

    const closed = await closeProject(handle.db, CLIENT, draft.id);
    expect(closed.status).toBe("closed");
    await expectDomainError(closeProject(handle.db, CLIENT, draft.id), "INVALID_STATE");
    await expectDomainError(publishProject(handle.db, CLIENT, draft.id), "INVALID_STATE");
    await expectDomainError(updateProject(handle.db, CLIENT, draft.id, project()), "INVALID_STATE");
  });

  it("lets only the owner edit, publish or close a public project", async () => {
    const open = await createProject(handle.db, CLIENT, project({ title: "Public brief for everyone" }), { publish: true });

    await expectDomainError(updateProject(handle.db, OTHER, open.id, project({ title: "Hijacked title" })), "FORBIDDEN");
    await expectDomainError(closeProject(handle.db, OTHER, open.id), "FORBIDDEN");

    const unchanged = await getProjectForViewer(handle.db, OTHER, open.id);
    expect(unchanged?.title).toBe("Public brief for everyone");
    expect(unchanged?.status).toBe("published");

    const edited = await updateProject(handle.db, CLIENT, open.id, project({ title: "Public brief, revised", budgetMax: "2000" }));
    expect(edited.title).toBe("Public brief, revised");
    expect(edited.budgetMaxMinor).toBe(200000);
    expect(edited.status).toBe("published");
  });

  it("treats malformed ids as not found rather than failing", async () => {
    expect(await getProjectForViewer(handle.db, CLIENT, "not-a-uuid")).toBeNull();
    await expectDomainError(closeProject(handle.db, CLIENT, "'; drop table projects; --"), "NOT_FOUND");
  });

  it("records an audit trail for lifecycle changes", async () => {
    const created = await createProject(handle.db, CLIENT, project(), { publish: false });
    await publishProject(handle.db, CLIENT, created.id);
    const events = await handle.db
      .select()
      .from(schema.auditEvents)
      .where(eq(schema.auditEvents.entityId, created.id));
    expect(events.map((event) => event.action).sort()).toEqual(["project.drafted", "project.published"]);
    expect(events.every((event) => event.actorId === CLIENT)).toBe(true);
  });
});

describe("discovery", () => {
  it("lists only open projects with their client details", async () => {
    const rows = await listOpenProjects(handle.db);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((row) => row.status === "published")).toBe(true);
    expect(rows[0]?.clientName).toBe("Acme Studio");
    expect(rows[0]?.clientCountry).toBe("TR");
  });

  it("filters by category, text and skill", async () => {
    await createProject(
      handle.db,
      CLIENT,
      project({ title: "Kotlin Android bugfix", category: "development", skills: "Kotlin, Jetpack Compose" }),
      { publish: true },
    );
    const development = await listOpenProjects(handle.db, { category: "development" });
    expect(development.map((row) => row.title)).toEqual(["Kotlin Android bugfix"]);

    expect((await listOpenProjects(handle.db, { q: "android" })).map((row) => row.title)).toEqual(["Kotlin Android bugfix"]);
    expect((await listOpenProjects(handle.db, { q: "jetpack" })).map((row) => row.title)).toEqual(["Kotlin Android bugfix"]);
    expect(await listOpenProjects(handle.db, { q: "no such thing anywhere" })).toEqual([]);
  });

  it("treats LIKE wildcards in the search text literally", async () => {
    expect(await listOpenProjects(handle.db, { q: "%" })).toEqual([]);
    expect(await listOpenProjects(handle.db, { q: "_" })).toEqual([]);
  });

  it("shows the owner every project they have, in any state", async () => {
    const own = await listOwnProjects(handle.db, CLIENT);
    expect(new Set(own.map((row) => row.status))).toEqual(new Set(["draft", "published", "closed"]));
    expect(await listOwnProjects(handle.db, OTHER)).toEqual([]);
  });
});
