import { CATEGORY_LABELS, formatBudgetRange, STATUS_LABELS } from "@stelink/shared";
import Link from "next/link";
import type { CSSProperties } from "react";
import { publishProjectAction } from "@/app/actions/projects";
import { SubmitButton } from "@/components/forms/SubmitButton";
import { CATEGORY_COLORS, STATUS_COLORS } from "@/lib/colors";
import { countryName, formatDate } from "@/lib/format";
import type { ProjectWithClient } from "@/server/domain/projects";

/** Full brief for one project. Owners get lifecycle controls; everyone else gets the read-only view. */
export function ProjectDetail({
  project,
  isOwner,
  variant = "rail",
}: {
  project: ProjectWithClient;
  isOwner: boolean;
  variant?: "rail" | "page";
}) {
  const Heading = variant === "page" ? "h1" : "h2";
  return (
    <article className={`ck-detail ck-detail-${variant}`} aria-labelledby="detail-title">
      <div className="ck-detail-chips">
        <span className="chip chip-accent chip-dot" style={{ "--c": CATEGORY_COLORS[project.category] } as CSSProperties}>
          {CATEGORY_LABELS[project.category]}
        </span>
        <span className="chip chip-accent" style={{ "--c": STATUS_COLORS[project.status] } as CSSProperties}>
          {STATUS_LABELS[project.status]}
        </span>
        {project.isDemo && <span className="chip">Demo</span>}
        {project.isSandbox && <span className="chip">Sandbox</span>}
      </div>
      <Heading id="detail-title" className="ck-detail-title">
        {project.title}
      </Heading>
      <p className="ck-detail-client">
        {project.clientName}
        {project.clientHeadline ? ` · ${project.clientHeadline}` : ""}
      </p>

      <dl className="ck-facts">
        <div>
          <dt>Budget</dt>
          <dd className="mono">{formatBudgetRange(project.budgetMinMinor, project.budgetMaxMinor)}</dd>
        </div>
        <div>
          <dt>Deadline</dt>
          <dd>{project.deadline ? formatDate(project.deadline) : "Flexible"}</dd>
        </div>
        <div>
          <dt>Location</dt>
          <dd>
            {project.locationName && project.locationName !== countryName(project.clientCountry)
              ? `${project.locationName}, ${countryName(project.clientCountry)}`
              : countryName(project.clientCountry)}
            {project.remoteOk ? " · remote OK" : ""}
          </dd>
        </div>
        <div>
          <dt>{project.status === "draft" ? "Created" : "Posted"}</dt>
          <dd>{formatDate(project.publishedAt ?? project.createdAt)}</dd>
        </div>
      </dl>

      {project.skills.length > 0 && (
        <ul className="ck-tags" aria-label="Skills">
          {project.skills.map((skill) => (
            <li key={skill} className="tag">
              {skill}
            </li>
          ))}
        </ul>
      )}

      <h3 className="eyebrow ck-detail-sub">The brief</h3>
      <p className="ck-detail-body">{project.description}</p>

      {variant === "rail" &&
        (isOwner ? (
          <div className="ck-detail-actions">
            <Link href={`/console/projects/${project.id}`} className="btn btn-primary btn-sm">
              Open workspace
            </Link>
            {project.status === "draft" && (
              <form action={publishProjectAction}>
                <input type="hidden" name="projectId" value={project.id} />
                <SubmitButton className="btn btn-ghost btn-sm" pendingLabel="Publishing…">
                  Publish
                </SubmitButton>
              </form>
            )}
            <p className="ck-detail-note">
              {project.status === "draft"
                ? "Drafts are visible only to you."
                : project.status === "closed"
                  ? "This project is closed. Closing is final; post a new one to hire again."
                  : "Proposals, the agreement and payment live in the workspace."}
            </p>
          </div>
        ) : project.status === "published" ? (
          <div className="ck-detail-actions">
            <Link href={`/console/projects/${project.id}`} className="btn btn-primary btn-sm">
              View and send a proposal
            </Link>
          </div>
        ) : null)}
      {variant === "rail" && project.status !== "draft" && !project.isSandbox && (
        <Link href={`/projects/${project.id}`} className="ck-detail-link">
          Open shareable page →
        </Link>
      )}
    </article>
  );
}
