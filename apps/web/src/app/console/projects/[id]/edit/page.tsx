import { minorToDecimalString } from "@stelink/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { updateProjectAction } from "@/app/actions/projects";
import { ProjectForm } from "@/components/forms/ProjectForm";
import { consoleHref } from "@/lib/format";
import { getDb } from "@/server/db";
import { getProjectForViewer } from "@/server/domain/projects";
import { requireViewer } from "@/server/session";

export const metadata: Metadata = { title: "Edit project" };

export default async function EditProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const viewer = await requireViewer(`/console/projects/${id}/edit`);
  const project = await getProjectForViewer(await getDb(), viewer.id, id);
  // Non-owners get the same 404 as a missing project.
  if (!project || project.clientId !== viewer.id) notFound();

  const back = consoleHref({ mode: "hire", p: project.id });
  if (project.status === "closed") {
    return (
      <div className="ck-page">
        <div className="ck-sheet">
          <Link href={back} className="ck-back">
            ← Back to project
          </Link>
          <span className="eyebrow">Closed</span>
          <h1>This project can no longer be edited</h1>
          <p className="ck-lede">Closing is final. Post a new project if you want to hire again.</p>
        </div>
      </div>
    );
  }

  const strip = (value: string) => value.replace(/\.00$/, "");
  return (
    <div className="ck-page">
      <div className="ck-sheet">
        <Link href={back} className="ck-back">
          ← Back to project
        </Link>
        <span className="eyebrow">{project.status === "draft" ? "Draft" : "Open project"}</span>
        <h1>Edit project</h1>
        <p className="ck-lede">Changes are saved to the same project and show up immediately.</p>
        <ProjectForm
          action={updateProjectAction.bind(null, project.id)}
          mode="edit"
          minDate={new Date().toISOString().slice(0, 10)}
          initial={{
            title: project.title,
            description: project.description,
            category: project.category,
            budgetMin: strip(minorToDecimalString(project.budgetMinMinor)),
            budgetMax: strip(minorToDecimalString(project.budgetMaxMinor)),
            deadline: project.deadline ?? "",
            skills: project.skills.join(", "),
            remoteOk: String(project.remoteOk),
          }}
        />
      </div>
    </div>
  );
}
