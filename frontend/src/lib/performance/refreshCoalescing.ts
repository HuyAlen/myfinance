/**
 * Performance V2: bounded event batching and a single-flight refresh with
 * one trailing newest request. Never cache financial balances or mutations.
 */
export const REALTIME_BATCH_MS = 75;

export function createEventBatch<T>(
  flush: (events: ReadonlySet<T>) => void,
  delay = REALTIME_BATCH_MS,
) {
  const events = new Set<T>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;
  return {
    add(event: T) {
      if (disposed) return;
      events.add(event);
      // Do not extend the deadline under a sustained stream of events.
      if (timer !== undefined) return;
      timer = setTimeout(() => {
        timer = undefined;
        const snapshot = new Set(events);
        events.clear();
        if (!disposed) flush(snapshot);
      }, delay);
    },
    dispose() {
      disposed = true;
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
      events.clear();
    },
  };
}

/**
 * If an invalidation arrives during a read, a new read is mandatory: simply
 * sharing the old promise could publish pre-mutation data. Collapse multiple
 * pending invalidations into the latest task, and let all callers await drain.
 */
export function createLatestRefreshQueue() {
  let pending: (() => Promise<void>) | undefined;
  let running: Promise<void> | undefined;
  return {
    request(task: () => Promise<void>): Promise<void> {
      pending = task;
      if (running) return running;
      running = Promise.resolve().then(async () => {
        let failed = false;
        let failure: unknown;
        try {
          while (pending) {
            const next = pending;
            pending = undefined;
            try {
              await next();
            } catch (error) {
              failed = true;
              failure = error;
            }
          }
          if (failed) throw failure;
        } finally {
          running = undefined;
        }
      });
      return running;
    },
  };
}
