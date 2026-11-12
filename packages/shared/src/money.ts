// Monetary amounts are handled as integer minor units (cents). Never use
// floating-point arithmetic on amounts.

const AMOUNT_PATTERN = /^\d{1,9}(\.\d{1,2})?$/;

/** Largest amount accepted, in minor units (9,999,999.99). */
export const MAX_AMOUNT_MINOR = 999_999_999;

/**
 * Parses a user-entered decimal string such as "1200" or "1200.50" into minor
 * units. Returns null when the input is not a plain non-negative decimal with
 * at most two fraction digits.
 */
export function parseAmountToMinor(input: string): number | null {
  const value = input.trim().replace(/,/g, "");
  if (!AMOUNT_PATTERN.test(value)) return null;
  const [whole = "0", fraction = ""] = value.split(".");
  const minor = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(minor) || minor > MAX_AMOUNT_MINOR) return null;
  return minor;
}

/** Formats minor units as a plain decimal string, e.g. 120050 -> "1200.50". */
export function minorToDecimalString(minor: number): string {
  if (!Number.isSafeInteger(minor) || minor < 0) throw new RangeError("invalid minor amount");
  const whole = Math.trunc(minor / 100);
  const fraction = String(minor % 100).padStart(2, "0");
  return `${whole}.${fraction}`;
}

/** Formats minor units for display, e.g. 120050 -> "$1,200.50", 120000 -> "$1,200". */
export function formatUsd(minor: number): string {
  const whole = Math.trunc(minor / 100);
  const fraction = minor % 100;
  const grouped = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return fraction === 0 ? `$${grouped}` : `$${grouped}.${String(fraction).padStart(2, "0")}`;
}

export function formatBudgetRange(minMinor: number, maxMinor: number): string {
  return minMinor === maxMinor ? formatUsd(minMinor) : `${formatUsd(minMinor)} – ${formatUsd(maxMinor)}`;
}
