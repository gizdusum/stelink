import {
  CATEGORY_LABELS,
  findCountry,
  PROJECT_CATEGORIES,
  projectFiltersSchema,
  type ProjectCategory,
} from "@stelink/shared";
import type { Metadata } from "next";
import Link from "next/link";
import type { CSSProperties } from "react";
import { ConsoleGlobe } from "@/components/console/ConsoleGlobe";
import { ProjectCard } from "@/components/console/ProjectCard";
import { ProjectDetail } from "@/components/console/ProjectDetail";
import type { GlobePin } from "@/components/globe/Globe";
import { Lifecycle } from "@/components/landing/Lifecycle";
import { CATEGORY_COLORS, STATUS_COLORS } from "@/lib/colors";
import { consoleHref, pinOffset } from "@/lib/format";
import { getDb } from "@/server/db";
import { getProfile } from "@/server/domain/profiles";
import { getProjectForViewer, listOpenProjects, listOwnProjects } from "@/server/domain/projects";
import { requireViewer } from "@/server/session";

export const metadata: Metadata = { title: "Console" };

type Search = { mode?: string; q?: string; category?: string; p?: string; welcome?: string; notice?: string };

export default async function ConsolePage({ searchParams }: { searchParams: Promise<Search> }) {
  const viewer = await requireViewer("/console");
  const params = await searchParams;
  const mode = params.mode === "hire" ? "hire" : "work";
  const filters = projectFiltersSchema.parse({ q: params.q, category: params.category });

  const db = await getDb();
  const [profile, list] = await Promise.all([
    getProfile(db, viewer.id),
    mode === "hire" ? listOwnProjects(db, viewer.id) : listOpenProjects(db, filters),
  ]);
  const selected =
    (params.p && list.find((project) => project.id === params.p)) ||
    (params.p ? await getProjectForViewer(db, viewer.id, params.p) : null);

  const base = { mode, q: filters.q, category: filters.category } as const;
  const hrefs: Record<string, string> = {};
  const pins: GlobePin[] = [];
  for (const project of list) {
    hrefs[project.id] = consoleHref({ ...base, p: project.id });
    const country = findCountry(project.clientCountry);
    if (!country) continue;
    const [dLng, dLat] = pinOffset(project.id);
    pins.push({
      id: project.id,
      lat: country.lat + dLat,
      lng: country.lng + dLng,
      label: project.title,
      color: mode === "hire" ? STATUS_COLORS[project.status] : CATEGORY_COLORS[project.category],
    });
  }
  const filtersActive = Boolean(filters.q || filters.category);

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

        {!profile && (
          <div className="ck-callout">
            <b>Finish your profile</b>
            <p>Tell people who you are and where you work from. You need it to post a project.</p>
            <Link href="/console/profile" className="btn btn-primary btn-sm">
              Complete profile
            </Link>
          </div>
        )}
        {params.welcome && profile && (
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
              <button type="submit" className="btn btn-ghost btn-sm">
                Search
              </button>
            </form>
            <nav className="ck-filters" aria-label="Category">
              <Link
                href={consoleHref({ mode, q: filters.q })}
                className={`chip ${!filters.category ? "chip-accent" : ""}`}
                aria-current={!filters.category ? "true" : undefined}
              >
                All
              </Link>
              {PROJECT_CATEGORIES.map((category: ProjectCategory) => (
                <Link
                  key={category}
                  href={consoleHref({ mode, q: filters.q, category })}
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
                <p>Try a broader search or another category.</p>
                <Link href="/console" className="btn btn-ghost btn-sm">
                  Clear filters
                </Link>
              </>
            ) : (
              <>
                <b>No open work yet</b>
                <p>Stelink is brand new. Be the first to post a project, or check back soon.</p>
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
          <ConsoleGlobe pins={pins} selectedId={selected?.id ?? null} hrefs={hrefs} />
        </div>
        <div className="ck-legend" aria-hidden="true">
          <span className="eyebrow">{mode === "hire" ? "Your projects by status" : "Open work by category"}</span>
          <span className="ck-legend-note">Pins show the client&apos;s country, not an exact address.</span>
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
