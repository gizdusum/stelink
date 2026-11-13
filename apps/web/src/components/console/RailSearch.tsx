"use client";

import { useState } from "react";

/** The globe listens for this event and runs the search in place. */
export const ASK_EVENT = "stelink:ask";

/** A search box in the left rail. It drives the same search as the bar over the globe. */
export function RailSearch({ mode }: { mode: "work" | "hire" }) {
  const [text, setText] = useState("");
  return (
    <form
      className="ck-search"
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        if (text.trim().length >= 2) window.dispatchEvent(new CustomEvent(ASK_EVENT, { detail: text.trim() }));
      }}
    >
      <label htmlFor="rail-q" className="sr-only">
        Search work or providers
      </label>
      <input
        id="rail-q"
        className="input"
        value={text}
        maxLength={200}
        autoComplete="off"
        onChange={(event) => setText(event.target.value)}
        placeholder={mode === "hire" ? "Search providers: designer near Berlin" : "Search work: React jobs in London"}
      />
      <button type="submit" className="btn btn-ghost btn-sm" disabled={text.trim().length < 2}>
        Search
      </button>
    </form>
  );
}
