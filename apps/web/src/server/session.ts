import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "./auth";

export type Viewer = { id: string; name: string; email: string; /** A demo guest with no email or password. */ isGuest: boolean };

/** The signed-in user for this request, or null. Deduplicated per request. */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  // Read the request first: this marks the page as request-time rendered
  // before anything touches the database.
  const requestHeaders = await headers();
  const auth = await getAuth();
  const session = await auth.api.getSession({ headers: requestHeaders });
  if (!session) return null;
  return {
    id: session.user.id,
    name: session.user.name,
    email: session.user.email,
    isGuest: Boolean((session.user as { isAnonymous?: boolean | null }).isAnonymous),
  };
});

/** Use in pages and actions that need an account. Redirects to sign-in otherwise. */
export async function requireViewer(returnTo?: string): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) {
    redirect(returnTo ? `/sign-in?next=${encodeURIComponent(returnTo)}` : "/sign-in");
  }
  return viewer;
}

/** Only allow same-site relative paths as post-login destinations. */
export function safeNextPath(value: unknown, fallback = "/console"): string {
  if (typeof value !== "string") return fallback;
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return fallback;
  return value;
}
