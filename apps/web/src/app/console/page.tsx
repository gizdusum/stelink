import {
  CATEGORY_LABELS,
  findCountry,
  PROJECT_CATEGORIES,
  projectFiltersSchema,
  type ProjectCategory,
} from "@stelink/shared";
import { findCity } from "@stelink/shared/cities";
import type { Metadata } from "next";
import Link from "next/link";
import type { CSSProperties } from "react";
import { createSampleProjectAction } from "@/app/actions/demo";
import { CityJump } from "@/components/console/CityJump";
import { ConsoleGlobe } from "@/components/console/ConsoleGlobe";
import { ProjectCard } from "@/components/console/ProjectCard";
import { ProjectDetail } from "@/components/console/ProjectDetail";
import { SubmitButton } from "@/components/forms/SubmitButton";
import type { GlobeFocus, GlobePin } from "@/components/globe/Globe";
import { Lifecycle } from "@/components/landing/Lifecycle";
import { CATEGORY_COLORS, STATUS_COLORS } from "@/lib/colors";
import { consoleHref, pinOffset } from "@/lib/format";
import { getDb } from "@/server/db";
import { listProviderDeals } from "@/server/domain/deals";
import { getProfile } from "@/server/domain/profiles";
import { CITY_RADIUS_KM, getProjectForViewer, listOpenProjects, listOwnProjects } from "@/server/domain/projects";
import { requireViewer } from "@/server/session";

export const metadata: Metadata = { title: "Console" };

type Search = {
  mode?: string;
  q?: string;
  category?: string;
  city?: string;
  p?: string;
  welcome?: string;
  notice?: string;
};

