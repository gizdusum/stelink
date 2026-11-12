"use client";

import { useEffect, useId, useRef, useState } from "react";

export type CityOption = { id: string; name: string; country: string; lat: number; lng: number };

type Props = {
  /** Form field name for the chosen city id. Omit when used only for navigation. */
  name?: string;
  label: string;
  hideLabel?: boolean;
  placeholder?: string;
  initial?: { id: string; label: string } | null;
  onPick?: (city: CityOption | null) => void;
};

/** Type-ahead over the bundled city list. Works with keyboard and screen readers. */
export function CityPicker({ name, label, hideLabel, placeholder = "Start typing a city", initial = null, onPick }: Props) {
  const inputId = useId();
  const listId = useId();
  const [text, setText] = useState(initial?.label ?? "");
  const [chosenId, setChosenId] = useState(initial?.id ?? "");
  const [options, setOptions] = useState<CityOption[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const request = useRef(0);
  // The query the current options answer; until it matches, the list is still loading.
  const [answered, setAnswered] = useState("");

  useEffect(() => {
    const query = text.trim();
    if (!open || query.length < 2) return;
    const ticket = ++request.current;
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/cities?q=${encodeURIComponent(query)}`);
        const body = (await response.json()) as { results: CityOption[] };
        if (ticket === request.current) {
          setOptions(body.results);
          setActive(0);
          setAnswered(query);
        }
      } catch {
        if (ticket === request.current) {
          setOptions([]);
          setAnswered(query);
        }
      }
    }, 160);
    return () => window.clearTimeout(timer);
  }, [text, open]);

  function pick(city: CityOption) {
    setText(`${city.name}, ${city.country}`);
    setChosenId(city.id);
    setOpen(false);
    onPick?.(city);
  }

  const showList = open && text.trim().length >= 2;

  return (
    <div className="field city-picker">
      <label htmlFor={inputId} className={hideLabel ? "sr-only" : undefined}>
        {label}
      </label>
      {name && <input type="hidden" name={name} value={chosenId} />}
      <input
        id={inputId}
        className="input"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList && options[active] ? `${listId}-${active}` : undefined}
        autoComplete="off"
        placeholder={placeholder}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          setOpen(true);
          if (chosenId) {
            setChosenId("");
            onPick?.(null);
          }
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 120)}
        onKeyDown={(event) => {
          if (!showList) return;
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setActive((value) => Math.min(value + 1, options.length - 1));
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setActive((value) => Math.max(value - 1, 0));
          } else if (event.key === "Enter" && options[active]) {
            event.preventDefault();
            pick(options[active]);
          } else if (event.key === "Escape") {
            setOpen(false);
          }
        }}
      />
      {showList && (
        <ul id={listId} role="listbox" className="city-list">
          {answered !== text.trim() && options.length === 0 ? (
            <li className="city-none">Searching…</li>
          ) : options.length === 0 ? (
            <li className="city-none">No city found. Only larger cities are listed.</li>
          ) : (
            options.map((city, index) => (
              <li
                key={city.id}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={index === active}
                className={index === active ? "is-active" : undefined}
                onMouseDown={(event) => {
                  event.preventDefault();
                  pick(city);
                }}
                onMouseEnter={() => setActive(index)}
              >
                <b>{city.name}</b>
                <span>{city.country}</span>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
