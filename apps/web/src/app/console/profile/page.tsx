import { COUNTRIES } from "@stelink/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { ProfileForm } from "@/components/forms/ProfileForm";
import { getDb } from "@/server/db";
import { getProfile } from "@/server/domain/profiles";
import { requireViewer } from "@/server/session";

export const metadata: Metadata = { title: "Profile" };

const COUNTRY_OPTIONS = COUNTRIES.map((country) => ({ value: country.code, label: country.name }));
const TIMEZONES = Intl.supportedValuesOf("timeZone");

export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  const viewer = await requireViewer("/console/profile");
  const { welcome } = await searchParams;
  const profile = await getProfile(await getDb(), viewer.id);

  const initial: Record<string, string> = profile
    ? {
        displayName: profile.displayName,
        headline: profile.headline,
        bio: profile.bio,
        country: profile.country,
        timezone: profile.timezone,
        languages: profile.languages.join(", "),
        skills: profile.skills.join(", "),
        isClient: String(profile.isClient),
        isProvider: String(profile.isProvider),
      }
    : { displayName: viewer.name };

  return (
    <div className="ck-page">
      <div className="ck-sheet">
        {!welcome && (
          <Link href="/console" className="ck-back">
            ← Back to console
          </Link>
        )}
        <span className="eyebrow">{profile ? "Your profile" : "Step 1 of 1"}</span>
        <h1>{profile ? "Edit your profile" : `Welcome${viewer.name ? `, ${viewer.name}` : ""}. Set up your profile.`}</h1>
        <p className="ck-lede">
          This is what others see next to your projects. Your email is never shown. No wallet is needed yet.
        </p>
        <ProfileForm initial={initial} countries={COUNTRY_OPTIONS} timezones={TIMEZONES} isNew={!profile} />
      </div>
    </div>
  );
}
