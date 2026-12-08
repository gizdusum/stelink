/**
 * Reads a kickoff from a datetime-local value ("2026-12-15T10:00") and the
 * browser's offset in minutes, as Date#getTimezoneOffset returns it
 * (Istanbul is -180). Empty means no kickoff; anything malformed gives an
 * invalid date, which the domain rejects with a clear message.
 */
export function parseKickoff(local: string, offsetMinutes: string): Date | null {
  const value = local.trim();
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  const offset = Number(offsetMinutes);
  if (!match || !Number.isInteger(offset) || Math.abs(offset) > 14 * 60) return new Date(Number.NaN);
  const [y, mo, d, h, mi] = match.slice(1).map(Number) as [number, number, number, number, number];
  return new Date(Date.UTC(y, mo - 1, d, h, mi) + offset * 60_000);
}

/** A kickoff in the viewer's own time zone, for example "Tue 15 Dec, 10:00 (Europe/Istanbul)". */
export function formatKickoff(date: Date, timeZone?: string | null): string {
  const zone = timeZone && isZone(timeZone) ? timeZone : "UTC";
  const text = new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: zone,
  }).format(date);
  return `${text} (${zone})`;
}

function isZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}
