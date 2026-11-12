import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ProjectDetail } from "@/components/console/ProjectDetail";
import { Footer } from "@/components/landing/Footer";
import { Nav } from "@/components/landing/Nav";
import { consoleHref } from "@/lib/format";
import { getDb } from "@/server/db";
import { getProjectForViewer } from "@/server/domain/projects";
import { getViewer } from "@/server/session";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const viewer = await getViewer();
  const project = await getProjectForViewer(await getDb(), viewer?.id ?? null, id);
  if (!project) return { title: "Project not found" };
  return { title: project.title, description: project.description.slice(0, 155) };
}

export default async function ProjectPage({ params }: Props) {
  const { id } = await params;
  const viewer = await getViewer();
  const project = await getProjectForViewer(await getDb(), viewer?.id ?? null, id);
  if (!project) notFound();
  const isOwner = viewer?.id === project.clientId;

  return (
    <div className="lp">
      <Nav signedIn={Boolean(viewer)} />
      <main id="main" className="pp">
        <ProjectDetail project={project} isOwner={isOwner} variant="page" />
        <div className="pp-cta">
          {viewer ? (
            <Link href={consoleHref({ mode: isOwner ? "hire" : "work", p: project.id })} className="btn btn-primary">
              Open in console
            </Link>
          ) : (
            <>
              <Link href={`/sign-up`} className="btn btn-primary">
                Create an account
              </Link>
              <Link href={`/sign-in?next=${encodeURIComponent(`/projects/${project.id}`)}`} className="btn btn-ghost">
                Sign in
              </Link>
            </>
          )}
        </div>
      </main>
      <Footer />
    </div>
  );
}
