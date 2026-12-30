import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";

const { post } = vi.hoisted(() => ({ post: vi.fn() }));
vi.mock("@/api/client", () => ({ api: { post } }));

import { useWakeWatchers, wakeWatchers } from "@/lib/wakeWatchers";

beforeEach(() => { vi.useFakeTimers(); post.mockReset().mockResolvedValue({ data: { done: true } }); });
afterEach(() => { vi.useRealTimers(); });

it("calls again only while work is left", async () => {
  post.mockResolvedValueOnce({ data: { done: false } });
  await wakeWatchers();
  expect(post).toHaveBeenCalledTimes(2);
  expect(post.mock.calls[0][0]).toBe("/scheduled/watchers");
});

it("runs every ten minutes for staff, stops on leaving, and never for others", async () => {
  post.mockRejectedValue(new Error("offline"));
  const staff = renderHook(() => useWakeWatchers(true));
  await vi.advanceTimersByTimeAsync(5_000);
  expect(post).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(20 * 60_000);
  expect(post).toHaveBeenCalledTimes(3);
  staff.unmount();
  renderHook(() => useWakeWatchers(false));
  await vi.advanceTimersByTimeAsync(20 * 60_000);
  expect(post).toHaveBeenCalledTimes(3);
});
