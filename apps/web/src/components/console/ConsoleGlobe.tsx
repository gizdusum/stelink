"use client";

import { useRouter } from "next/navigation";
import { Globe, type GlobeFocus, type GlobePin } from "@/components/globe/Globe";

/** The console globe. Selecting a pin navigates to the same URL the list links to. */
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
  return (
    <Globe
      pins={pins}
      selectedId={selectedId}
      focus={focus}
      seal
      controls
      initialCenter={[25, 24]}
      onSelect={(id) => {
        const href = hrefs[id];
        if (href) router.push(href, { scroll: false });
      }}
    />
  );
}
