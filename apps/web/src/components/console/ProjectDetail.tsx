import { CATEGORY_LABELS, formatBudgetRange, STATUS_LABELS } from "@stelink/shared";
import Link from "next/link";
import type { CSSProperties } from "react";
import { closeProjectAction, publishProjectAction } from "@/app/actions/projects";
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
            {countryName(project.clientCountry)}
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

      {isOwner ? (
        <div className="ck-detail-actions">
          {project.status !== "closed" && (
            <Link href={`/console/projects/${project.id}/edit`} className="btn btn-ghost btn-sm">
              Edit
            </Link>
          )}
          {project.status === "draft" && (
            <form action={publishProjectAction}>
              <input type="hidden" name="projectId" value={project.id} />
              <SubmitButton className="btn btn-primary btn-sm" pendingLabel="Publishing…">
                Publish
              </SubmitButton>
            </form>
          )}
          {project.status === "published" && (
            <form action={closeProjectAction}>
              <input type="hidden" name="projectId" value={project.id} />
              <SubmitButton className="btn btn-danger btn-sm" pendingLabel="Closing…">
                Close project
              </SubmitButton>
            </form>
          )}
          {project.status === "draft" && <p className="ck-detail-note">Drafts are visible only to you.</p>}
          {project.status === "closed" && (
            <p className="ck-detail-note">This project is closed. Closing is final; post a new one to hire again.</p>
          )}
        </div>
      ) : (
        <div className="ck-next">
          <span className="eyebrow">What happens next</span>
          <p>
            Sending a proposal is the next feature we are building. For now you can read the full brief and share this
            page.
          </p>
        </div>
      )}
      {variant === "rail" && project.status !== "draft" && (
        <Link href={`/projects/${project.id}`} className="ck-detail-link">
          Open shareable page →
        </Link>
      )}
    </article>
  );
}
