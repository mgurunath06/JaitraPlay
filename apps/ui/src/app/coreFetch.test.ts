import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { coreFetch } from "../../electron/coreFetch";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("retries a network error and 502, 503 and 504 with capped exponential backoff", async () => {
  const times: number[] = [];
  const started = Date.now();
  const statuses = [0, 502, 503, 504, 503, 200];
  vi.stubGlobal("fetch", vi.fn(async () => {
    times.push(Date.now() - started);
    const status = statuses.shift();
    if (!status) throw new TypeError("Failed to fetch");
    return new Response(null, { status });
  }));
  const onRetry = vi.fn();
  const result = coreFetch("/api/v1/snapshot", undefined, { onRetry });
  await vi.advanceTimersByTimeAsync(11_500);
  expect((await result).status).toBe(200);
  expect(times).toEqual([0, 500, 1500, 3500, 7500, 11500]);
  expect(onRetry.mock.calls).toEqual([[true], [false]]);
});

it("stops after roughly 45 seconds and returns the final HTTP response", async () => {
  const request = vi.fn(async () => new Response(null, { status: 503 }));
  vi.stubGlobal("fetch", request);
  const result = coreFetch("/api/v1/snapshot");
  await vi.advanceTimersByTimeAsync(45_000);
  expect((await result).status).toBe(503);
  expect(request).toHaveBeenCalledTimes(14);
  expect(vi.getTimerCount()).toBe(0);
});

it.each([400, 404, 429, 500])("returns HTTP %i immediately", async status => {
  const request = vi.fn(async () => new Response(null, { status }));
  vi.stubGlobal("fetch", request);
  expect((await coreFetch("/api/v1/snapshot")).status).toBe(status);
  expect(request).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it("aborts a pending backoff and makes no further requests", async () => {
  const request = vi.fn(async () => new Response(null, { status: 503 }));
  vi.stubGlobal("fetch", request);
  const controller = new AbortController();
  const onRetry = vi.fn();
  const result = coreFetch("/api/v1/snapshot", { signal: controller.signal }, { onRetry });
  const aborted = expect(result).rejects.toMatchObject({ name: "AbortError" });
  await vi.advanceTimersByTimeAsync(0);
  controller.abort();
  await aborted;
  await vi.advanceTimersByTimeAsync(45_000);
  expect(request).toHaveBeenCalledOnce();
  expect(onRetry.mock.calls).toEqual([[true], [false]]);
});

it("skips an already aborted fetch and passes an active signal to fetch", async () => {
  const request = vi.fn(async (_input: string, init?: RequestInit) => {
    await new Promise<void>((_, reject) => {
      init?.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
    });
    return new Response();
  });
  vi.stubGlobal("fetch", request);
  const controller = new AbortController();
  const result = coreFetch("/api/v1/snapshot", { signal: controller.signal });
  controller.abort();
  await expect(result).rejects.toBe(controller.signal.reason);
  await expect(coreFetch("/api/v1/snapshot", { signal: controller.signal })).rejects.toBe(controller.signal.reason);
  expect(request).toHaveBeenCalledOnce();
});
