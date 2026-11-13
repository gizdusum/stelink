"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { askAction } from "@/app/actions/ask";
import { Globe, type GlobeArc, type GlobeFocus, type GlobePin } from "@/components/globe/Globe";
import { CATEGORY_COLORS, COLORS } from "@/lib/colors";
import type { AskAnswer, AskItem } from "@/server/domain/ask";
import { ASK_EVENT } from "./RailSearch";

const EXAMPLES = [
  "I'm a developer in Los Angeles looking for work",
  "Design jobs near Istanbul",
  "Hire a translator in São Paulo",
];

const RAD = Math.PI / 180;

// On wide screens the results take over the right-hand rail; below that they sit under the globe.
const WIDE = "(min-width: 1181px)";
function subscribeWide(notify: () => void) {
  const query = window.matchMedia(WIDE);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
}

function colourOf(item: AskItem): string {
  return item.category && item.category in CATEGORY_COLORS
    ? CATEGORY_COLORS[item.category as keyof typeof CATEGORY_COLORS]
    : COLORS.mint;
}

/** Results that share a city are fanned out in a small ring so each star can be reached. */
function place(items: AskItem[]): Map<string, { lat: number; lng: number }> {
  const groups = new Map<string, AskItem[]>();
  for (const item of items) {
    const key = `${item.lat.toFixed(1)},${item.lng.toFixed(1)}`;
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  const spots = new Map<string, { lat: number; lng: number }>();
  for (const group of groups.values()) {
    group.forEach((item, index) => {
      const angle = (index / group.length) * Math.PI * 2 + 0.6;
      const radius = 0.5;
      spots.set(item.id, {
        lat: item.lat + Math.sin(angle) * radius,
        lng: item.lng + (Math.cos(angle) * radius) / Math.max(0.3, Math.cos(item.lat * RAD)),
      });
    });
  }
  return spots;
}

function detailLines(item: AskItem, origin: AskAnswer["origin"]): string[] {
  const lines = [item.place + (item.isDemo ? " · demo" : "")];
  if (item.km !== null && origin) lines.push(item.km < 15 ? `In ${origin.name}` : `${item.km.toLocaleString("en-US")} km from ${origin.name}`);
  if (item.skills.length > 0) lines.push(item.skills.join(" · "));
  return lines;
}

/**
 * The console globe with a plain-language search on top of it. Searching never
 * leaves the page: the globe flies to the place, and beams run from it to
 * every result, each marked with a star that can be hovered or selected.
 */
export function ConsoleGlobe({
  pins,
  selectedId,
  hrefs,
  focus,
}: {
  pins: GlobePin[];
  selectedId: string | null;
  hrefs: Record<string, string>;
  focus: GlobeFocus | null;
}) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [answer, setAnswer] = useState<AskAnswer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const listRef = useRef<HTMLOListElement>(null);
  const wide = useSyncExternalStore(subscribeWide, () => window.matchMedia(WIDE).matches, () => false);

  function ask(query: string) {
    const trimmed = query.trim();
    if (!trimmed || pending) return;
    setText(trimmed);
    setError(null);
    startTransition(async () => {
      const result = await askAction(trimmed);
      if (result.ok) {
        setAnswer(result.data);
        setPicked(null);
      } else {
        setError(result.message);
      }
    });
  }

  // The search box in the left rail asks through the same path.
  const askRef = useRef(ask);
  useEffect(() => {
    askRef.current = ask;
  });
  useEffect(() => {
    const onAsk = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      if (typeof detail === "string") askRef.current(detail);
    };
    window.addEventListener(ASK_EVENT, onAsk);
    return () => window.removeEventListener(ASK_EVENT, onAsk);
  }, []);

  function clear() {
    setAnswer(null);
    setPicked(null);
    setError(null);
    setText("");
  }

  const scene = useMemo(() => {
    if (!answer) return null;
    const spots = place(answer.items);
    const stars: GlobePin[] = answer.items.map((item) => {
      const spot = spots.get(item.id) ?? item;
      return {
        id: item.id,
        lat: spot.lat,
        lng: spot.lng,
        color: colourOf(item),
        label: item.title,
        shape: "star",
        detail: { title: item.title, meta: item.meta, lines: detailLines(item, answer.origin) },
      };
    });
    const origin = answer.origin;
    const beams: GlobeArc[] = origin
      ? stars.map((star) => ({ from: [origin.lng, origin.lat], to: [star.lng, star.lat], color: star.color, laser: true }))
      : [];
    let flyTo: GlobeFocus | null = null;
    if (origin) {
      const farthest = Math.max(70, ...answer.items.map((item) => item.km ?? 0));
      const angle = Math.min(80, farthest / 111 + 0.9);
      const zoom = angle > 55 ? 1 : Math.max(1.4, Math.min(7, 0.6 / Math.sin(angle * RAD)));
      flyTo = { lat: origin.lat, lng: origin.lng, zoom, label: origin.name };
    }
    return { stars, beams, flyTo };
  }, [answer]);

  const pickedItem = answer?.items.find((item) => item.id === picked) ?? null;

  const slot = wide && typeof document !== "undefined" ? document.getElementById("ask-slot") : null;
  const results =
    answer && answer.items.length > 0 ? (
      <div className={`ask-panel ${wide && slot ? "in-rail" : ""}`}>
        <div className="ask-panel-head">
          <span className="eyebrow">{answer.understood.intent === "hire" ? "Providers" : "Open work"}{answer.origin ? ` · ${answer.origin.name}` : ""}</span>
          <button type="button" className="ask-clear" onClick={clear}>
            Clear search
          </button>
        </div>
        <ol className="ask-results" ref={listRef} aria-label="Search results">
            {answer.items.map((item) => {
              const open = item.id === picked;
              return (
                <li key={item.id} data-id={item.id} className={open ? "is-open" : undefined} style={{ "--c": colourOf(item) } as CSSProperties}>
                  <button
                    type="button"
                    className="ask-row"
                    aria-expanded={open}
                    onClick={() => setPicked(open ? null : item.id)}
                    onMouseEnter={() => setPicked(item.id)}
                  >
                    <span className="ask-row-star" aria-hidden="true">
                      ★
                    </span>
                    <span className="ask-row-text">
                      <b>{item.title}</b>
                      <i>{item.meta}</i>
                      <span>
                        {item.place}
                        {item.isDemo ? " · demo" : ""}
                        {item.km !== null && answer.origin ? ` · ${item.km < 15 ? "in town" : `${item.km.toLocaleString("en-US")} km`}` : ""}
                      </span>
                    </span>
                  </button>
                  {open && (
                    <div className="ask-more">
                      {item.skills.length > 0 && (
                        <ul className="ck-tags" aria-label="Skills">
                          {item.skills.map((skill) => (
                            <li key={skill} className={`tag ${item.matchedSkills.includes(skill) ? "tag-hit" : ""}`}>
                              {skill}
                            </li>
                          ))}
                        </ul>
                      )}
                      {item.kind === "project" ? (
                        <Link href={`/console/projects/${item.id}`} className="btn btn-primary btn-sm">
                          Open brief and send a proposal →
                        </Link>
                      ) : (
                        <Link href="/console/projects/new" className="btn btn-primary btn-sm">
                          Post a project to hear from them →
                        </Link>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
      </div>
    ) : null;

  return (
    <>
      <Globe
        pins={scene ? scene.stars : pins}
        arcs={scene?.beams}
        selectedId={scene ? picked : selectedId}
        focus={scene ? scene.flyTo : focus}
        seal
        controls
        initialCenter={[25, 24]}
        onSelect={(id) => {
          if (scene) {
            setPicked(id);
            listRef.current?.querySelector(`[data-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "nearest" });
            return;
          }
          const href = hrefs[id];
          if (href) router.push(href, { scroll: false });
        }}
      />

      <div className="ask">
        <form
          className="ask-bar"
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            ask(text);
          }}
        >
          <span className="ask-star" aria-hidden="true">
            ✦
          </span>
          <label htmlFor="ask" className="sr-only">
            Describe what you are looking for
          </label>
          <input
            id="ask"
            className="ask-input"
            placeholder="Say it in your own words: “I’m a developer in Los Angeles looking for work”"
            value={text}
            maxLength={200}
            autoComplete="off"
            onChange={(event) => setText(event.target.value)}
          />
          {answer && (
            <button type="button" className="ask-clear" onClick={clear}>
              Clear
            </button>
          )}
          <button type="submit" className="btn btn-primary btn-sm" disabled={pending || text.trim().length < 2}>
            {pending ? "Searching…" : "Search"}
          </button>
        </form>

        {!answer && !error && (
          <div className="ask-examples">
            <span className="eyebrow">Try</span>
            {EXAMPLES.map((example) => (
              <button key={example} type="button" className="chip" onClick={() => ask(example)} disabled={pending}>
                {example}
              </button>
            ))}
          </div>
        )}
        {error && (
          <p className="notice notice-error" role="alert">
            {error}
          </p>
        )}
        {answer && (
          <p className="ask-summary" role="status" aria-live="polite">
            <b>{answer.summary}</b>
            <span>
              Understood: {answer.understood.intent === "hire" ? "hiring" : "looking for work"}
              {answer.understood.category ? ` · ${answer.understood.category}` : ""}
              {answer.understood.skills.length > 0 ? ` · ${answer.understood.skills.join(", ")}` : ""}
              {answer.understood.keywords.length > 0 ? ` · “${answer.understood.keywords[0]}”` : ""}
              {answer.understood.city ? ` · ${answer.understood.city}` : " · no city named"}
            </span>
          </p>
        )}
      </div>

      {results && (wide && slot ? createPortal(results, slot) : results)}
      {pickedItem && <span className="sr-only" role="status">{`Selected ${pickedItem.title}`}</span>}
    </>
  );
}
