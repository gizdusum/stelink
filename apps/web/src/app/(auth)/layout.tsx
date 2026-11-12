import Link from "next/link";
import { Lifecycle } from "@/components/landing/Lifecycle";
import { RiverBackground } from "@/components/landing/RiverBackground";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="auth">
      <RiverBackground className="auth-river" />
      <header className="auth-top">
        <Link href="/" className="wordmark auth-brand" aria-label="Stelink home">
          stelink<span className="dot">.</span>
        </Link>
      </header>
      <main id="main" className="auth-main">
        {children}
      </main>
      <footer className="auth-foot">
        <Lifecycle />
      </footer>
    </div>
  );
}
