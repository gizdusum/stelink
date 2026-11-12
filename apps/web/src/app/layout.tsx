import type { Metadata, Viewport } from "next";
import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "./globals.css";
import "./landing.css";
import "./console.css";

export const metadata: Metadata = {
  title: { default: "Stelink — Find work. Build trust. Get paid.", template: "%s · Stelink" },
  description:
    "Stelink connects freelancers and small businesses to real work, with clear agreements and USDC settlement on Stellar. An independent project, in development.",
  applicationName: "Stelink",
};

// Every page reflects the signed-in user, so nothing is prerendered at build time.
export const dynamic = "force-dynamic";

export const viewport: Viewport = {
  themeColor: "#070b0d",
  colorScheme: "dark",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-scroll-behavior="smooth">
      <body>
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
