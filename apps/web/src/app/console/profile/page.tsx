import { COUNTRIES, findCountry } from "@stelink/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { PayoutWallet } from "@/components/forms/PayoutWallet";
import { ProfileForm } from "@/components/forms/ProfileForm";
import { getDb } from "@/server/db";
import { getProfile } from "@/server/domain/profiles";
import { getPayoutAddress } from "@/server/domain/wallets";
import { requireViewer } from "@/server/session";

export const metadata: Metadata = { title: "Profile" };

const COUNTRY_OPTIONS = COUNTRIES.map((country) => ({ value: country.code, label: country.name }));
const TIMEZONES = Intl.supportedValuesOf("timeZone");

export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  const viewer = await requireViewer("/console/profile");
  const { welcome } = await searchParams;
  const db = await getDb();
  const profile = await getProfile(db, viewer.id);
  const payout = profile ? await getPayoutAddress(db, viewer.id) : null;
  const initialCity =
    profile?.cityId && profile.cityName
      ? { id: profile.cityId, label: `${profile.cityName}, ${findCountry(profile.country)?.name ?? profile.country}` }
      : null;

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
        <ProfileForm
          initial={initial}
          initialCity={initialCity}
          countries={COUNTRY_OPTIONS}
          timezones={TIMEZONES}
          isNew={!profile}
        />
      </div>
      {profile && (
        <div className="ck-sheet" id="payout">
          <span className="eyebrow">Getting paid</span>
          <h2>Payout wallet</h2>
          <p className="ck-lede">
            Clients pay you in USDC on Stellar testnet. Link a wallet and enable USDC once; after that you only watch
            payments arrive.
          </p>
          <PayoutWallet linkedKey={payout} />
        </div>
      )}
    </div>
  );
}
