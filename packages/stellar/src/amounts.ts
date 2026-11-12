// Stellar amounts are decimal strings with up to seven fraction digits.
// All arithmetic here is done in integer stroops (1e-7) with bigint.

const STROOPS_PER_UNIT = 10_000_000n;
const AMOUNT = /^\d{1,12}(\.\d{1,7})?$/;

/** 123456 cents -> "1234.5600000" */
export function minorToStellarAmount(minor: number): string {
  if (!Number.isSafeInteger(minor) || minor <= 0) throw new RangeError("amount must be a positive integer of cents");
  return stroopsToAmount(BigInt(minor) * (STROOPS_PER_UNIT / 100n));
}

export function amountToStroops(amount: string): bigint {
  if (!AMOUNT.test(amount)) throw new RangeError(`invalid Stellar amount: ${amount}`);
  const [whole = "0", fraction = ""] = amount.split(".");
  return BigInt(whole) * STROOPS_PER_UNIT + BigInt(fraction.padEnd(7, "0"));
}

export function stroopsToAmount(stroops: bigint): string {
  if (stroops < 0n) throw new RangeError("negative amount");
  const whole = stroops / STROOPS_PER_UNIT;
  const fraction = (stroops % STROOPS_PER_UNIT).toString().padStart(7, "0");
  return `${whole}.${fraction}`;
}

export function sameAmount(a: string, b: string): boolean {
  return amountToStroops(a) === amountToStroops(b);
}

/** amount * (1 + bps/10000), rounded up to the next stroop. */
export function addBasisPoints(amount: string, bps: number): string {
  const stroops = amountToStroops(amount);
  const extra = (stroops * BigInt(bps) + 9_999n) / 10_000n;
  return stroopsToAmount(stroops + extra);
}

/** Trims trailing zeros for display: "12.5000000" -> "12.5", "3.0000000" -> "3". */
export function displayAmount(amount: string, maxFractionDigits = 2): string {
  const stroops = amountToStroops(amount);
  const scale = 10n ** BigInt(7 - maxFractionDigits);
  const rounded = ((stroops + scale / 2n) / scale) * scale;
  const [whole = "0", fraction = ""] = stroopsToAmount(rounded).split(".");
  const trimmed = fraction.slice(0, maxFractionDigits).replace(/0+$/, "");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return trimmed ? `${grouped}.${trimmed}` : grouped;
}
