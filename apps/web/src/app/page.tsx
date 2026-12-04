import { FAUCETS } from "@stelink/stellar/config";
import Link from "next/link";
import { DemoButton } from "@/components/landing/DemoButton";
import { Footer } from "@/components/landing/Footer";
import { HeroGlobe } from "@/components/landing/HeroGlobe";
import { Lifecycle } from "@/components/landing/Lifecycle";
import { Nav } from "@/components/landing/Nav";
import { RiverBackground } from "@/components/landing/RiverBackground";
import { Typewriter } from "@/components/landing/Typewriter";
import { getViewer } from "@/server/session";

const STEPS = [
  {
    n: "01",
    title: "Post or find real work",
    body: "A client describes a project with a scope, a budget and a deadline. Providers explore open work on a live globe, fly to a city and filter by what they do.",
  },
  {
    n: "02",
    title: "Get matched, with reasons",
    body: "Stelink ranks people by what they and you actually wrote: skills, field, languages, time zones. Every point is listed, and you can always search by hand.",
  },
  {
    n: "03",
    title: "Agree on one clear version",
    body: "Price, scope and delivery time live in a single agreement that both sides accept. The asset and its issuer are pinned at that moment, so nothing can be swapped later.",
  },
  {
    n: "04",
    title: "Approve the payment yourself",
    body: "The payer reviews the exact transaction, then signs it in their own wallet. Stelink never holds keys, and confirms the result by reading the public ledger.",
  },
];

const DEMO_STEPS = [
  "Enter the demo. No email, no password, no install.",
  "Post the sample project. Demo providers reply with proposals right away.",
  "Accept one. That creates the agreement both sides are bound to.",
  "Ask the globe in plain words, for example: developer jobs in Los Angeles. It flies there and marks what it finds.",
  "Connect a Stellar testnet wallet, review the transaction and sign it with test XLM.",
  "Open the transaction on a public explorer and check it yourself.",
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
    body: "Agreements are priced in USDC. If the payer holds another asset, Stellar's built-in exchange converts it in the same transaction and the recipient still receives the exact amount.",
  },
  {
    title: "Verifiable by anyone",
    body: "Every payment has a public transaction record, and every accepted agreement leaves a fingerprint in a Soroban contract. Both sides can check them instead of trusting a screenshot.",
  },
];

const STATUS = [
  { label: "Accounts, profiles and a no-signup demo", state: "live" },
  { label: "Project posting, discovery on the globe, city search", state: "live" },
  { label: "Explainable matching and proposals", state: "live" },
  { label: "Agreements accepted by both sides", state: "live" },
  { label: "USDC payments on Stellar testnet, verified on the ledger", state: "live" },
  { label: "Agreement fingerprints recorded in a Soroban contract", state: "live" },
  { label: "Market check and local currency from the Reflector oracle", state: "live" },
  { label: "Messaging, email verification, reputation", state: "next" },
  { label: "Milestone payments with Soroban, after a security review", state: "later" },
  { label: "Mainnet and real funds, after legal and security review", state: "later" },
] as const;

const STATE_LABEL = { live: "Live on testnet", next: "Building next", planned: "Planned", later: "Later" } as const;

export default async function LandingPage() {
  const viewer = await getViewer();
  return (
    <div className="lp">
      <RiverBackground className="lp-river" />
      <div className="lp-veil" aria-hidden="true" />
      <Nav signedIn={Boolean(viewer)} />

      <main id="main">
        <section className="lp-hero">
          <div className="lp-hero-text">
            <span className="chip chip-accent lp-hero-chip">
              <span className="pulse" aria-hidden="true" />
              Live on Stellar testnet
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
              {viewer ? (
                <Link href="/console" className="btn btn-primary btn-lg">
                  Open the console
                </Link>
              ) : (
                <DemoButton className="btn btn-primary btn-lg">Enter the demo</DemoButton>
              )}
              <Link href="/#how" className="btn btn-ghost btn-lg">
                See how it works
              </Link>
            </div>
            <p className="lp-tag">
              No sign-up needed · test funds only
              {!viewer && (
                <>
                  {" · "}
                  <Link href="/sign-up">or create an account</Link>
                </>
              )}
            </p>
          </div>
          <div className="lp-hero-visual">
            <HeroGlobe />
          </div>
        </section>

        <div className="lp-flow-band">
          <Lifecycle />
          <p className="lp-flow-note">Built on Stellar · Designed for a borderless world</p>
        </div>

        <section id="demo" className="lp-section">
          <div className="lp-demo">
            <header className="lp-section-head">
              <span className="eyebrow">Try it in two minutes</span>
              <h2>The whole journey, end to end, with test funds.</h2>
              <p>
                The demo runs on the real product and the real Stellar testnet. The people who answer you are sample
                profiles, and they are labelled as demo everywhere.
              </p>
              {viewer ? (
                <Link href="/console" className="btn btn-primary">
                  Open the console
                </Link>
              ) : (
                <DemoButton>Enter the demo</DemoButton>
              )}
              <p className="lp-faucets">
                Need test tokens for your own wallet?{" "}
                <a href={FAUCETS.friendbotLab} target="_blank" rel="noreferrer noopener">
                  Test XLM from Friendbot ↗
                </a>
                <a href={FAUCETS.circleUsdc} target="_blank" rel="noreferrer noopener">
                  Test USDC from Circle ↗
                </a>
                <a href={FAUCETS.freighter} target="_blank" rel="noreferrer noopener">
                  Freighter wallet ↗
                </a>
              </p>
            </header>
            <ol className="lp-demo-steps">
              {DEMO_STEPS.map((step, index) => (
                <li key={step}>
                  <span className="mono" aria-hidden="true">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  {step}
                </li>
              ))}
            </ol>
          </div>
        </section>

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
                  <span className="chip chip-accent chip-dot">Live</span>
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
              control of your wallet from start to finish, and Stelink has no token of its own.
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
              Software can suggest. Only you can approve. No payment is ever started, signed or sent on your behalf.
            </p>
          </div>
        </section>

        <section id="status" className="lp-section">
          <header className="lp-section-head">
            <span className="eyebrow">Where we are</span>
            <h2>An honest status board.</h2>
            <p>
              Stelink is early and runs on testnet only. Here is exactly what works today and what does not, so you
              never have to guess from a landing page.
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
          <p>Walk through a full deal with test funds. It takes two minutes and no wallet install.</p>
          {viewer ? (
            <Link href="/console" className="btn btn-primary btn-lg">
              Open the console
            </Link>
          ) : (
            <DemoButton className="btn btn-primary btn-lg">Enter the demo</DemoButton>
          )}
        </section>
      </main>

      <Footer />
    </div>
  );
}
