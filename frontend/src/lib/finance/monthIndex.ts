/** Group only requested months in one pass, retaining original row order.
 * Match the canonical lexical day range (first ten characters, 01 through 31).
 * No persistent cache; each index belongs to its input snapshot.
 */
export function indexRowsByRequestedMonth<T>(
  rows: readonly T[],
  monthKeys: readonly string[],
  dateOf: (row: T) => string | null | undefined,
): Map<string, T[]> {
  const groups = new Map<string, T[]>(monthKeys.map(key => [key, []]));
  for (const row of rows) {
    const day = dateOf(row)?.slice(0, 10);
    if (!day) continue;
    const key = day.slice(0, 7);
    const group = groups.get(key);
    if (group && day >= key + "-01" && day <= key + "-31") group.push(row);
  }
  return groups;
}
