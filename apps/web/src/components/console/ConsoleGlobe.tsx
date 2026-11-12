"use client";

import { useRouter } from "next/navigation";
import { Globe, type GlobePin } from "@/components/globe/Globe";

/** The console globe. Selecting a pin navigates to the same URL the list links to. */
export function ConsoleGlobe({
  pins,
  selectedId,
  hrefs,
}: {
  pins: GlobePin[];
  selectedId: string | null;
  hrefs: Record<string, string>;
}) {
  const router = useRouter();
  return (
    <Globe
      pins={pins}
      selectedId={selectedId}
      initialCenter={[25, 24]}
      onSelect={(id) => {
        const href = hrefs[id];
        if (href) router.push(href, { scroll: false });
      }}
    />
  );
}
