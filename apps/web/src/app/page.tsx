import Link from "next/link";
import { Footer } from "@/components/landing/Footer";
import { HeroGlobe } from "@/components/landing/HeroGlobe";
import { Lifecycle } from "@/components/landing/Lifecycle";
import { Nav } from "@/components/landing/Nav";
import { Typewriter } from "@/components/landing/Typewriter";
import { getViewer } from "@/server/session";

const STEPS = [
  {
    n: "01",
    title: "Post or find real work",
    body: "A client describes a project with a scope, a budget and a deadline. Providers browse open work on a live globe and filter by what they do.",
    state: "Live",
  },
  {
    n: "02",
    title: "Get matched, with reasons",
    body: "Stelink suggests people and projects that fit, and says why in plain words. You can always search by hand. Suggestions never decide for you.",
    state: "Next",
  },
  {
    n: "03",
    title: "Agree on one clear version",
    body: "Scope, price and dates live in a single agreement that both sides accept. Any change creates a new version, so nobody argues about what was said.",
    state: "Next",
  },
  {
    n: "04",
    title: "Approve the payment yourself",
    body: "The payer reviews the amount and the recipient, then signs in their own wallet. Stelink never holds keys and no payment moves without that signature.",
    state: "Planned",
  },
];

const STELLAR = [
  {
    title: "Settles in seconds",
    body: "A Stellar payment confirms in a few seconds, so finishing the work and getting paid can happen on the same day, in any country.",
  },
  {
    title: "Costs a fraction of a cent",
    body: "Network fees are tiny and predictable, which matters when the invoice is a few hundred dollars and every percent counts.",
  },
  {
    title: "Dollars, not volatility",
    body: "Payments use USDC, a dollar stablecoin issued on Stellar. Stelink has no token of its own and never will.",
  },
  {
    title: "Verifiable by anyone",
    body: "Every payment has a public transaction record. Both sides can check it themselves instead of trusting a screenshot.",
  },
];

const STATUS = [
  { label: "Accounts and profiles", state: "live" },
  { label: "Project posting and editing", state: "live" },
  { label: "Discovery on the globe, search and filters", state: "live" },
  { label: "Proposals and versioned agreements", state: "next" },
  { label: "Explainable matching", state: "next" },
  { label: "USDC payments on Stellar testnet", state: "planned" },
  { label: "Milestone payments with Soroban", state: "later" },
] as const;

const STATE_LABEL = { live: "Live", next: "Building next", planned: "Planned", later: "Later" } as const;

export default async function LandingPage() {
  const viewer = await getViewer();
  return (
    <div className="lp">
      <Nav signedIn={Boolean(viewer)} />

      <main id="main">
        <section className="lp-hero">
          <div className="lp-hero-text">
            <span className="chip chip-accent lp-hero-chip">
              <span className="pulse" aria-hidden="true" />
              In development · testnet first
            </span>
            <h1 className="lp-h1">
              Find work<span className="dot">.</span>
              <br />
              Build trust<span className="dot">.</span>
              <br />
              <span className="lp-laser">Get paid.</span>
            </h1>
            <Typewriter
              className="lp-sub"
              text="Stelink connects freelancers and small businesses to real work, then settles it in dollars on Stellar."
            />
            <div className="lp-cta">
              <Link href={viewer ? "/console" : "/sign-up"} className="btn btn-primary">
                {viewer ? "Open the console" : "Create an account"}
              </Link>
              <Link href="/#how" className="btn btn-ghost">
                See how it works
              </Link>
            </div>
            <p className="lp-tag">Built on Stellar · Designed for a borderless world</p>
          </div>
          <div className="lp-hero-visual">
            <HeroGlobe />
          </div>
        </section>

        <div className="lp-flow-band">
          <Lifecycle />
          <p className="lp-flow-note">Filled steps work today. Hollow steps are on the roadmap.</p>
        </div>

        <section id="how" className="lp-section">
          <header className="lp-section-head">
            <span className="eyebrow">How it works</span>
            <h2>From first hello to final payment, in one place.</h2>
            <p>
              Finding the right person is only half the problem. The other half is agreeing on the work and getting
              paid across a border. Stelink treats both as one journey.
            </p>
          </header>
          <ol className="lp-steps">
            {STEPS.map((step) => (
              <li key={step.n} className="lp-step">
                <div className="lp-step-top">
                  <span className="mono lp-step-n">{step.n}</span>
                  <span className={`chip ${step.state === "Live" ? "chip-accent chip-dot" : ""}`}>{step.state}</span>
                </div>
                <h3>{step.title}</h3>
                <p>{step.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="stellar" className="lp-section">
          <header className="lp-section-head">
            <span className="eyebrow">Why Stellar</span>
            <h2>A payment network built for moving money, not speculation.</h2>
            <p>
              Stelink is designed around Stellar for the part that has to be boring and reliable: the money. You stay in
              control of your wallet from start to finish.
            </p>
          </header>
          <div className="lp-grid">
            {STELLAR.map((item) => (
              <article key={item.title} className="lp-card">
                <h3>{item.title}</h3>
                <p>{item.body}</p>
              </article>
            ))}
          </div>
          <div className="lp-principle">
            <span className="eyebrow">The rule we will not break</span>
            <p>
              AI can suggest. Only you can approve. No payment is ever started, signed or sent by software on your
              behalf.
            </p>
          </div>
        </section>

        <section id="status" className="lp-section">
          <header className="lp-section-head">
            <span className="eyebrow">Where we are</span>
            <h2>An honest status board.</h2>
            <p>
              Stelink is early. Here is exactly what works today and what does not, so you never have to guess from a
              landing page.
            </p>
          </header>
          <ul className="lp-status">
            {STATUS.map((item) => (
              <li key={item.label} className={`lp-status-row is-${item.state}`}>
                <span className="lp-status-mark" aria-hidden="true" />
                <span className="lp-status-label">{item.label}</span>
                <span className="mono lp-status-state">{STATE_LABEL[item.state]}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="lp-final">
          <h2>
            Skills should meet opportunity<span className="dot">.</span>
          </h2>
          <p>Create a profile, post a project or look around. It takes two minutes and no wallet.</p>
          <Link href={viewer ? "/console" : "/sign-up"} className="btn btn-primary">
            {viewer ? "Open the console" : "Get started"}
          </Link>
        </section>
      </main>

      <Footer />
    </div>
  );
}
