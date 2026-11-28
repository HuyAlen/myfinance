/**
 * MYFINANCE-P0.1 — Complete, deterministic PostgREST collection reads.
 * Request count:"exact" and order by a unique final key (normally id).
 * A short page is NOT proof of completion: the server may enforce a lower cap.
 * Publish only a complete collection or an explicitly requested ordered top-N.
 * Count/identity checks detect common concurrent mutations; multiple HTTP
 * requests are not a transactionally consistent database snapshot.
 */
export const COMPLETE_READ_PAGE_SIZE = 500;
export const MAX_COMPLETE_READ_ROWS = 250_000;
const MAX_REQUESTS = 2_000;

type ReadError = { message: string };
type Page<T> = {
  data: T[] | null;
  error: ReadError | null;
  count: number | null;
};
type Query<T> = {
  range: (from: number, to: number) => PromiseLike<Page<T>>;
};
type CompleteReadOptions = {
  /** Ordered presentation limit, never an analytics cap. */
  limit?: number;
  /** Unique identity column included in the projection. */
  identity?: string;
};
function failed(message: string) {
  return { data: null, error: { message: "FINANCE_READ_INCOMPLETE: " + message } };
}
export async function readCompleteRows<T>(
  query: Query<T>,
  options: CompleteReadOptions = {},
): Promise<{ data: T[] | null; error: ReadError | null }> {
  const limit = options.limit;
  if (limit !== undefined && (!Number.isSafeInteger(limit) || limit < 1)) {
    return failed("Invalid requested row limit.");
  }
  const rows: T[] = [];
  const seen = new Set<string>();
  let expectedCount: number | undefined;

  for (let request = 0; request < MAX_REQUESTS; request++) {
    const target = expectedCount === undefined
      ? Math.min(limit ?? MAX_COMPLETE_READ_ROWS, MAX_COMPLETE_READ_ROWS)
      : Math.min(expectedCount, limit ?? MAX_COMPLETE_READ_ROWS);
    const size = Math.min(COMPLETE_READ_PAGE_SIZE, target - rows.length);
    if (size <= 0) return failed("No progress before collection completion.");

    const { data, error, count } = await query.range(
      rows.length,
      rows.length + size - 1,
    );
    if (error) return { data: null, error };
    if (!Array.isArray(data) || typeof count !== "number" ||
        !Number.isSafeInteger(count) || count < 0) {
      return failed("Missing exact row count or invalid page.");
    }
    if (expectedCount !== undefined && count !== expectedCount) {
      return failed("Collection changed while loading; retry.");
    }
    expectedCount = count;
    const wanted = Math.min(count, limit ?? count);
    if (wanted > MAX_COMPLETE_READ_ROWS) {
      return failed("Collection exceeds the safe read budget.");
    }
    if (data.length > size || data.length > wanted - rows.length ||
        (data.length === 0 && rows.length < wanted)) {
      return failed("Unexpected page size or premature empty page.");
    }
    for (const row of data) {
      const key = row && typeof row === "object"
        ? (row as Record<string, unknown>)[options.identity ?? "id"]
        : undefined;
      if ((typeof key !== "string" && typeof key !== "number") || key === "") {
        return failed("Missing stable row identity.");
      }
      const identity = String(key);
      if (seen.has(identity)) return failed("Duplicate identity across pages; retry.");
      seen.add(identity);
      rows.push(row);
    }
    if (rows.length === wanted) return { data: rows, error: null };
  }
  return failed("Exceeded the safe page request budget.");
}
