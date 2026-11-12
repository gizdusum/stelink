import { CATEGORY_LABELS, formatBudgetRange, STATUS_LABELS } from "@stelink/shared";
import Link from "next/link";
import type { CSSProperties } from "react";
import { CATEGORY_COLORS, STATUS_COLORS } from "@/lib/colors";
import { countryName, formatDate } from "@/lib/format";
import type { ProjectWithClient } from "@/server/domain/projects";

export function ProjectCard({
  project,
  href,
  selected,
  showStatus,
}: {
  project: ProjectWithClient;
  href: string;
  selected: boolean;
  showStatus: boolean;
}) {
  const color = showStatus ? STATUS_COLORS[project.status] : CATEGORY_COLORS[project.category];
  return (
    <Link
      href={href}
      scroll={false}
      className={`ck-card ${selected ? "is-selected" : ""}`}
      aria-current={selected ? "true" : undefined}
      style={{ "--c": color } as CSSProperties}
    >
      <span className="ck-card-top">
        <span className="chip chip-accent chip-dot">
          {showStatus ? STATUS_LABELS[project.status] : CATEGORY_LABELS[project.category]}
        </span>
        <span className="mono ck-card-budget">{formatBudgetRange(project.budgetMinMinor, project.budgetMaxMinor)}</span>
      </span>
      <span className="ck-card-title">{project.title}</span>
      <span className="ck-card-meta">
        {showStatus
          ? `${CATEGORY_LABELS[project.category]} · updated ${formatDate(project.updatedAt)}`
          : `${project.clientName} · ${project.locationName ?? countryName(project.clientCountry)}`}
        {project.isDemo ? " · demo" : ""}
      </span>
    </Link>
  );
}
