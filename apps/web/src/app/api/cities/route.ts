import { searchCities } from "@stelink/shared/cities";
import { findCountry } from "@stelink/shared";
import { NextResponse } from "next/server";

/** City search for the picker. Public reference data, no account needed. */
export function GET(request: Request) {
  const query = (new URL(request.url).searchParams.get("q") ?? "").slice(0, 60);
  const results = searchCities(query, 8).map((city) => ({
    id: city.id,
    name: city.name,
    country: findCountry(city.country)?.name ?? city.country,
    lat: city.lat,
    lng: city.lng,
  }));
  return NextResponse.json({ results }, { headers: { "Cache-Control": "public, max-age=3600" } });
}
