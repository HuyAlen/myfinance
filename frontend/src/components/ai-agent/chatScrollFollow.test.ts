import { describe, expect, it, vi } from "vitest";
import { CHAT_FOLLOW_DISTANCE_PX, createChatScrollScheduler, isChatNearBottom } from "./chatScrollFollow";

describe("MYFINANCE-UI-P7 native chat follow", () => {
  it.each([
    [0, 500, 500, true],
    [0, 300, 500, true],
    [428, 1000, 500, true],
    [427, 1000, 500, false],
    [500, 1000, 500, true],
    [530, 1000, 500, true],
    [-20, 1000, 500, false],
    [0, 1000, 0, false],
    [NaN, 1000, 500, false],
    [0, Infinity, 500, false],
    [0, -1, 500, false],
  ])("classifies native scrollTop %s, height %s, viewport %s", (scrollTop, scrollHeight, clientHeight, expected) => {
    expect(isChatNearBottom({ scrollTop: Number(scrollTop), scrollHeight: Number(scrollHeight), clientHeight: Number(clientHeight) })).toBe(expected);
  });

  it("keeps a small, explicit bottom tolerance", () => {
    expect(CHAT_FOLLOW_DISTANCE_PX).toBe(72);
  });

  function setup() {
    let follow = true;
    let nextId = 0;
    const queued = new Map<number, () => void>();
    const scrollToLatest = vi.fn();
    const requestFrame = vi.fn((fn: () => void) => {
      const id = nextId++;
      queued.set(id, fn);
      return id;
    });
    const cancelFrame = vi.fn((id: number) => { queued.delete(id); });
    const scheduler = createChatScrollScheduler({ requestFrame, cancelFrame, scrollToLatest, shouldFollow: () => follow });
    const flush = () => {
      const callbacks = [...queued.values()];
      queued.clear();
      for (const callback of callbacks) callback();
    };
    return { scheduler, scrollToLatest, requestFrame, cancelFrame, queued, flush, setFollow: (value: boolean) => { follow = value; } };
  }

  it("coalesces 100 chunk updates into one frame and permits the next frame", () => {
    const t = setup();
    for (let n = 0; n < 100; n++) t.scheduler.schedule();
    expect(t.requestFrame).toHaveBeenCalledTimes(1);
    expect(t.scrollToLatest).not.toHaveBeenCalled();
    t.flush();
    expect(t.scrollToLatest).toHaveBeenCalledTimes(1);
    t.scheduler.schedule();
    t.flush();
    expect(t.scrollToLatest).toHaveBeenCalledTimes(2);
  });

  it("does not move the viewport after reading intent changes before a frame", () => {
    const t = setup();
    t.scheduler.schedule();
    t.setFollow(false);
    t.flush();
    t.scheduler.schedule();
    expect(t.scrollToLatest).not.toHaveBeenCalled();
    expect(t.requestFrame).toHaveBeenCalledTimes(1);
  });

  it("cancels a scheduled frame including id zero and allows explicit resumption", () => {
    const t = setup();
    t.scheduler.schedule();
    t.setFollow(false);
    t.scheduler.cancel();
    t.scheduler.cancel();
    expect(t.cancelFrame).toHaveBeenCalledExactlyOnceWith(0);
    t.flush();
    expect(t.scrollToLatest).not.toHaveBeenCalled();
    t.setFollow(true);
    t.scheduler.schedule();
    t.flush();
    expect(t.scrollToLatest).toHaveBeenCalledTimes(1);
  });

  it("does not leave work queued after close or unmount", () => {
    const t = setup();
    t.scheduler.schedule();
    t.scheduler.cancel();
    expect(t.queued.size).toBe(0);
    t.flush();
    expect(t.scrollToLatest).not.toHaveBeenCalled();
  });
});
