"use client";

import { useEffect, useState } from "react";

/**
 * Types a single line once, then removes the cursor. Screen readers and
 * reduced-motion users get the full sentence immediately.
 */
export function Typewriter({ text, className, speed = 22 }: { text: string; className?: string; speed?: number }) {
  const [count, setCount] = useState(text.length);
  const [typing, setTyping] = useState(false);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // Start on the next tick so the server-rendered sentence paints first.
    const timer = window.setTimeout(() => {
      setCount(0);
      setTyping(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [text]);

  useEffect(() => {
    if (!typing) return;
    if (count >= text.length) {
      const timer = window.setTimeout(() => setTyping(false), 500);
      return () => window.clearTimeout(timer);
    }
    const timer = window.setTimeout(() => setCount((value) => value + 1), speed);
    return () => window.clearTimeout(timer);
  }, [count, typing, text, speed]);

  return (
    <p className={className}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {text.slice(0, Math.max(0, count - 1))}
        {count > 0 && (
          <span className={typing ? "tw-flash" : undefined} key={count}>
            {text.slice(count - 1, count)}
          </span>
        )}
        {typing && <span className="tw-cursor" />}
        {/* Reserve the final height so the layout does not jump while typing. */}
        <span className="tw-ghost">{text.slice(count)}</span>
      </span>
    </p>
  );
}