export default async function ConsolePage({ searchParams }: { searchParams: Promise<Search> }) {
  const viewer = await requireViewer("/console");
  const params = await searchParams;
  const mode = params.mode === "hire" ? "hire" : "work";
  const filters = projectFiltersSchema.parse({ q: params.q, category: params.category, city: params.city });
  const city = mode === "work" ? findCity(filters.city) : undefined;

  const db = await getDb();
  const [profile, list, deals] = await Promise.all([
    getProfile(db, viewer.id),
    mode === "hire" ? listOwnProjects(db, viewer.id) : listOpenProjects(db, filters, viewer.id),
    mode === "work" ? listProviderDeals(db, viewer.id) : Promise.resolve([]),
  ]);
  const selected =
    (params.p && list.find((project) => project.id === params.p)) ||
    (params.p ? await getProjectForViewer(db, viewer.id, params.p) : null);

  const base = { mode, q: filters.q, category: filters.category, city: city?.id } as const;
  const hrefs: Record<string, string> = {};
  const pins: GlobePin[] = [];
  for (const project of list) {
    hrefs[project.id] = consoleHref({ ...base, p: project.id });
    const country = findCountry(project.clientCountry);
    const lat = project.lat ?? country?.lat;
    const lng = project.lng ?? country?.lng;
    if (lat === undefined || lng === undefined) continue;
    const [dLng, dLat] = pinOffset(project.id);
    // Spread projects that share a city a little so every pin can be clicked.
    const spread = project.lat !== null ? 0.35 : 1;
    pins.push({
      id: project.id,
      lat: lat + dLat * spread,
      lng: lng + dLng * spread,
      label: project.title,
      color: mode === "hire" ? STATUS_COLORS[project.status] : CATEGORY_COLORS[project.category],
    });
  }
  const selectedPin = selected ? pins.find((pin) => pin.id === selected.id) : undefined;
  const focus: GlobeFocus | null = selectedPin
    ? { lat: selectedPin.lat, lng: selectedPin.lng, zoom: 2.6, label: selected?.locationName ?? null }
    : city
      ? { lat: city.lat, lng: city.lng, zoom: 2.3, label: city.name }
      : null;
  const filtersActive = Boolean(filters.q || filters.category || city);
  const cityLabel = city ? `${city.name}, ${findCountry(city.country)?.name ?? city.country}` : null;

  return (
    <div className={`ck-cockpit ${selected ? "has-selection" : ""}`}>
      <section className="ck-rail ck-left" aria-label={mode === "hire" ? "My projects" : "Open work"}>
        <nav className="ck-seg" aria-label="View">
          <Link
            href={consoleHref({ mode: "work" })}
            aria-current={mode === "work" ? "page" : undefined}
            className={mode === "work" ? "is-active" : ""}
          >
            Find work
          </Link>
          <Link
            href={consoleHref({ mode: "hire" })}
            aria-current={mode === "hire" ? "page" : undefined}
            className={mode === "hire" ? "is-active hire" : ""}
          >
            Hire
          </Link>
        </nav>

        {viewer.isGuest && (
          <div className="ck-guide">
            <span className="eyebrow">Demo guide · about two minutes</span>
            <ol>
              <li>Post a sample project. Demo providers answer straight away.</li>
              <li>Accept a proposal. That creates the agreement.</li>
              <li>Connect a testnet wallet and pay in USDC.</li>
              <li>Verify the transaction on a public explorer.</li>
            </ol>
            <form action={createSampleProjectAction}>
              <SubmitButton className="btn btn-primary btn-block" pendingLabel="Posting…">
                Post a sample project
              </SubmitButton>
            </form>
            <p className="ck-guide-fine">Or browse the globe and send a proposal as a provider.</p>
          </div>
        )}

        {!profile && (
          <div className="ck-callout">
            <b>Finish your profile</b>
            <p>Tell people who you are and where you work from. You need it to post a project.</p>
            <Link href="/console/profile" className="btn btn-primary btn-sm">
              Complete profile
            </Link>
          </div>
        )}
        {params.welcome && profile && !viewer.isGuest && (
          <p className="notice notice-ok" role="status">
            Welcome, {profile.displayName}. Your profile is live.
          </p>
        )}
        {params.notice && (
          <p className="notice notice-error" role="alert">
            {params.notice.slice(0, 160)}
          </p>
        )}

        {mode === "work" ? (
          <>
            <form action="/console" method="get" className="ck-search" role="search">
              <label htmlFor="q" className="sr-only">
                Search open work
              </label>
              <input
                id="q"
                name="q"
                type="search"
                className="input"
                placeholder="Search title or skill"
                defaultValue={filters.q ?? ""}
                maxLength={80}
              />
              {filters.category && <input type="hidden" name="category" value={filters.category} />}
              {city && <input type="hidden" name="city" value={city.id} />}
              <button type="submit" className="btn btn-ghost btn-sm">
                Search
              </button>
            </form>
            <CityJump
              key={city?.id ?? "none"}
              hrefBase={consoleHref({ mode, q: filters.q, category: filters.category })}
              initial={city && cityLabel ? { id: city.id, label: cityLabel } : null}
            />
            {city && (
              <p className="ck-near">
                Work within {CITY_RADIUS_KM} km of <b>{city.name}</b>.{" "}
                <Link href={consoleHref({ mode, q: filters.q, category: filters.category })}>Show everywhere</Link>
              </p>
            )}
            <nav className="ck-filters" aria-label="Category">
              <Link
                href={consoleHref({ mode, q: filters.q, city: city?.id })}
                className={`chip ${!filters.category ? "chip-accent" : ""}`}
                aria-current={!filters.category ? "true" : undefined}
              >
                All
              </Link>
              {PROJECT_CATEGORIES.map((category: ProjectCategory) => (
                <Link
                  key={category}
                  href={consoleHref({ mode, q: filters.q, city: city?.id, category })}
                  className={`chip ${filters.category === category ? "chip-accent chip-dot" : ""}`}
                  style={{ "--c": CATEGORY_COLORS[category] } as CSSProperties}
                  aria-current={filters.category === category ? "true" : undefined}
                >
                  {CATEGORY_LABELS[category]}
                </Link>
              ))}
            </nav>
          </>
        ) : (
          <Link href="/console/projects/new" className="btn btn-primary btn-block">
            Post a project
          </Link>
        )}

        {deals.length > 0 && (
          <div className="ck-deals">
            <span className="eyebrow">Your agreements</span>
            <ul>
              {deals.map((deal) => (
                <li key={deal.agreement.id}>
                  <Link href={`/console/projects/${deal.agreement.projectId}`}>
                    <b>{deal.projectTitle}</b>
                    <span>
                      {deal.counterpartName} ·{" "}
                      {deal.agreement.status === "awaiting_provider"
                        ? "needs your acceptance"
                        : deal.agreement.status === "paid"
                          ? "paid"
                          : "active"}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="ck-list-head">
          <span className="eyebrow">{mode === "hire" ? "Your projects" : "Open work"}</span>
          <span className="mono ck-count" aria-live="polite">
            {list.length} {list.length === 1 ? "result" : "results"}
          </span>
        </div>

        {list.length === 0 ? (
          <div className="ck-empty">
            {mode === "hire" ? (
              <>
                <b>No projects yet</b>
                <p>Describe what you need and it will appear on the globe for providers to find.</p>
              </>
            ) : filtersActive ? (
              <>
                <b>Nothing matches those filters</b>
                <p>Try a broader search, another category or a different city.</p>
                <Link href="/console" className="btn btn-ghost btn-sm">
                  Clear filters
                </Link>
              </>
            ) : (
              <>
                <b>No open work yet</b>
                <p>Be the first to post a project, or check back soon.</p>
                <Link href="/console/projects/new" className="btn btn-ghost btn-sm">
                  Post a project
                </Link>
              </>
            )}
          </div>
        ) : (
          <ul className="ck-list">
            {list.map((project) => (
              <li key={project.id}>
                <ProjectCard
                  project={project}
                  href={hrefs[project.id] ?? "/console"}
                  selected={selected?.id === project.id}
                  showStatus={mode === "hire"}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="ck-center" aria-label="Map of projects">
        <div className="ck-globe">
          <ConsoleGlobe pins={pins} selectedId={selected?.id ?? null} hrefs={hrefs} focus={focus} />
        </div>
        <div className="ck-legend" aria-hidden="true">
          <span className="eyebrow">{mode === "hire" ? "Your projects by status" : "Open work by category"}</span>
          <span className="ck-legend-note">Pins show the client&apos;s city. Drag to turn, scroll or use + and − to zoom.</span>
        </div>
        <div className="ck-deal">
          <span className="eyebrow">Deal path</span>
          <Lifecycle />
        </div>
      </section>

      <aside className="ck-rail ck-right" aria-label="Project details">
        {selected ? (
          <>
            <Link href={consoleHref(base)} scroll={false} className="ck-back">
              ← Back to results
            </Link>
            <ProjectDetail project={selected} isOwner={selected.clientId === viewer.id} />
          </>
        ) : (
          <div className="ck-empty ck-empty-tall">
            <b>{params.p ? "That project is not available" : "Pick a project"}</b>
            <p>
              {params.p
                ? "It may have been removed, or it is a draft that only its owner can see."
                : "Select a pin on the globe or a card in the list to read the full brief."}
            </p>
          </div>
        )}
      </aside>
    </div>
  );
}
