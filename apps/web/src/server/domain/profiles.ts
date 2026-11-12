import { profiles, type Db, type Profile } from "@stelink/db";
import type { ProfileInput } from "@stelink/shared";
import { findCity } from "@stelink/shared/cities";
import { and, desc, eq } from "drizzle-orm";
import { recordAudit } from "./audit";

export async function getProfile(db: Db, userId: string): Promise<Profile | null> {
  const [row] = await db.select().from(profiles).where(eq(profiles.userId, userId)).limit(1);
  return row ?? null;
}

/** Creates or updates the actor's own profile. The profile owner is always the actor. */
export async function saveProfile(db: Db, actorId: string, input: ProfileInput): Promise<Profile> {
  const city = findCity(input.cityId);
  const values = {
    displayName: input.displayName,
    headline: input.headline,
    bio: input.bio,
    // A chosen city decides the country, so the two can never disagree.
    country: city?.country ?? input.country,
    timezone: input.timezone,
    languages: input.languages,
    skills: input.skills,
    isClient: input.isClient,
    isProvider: input.isProvider,
    cityId: city?.id ?? null,
    cityName: city?.name ?? null,
    lat: city?.lat ?? null,
    lng: city?.lng ?? null,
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

/** People offering services. Demo personas are included and labelled as such. */
export async function listProviders(db: Db, options: { demoOnly?: boolean } = {}): Promise<Profile[]> {
  const conditions = [eq(profiles.isProvider, true)];
  if (options.demoOnly) conditions.push(eq(profiles.isDemo, true));
  return db
    .select()
    .from(profiles)
    .where(and(...conditions))
    .orderBy(desc(profiles.updatedAt))
    .limit(200);
}
