/** Native scroll-follow policy for chat. No network, timers or saved user data. */
export const CHAT_FOLLOW_DISTANCE_PX = 72;

export function isChatNearBottom(metrics: {
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
}): boolean {
  const { scrollTop, scrollHeight, clientHeight } = metrics;
  if (![scrollTop, scrollHeight, clientHeight].every(Number.isFinite) ||
      scrollHeight < 0 || clientHeight <= 0) return false;
  // Safari rubber-band scrolling can report positions outside the normal range.
  const maxTop = Math.max(0, scrollHeight - clientHeight);
  return maxTop - Math.max(0, scrollTop) <= CHAT_FOLLOW_DISTANCE_PX;
}

type FrameIO = {
  requestFrame: (callback: () => void) => number;
  cancelFrame: (id: number) => void;
  shouldFollow: () => boolean;
  scrollToLatest: () => void;
};

/** One pending write, cancellable on reader input, close or unmount. */
export function createChatScrollScheduler(io: FrameIO) {
  let pending: number | null = null;
  return {
    schedule() {
      if (pending !== null || !io.shouldFollow()) return;
      pending = io.requestFrame(() => {
        pending = null;
        if (io.shouldFollow()) io.scrollToLatest();
      });
    },
    cancel() {
      if (pending === null) return;
      io.cancelFrame(pending);
      pending = null;
    },
  };
}
