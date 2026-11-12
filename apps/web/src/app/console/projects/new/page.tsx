import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createProjectAction } from "@/app/actions/projects";
import { ProjectForm } from "@/components/forms/ProjectForm";
import { getDb } from "@/server/db";
import { getProfile } from "@/server/domain/profiles";
import { requireViewer } from "@/server/session";

export const metadata: Metadata = { title: "Post a project" };

export default async function NewProjectPage() {
  const viewer = await requireViewer("/console/projects/new");
  if (!(await getProfile(await getDb(), viewer.id))) redirect("/console/profile?welcome=1");

  return (
    <div className="ck-page">
      <div className="ck-sheet">
        <Link href="/console?mode=hire" className="ck-back">
          ← Back to my projects
        </Link>
        <span className="eyebrow">New project</span>
        <h1>Describe the work</h1>
        <p className="ck-lede">
          A clear brief gets better replies. Budgets are shown in US dollars; payments, when they arrive, will settle
          in USDC on Stellar.
        </p>
        <ProjectForm
          action={createProjectAction}
          initial={{}}
          mode="create"
          minDate={new Date().toISOString().slice(0, 10)}
        />
      </div>
    </div>
  );
}
