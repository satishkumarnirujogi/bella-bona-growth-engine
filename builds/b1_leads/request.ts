/** A service failed or is not set up; the work can be tried again later. */
export class ProviderError extends Error {
  constructor(message: string, readonly status?: number) { super(message); }
}

export async function json(url: string, init: RequestInit, what: string): Promise<any> {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(90_000) }).catch((e) => {
      throw new ProviderError(`${what} could not be reached: ${e.cause?.code ?? e.message}`);
    });
    if (res.ok) return res.json();
    const body = await res.text();
    // OpenRouter also refuses while other running requests hold the last of the balance; that passes.
    const busy = res.status === 429 || (res.status === 402 && body.includes("in-flight"));
    if ((!busy && res.status < 500) || attempt === (busy ? 6 : 2))
      throw new ProviderError(`${what} answered ${res.status}: ${body.slice(0, 200)}`, res.status);
    await new Promise((r) => setTimeout(r, attempt * 5_000));
  }
}
