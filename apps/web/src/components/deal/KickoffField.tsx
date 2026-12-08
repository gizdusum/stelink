"use client";

import { useEffect, useRef } from "react";

/** Three days out at 10:00 in the browser's own time, as a datetime-local value. */
function defaultKickoff(now = new Date()): string {
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 3, 10, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}T10:00`;
}

/**
 * The kickoff meeting the client proposes when accepting a proposal. It
 * becomes part of the agreement terms and is confirmed once the payment lands.
 */
export function KickoffField({ id }: { id: string }) {
  const input = useRef<HTMLInputElement>(null);
  const offset = useRef<HTMLInputElement>(null);
  const syncOffset = () => {
    if (!input.current || !offset.current) return;
    const chosen = new Date(input.current.value);
    // The offset of the chosen day, so a date across a daylight-saving change is still right.
    offset.current.value = String(Number.isNaN(chosen.getTime()) ? new Date().getTimezoneOffset() : chosen.getTimezoneOffset());
  };
  useEffect(() => {
    if (input.current && !input.current.value) input.current.value = defaultKickoff();
    syncOffset();
  }, []);
  return (
    <div className="ws-kickoff">
      <label htmlFor={id}>Kickoff meeting</label>
      <input ref={input} id={id} name="kickoff" type="datetime-local" className="input" onChange={syncOffset} />
      <input ref={offset} type="hidden" name="kickoffOffset" defaultValue="0" />
    </div>
  );
}
