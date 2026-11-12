import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/forms/AuthForm";
import { getViewer } from "@/server/session";

export const metadata: Metadata = { title: "Create account" };

export default async function SignUpPage() {
  if (await getViewer()) redirect("/console");
  return (
    <section className="auth-card" aria-labelledby="auth-title">
      <span className="eyebrow">Two minutes, no wallet needed</span>
      <h1 id="auth-title">Create your account</h1>
      <p className="auth-lede">One account works for both hiring and offering your services.</p>
      <AuthForm mode="sign-up" />
    </section>
  );
}
