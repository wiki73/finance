export function parseRublesToKopecks(value: string): number | null {
  const normalized = value.replace(/\s/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;

  const [whole, fraction = ""] = normalized.split(".");
  const kopecks = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));

  if (!Number.isSafeInteger(kopecks) || kopecks <= 0) return null;
  return kopecks;
}

export function kopecksToRublesInput(kopecks: number): string {
  const rubles = kopecks / 100;
  if (Number.isInteger(rubles)) return String(rubles);
  return rubles.toFixed(2).replace(".", ",");
}

export function formatAmountInput(value: string): string {
  return value.replace(/[^\d\s,.]/g, "").replace(/\./g, ",");
}

/** Parses a ruble input allowing zero (used for savings account balances). */
export function parseRublesToKopecksAllowZero(value: string): number | null {
  const normalized = value.replace(/\s/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;

  const [whole, fraction = ""] = normalized.split(".");
  const kopecks = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));

  if (!Number.isSafeInteger(kopecks) || kopecks < 0) return null;
  return kopecks;
}
