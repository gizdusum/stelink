import { profiles, type Db, type Profile } from "@stelink/db";
import type { ProfileInput } from "@stelink/shared";
import { eq } from "drizzle-orm";
import { recordAudit } from "./audit";

export async function getProfile(db: Db, userId: string): Promise<Profile | null> {
  const [row] = await db.select().from(profiles).where(eq(profiles.userId, userId)).limit(1);
  return row ?? null;
}

/** Creates or updates the actor's own profile. The profile owner is always the actor. */
export async function saveProfile(db: Db, actorId: string, input: ProfileInput): Promise<Profile> {
  const values = {
    displayName: input.displayName,
    headline: input.headline,
    bio: input.bio,
    country: input.country,
    timezone: input.timezone,
    languages: input.languages,
    skills: input.skills,
    isClient: input.isClient,
    isProvider: input.isProvider,
  };
  const [row] = await db
    .insert(profiles)
    .values({ userId: actorId, ...values })
    .onConflictDoUpdate({ target: profiles.userId, set: { ...values, updatedAt: new Date() } })
    .returning();
  if (!row) throw new Error("profile upsert returned no row");
  await recordAudit(db, { actorId, action: "profile.saved", entityType: "profile", entityId: actorId });
  return row;
}
