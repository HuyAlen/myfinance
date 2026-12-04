/**
 * Browser-only, in-flight cache for identical PostgREST table reads.
 * No persisted or settled results, no token/URL logging, no write/RPC sharing.
 */
let sharedRevision = 0;
export function invalidateFinanceReadFlights() { sharedRevision++; }
export function getFinanceReadRevision() { return sharedRevision; }

const MAX_FLIGHTS = 64;
type Waiter = { resolve: (response: Response) => void; reject: (reason: unknown) => void };
type Flight = { waiters: Waiter[] };

export function createFinanceReadTransport(
  supabaseUrl: string,
  transport: typeof fetch,
  revision: () => number = () => 0,
): typeof fetch {
  const root = new URL(supabaseUrl);
  const rest = root.pathname.replace(/\/$/, "") + "/rest/v1/";
  const flights = new Map<string, Flight>();
  let observedRevision = revision();
  let writes = 0;

  return (input, init) => {
    // SDK normally supplies URL strings. A Request can carry a hidden signal,
    // stream, credentials or other state; do not coalesce it.
    let url: URL;
    try {
      if (typeof input !== "string" && !(input instanceof URL)) {
        // Unknown Request form may be a mutation; conservatively fence it.
        flights.clear();
        return transport(input, init);
      }
      url = new URL(input.toString(), root);
    } catch {
      return transport(input, init);
    }
    if (url.origin !== root.origin || !url.pathname.startsWith(rest)) return transport(input, init);

    const current = revision();
    if (observedRevision !== current) {
      observedRevision = current;
      flights.clear();
    }
    const method = (init?.method ?? "GET").toUpperCase();
    if (method !== "GET" && method !== "HEAD") {
      // Treat every POST (including a potentially read-only RPC) as a write
      // boundary. Never reuse a result across an uncertain commit boundary.
      flights.clear();
      writes++;
      return Promise.resolve().then(() => transport(input, init)).finally(() => {
        writes--;
        flights.clear();
      });
    }

    const table = url.pathname.slice(rest.length);
    // Only direct, ordinary table GETs. Preserve independent abort semantics,
    // explicit cache directives, and nonstandard fetch options by bypassing.
    if (method !== "GET" || writes > 0 || !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(table) ||
        init?.signal || init?.body != null ||
        Object.entries(init ?? {}).some(([name, value]) =>
          value != null && !["method", "headers", "signal", "body"].includes(name))) {
      return transport(input, init);
    }
    const headers = new Headers(init?.headers);
    if (!headers.has("authorization") || headers.has("cache-control")) return transport(input, init);
    // Include every header, range/prefer and complete query. Keys are ephemeral
    // in-memory only. Distinct JWTs, schemas and row scopes never share.
    const key = JSON.stringify([url.href, Array.from(headers.entries())]);
    const existing = flights.get(key);
    if (existing) return new Promise<Response>((resolve, reject) => {
      existing.waiters.push({ resolve, reject });
    });
    if (flights.size >= MAX_FLIGHTS) return transport(input, init);

    const flight: Flight = { waiters: [] };
    flights.set(key, flight);
    const result = new Promise<Response>((resolve, reject) => {
      flight.waiters.push({ resolve, reject });
    });
    const remove = () => {
      if (flights.get(key) === flight) flights.delete(key);
    };
    void Promise.resolve().then(() => transport(input, init)).then(response => {
      remove();
      // Make clones synchronously before delivering any body to a consumer.
      // The first reader owns the original, so no unused original body is held.
      try {
        const copies = flight.waiters.map((_, index) => index === 0 ? response : response.clone());
        flight.waiters.forEach((waiter, index) => waiter.resolve(copies[index]));
      } catch (error) {
        flight.waiters.forEach(waiter => waiter.reject(error));
      }
    }, error => {
      remove();
      flight.waiters.forEach(waiter => waiter.reject(error));
    });
    return result;
  };
}
