"use client";

import { useRouter } from "next/navigation";
import { CityPicker } from "@/components/forms/CityPicker";

/** Picks a city to fly the globe to and list nearby work. */
export function CityJump({ hrefBase, initial }: { hrefBase: string; initial: { id: string; label: string } | null }) {
  const router = useRouter();
  return (
    <CityPicker
      label="Find work near a city"
      hideLabel
      placeholder="Fly to a city: Istanbul, Lagos, Toronto…"
      initial={initial}
      onPick={(city) => {
        if (!city) return;
        const joiner = hrefBase.includes("?") ? "&" : "?";
        router.push(`${hrefBase}${joiner}city=${city.id}`, { scroll: false });
      }}
    />
  );
}
