import type { ForexAccount, Investment } from "@/src/types/finance";

/** Search-only domain reads. Errors propagate rather than fabricate emptiness. */
export async function loadHeaderInvestmentSearch(
  readInvestments: () => Promise<Investment[]>,
  readForexAccounts: () => Promise<ForexAccount[]>,
) {
  const [investments, forexAccounts] = await Promise.all([readInvestments(), readForexAccounts()]);
  return { investments, forexAccounts };
}

/** Preserve source order and the display limit without materializing every match. */
export function takeHeaderSearchMatches<T>(rows: readonly T[], matches: (row: T) => boolean, limit: number): T[] {
  const result: T[] = [];
  if (limit <= 0) return result;
  for (const row of rows) {
    if (!matches(row)) continue;
    result.push(row);
    if (result.length >= limit) break;
  }
  return result;
}
