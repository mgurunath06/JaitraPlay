interface RetryOptions {
  onRetry?: (retrying: boolean) => void;
  attemptTimeout?: number;
}

function wait(milliseconds: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", abort);
      resolve();
    }, milliseconds);
    function abort() {
      clearTimeout(timer);
      reject(signal?.reason);
    }
    signal?.addEventListener("abort", abort, { once: true });
  });
}

export async function coreFetch(input: string, init?: RequestInit, options: RetryOptions = {}): Promise<Response> {
  const signal = init?.signal ?? undefined;
  const deadline = Date.now() + 45_000;
  let delay = 500;
  let retrying = false;
  try {
    while (true) {
      signal?.throwIfAborted();
      let response: Response | undefined;
      let failure: unknown;
      const timeout = options.attemptTimeout === undefined ? undefined : AbortSignal.timeout(
        retrying ? Math.min(options.attemptTimeout, Math.max(1, deadline - Date.now())) : options.attemptTimeout,
      );
      const attempt = timeout && signal ? AbortSignal.any([signal, timeout]) : timeout;
      try {
        response = await fetch(input, attempt ? { ...init, signal: attempt } : init);
        if (![502, 503, 504].includes(response.status)) return response;
      } catch (error) {
        signal?.throwIfAborted();
        if (!(error instanceof TypeError) && !timeout?.aborted) throw error;
        failure = error;
      }
      if (Date.now() + delay >= deadline) {
        if (response) return response;
        throw failure;
      }
      void response?.body?.cancel().catch(() => {});
      if (!retrying) {
        retrying = true;
        options.onRetry?.(true);
      }
      signal?.throwIfAborted();
      await wait(delay, signal);
      delay = Math.min(delay * 2, 4000);
    }
  } finally {
    if (retrying) options.onRetry?.(false);
  }
}
