import { coreFetch as retryFetch } from "../../electron/coreFetch";

const listeners = new Set<(retrying: boolean) => void>();
let retryCount = 0;

export function onCoreRetry(listener: (retrying: boolean) => void) {
  listeners.add(listener);
  listener(retryCount > 0);
  return () => { listeners.delete(listener); };
}

export function coreFetch(input: string, init?: RequestInit, attemptTimeout = 120_000) {
  return retryFetch(input, init, {
    attemptTimeout,
    onRetry(retrying) {
      retryCount += retrying ? 1 : -1;
      for (const listener of listeners) listener(retryCount > 0);
    },
  });
}
