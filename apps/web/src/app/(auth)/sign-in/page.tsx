import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/forms/AuthForm";
import { getViewer, safeNextPath } from "@/server/session";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const destination = safeNextPath(next);
  if (await getViewer()) redirect(destination);
  return (
    <section className="auth-card" aria-labelledby="auth-title">
      <span className="eyebrow">Welcome back</span>
      <h1 id="auth-title">Sign in to Stelink</h1>
      <p className="auth-lede">Pick up where you left off.</p>
      <AuthForm mode="sign-in" next={next ? destination : undefined} />
    </section>
  );
}
