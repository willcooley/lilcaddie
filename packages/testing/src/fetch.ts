import {vi} from 'vitest';

/**
 * Has every `fetch` the current test makes carry `headers` as well as its
 * own: what a client that has been let in sends with each request. A header
 * the test itself gives wins. Pair it with `vi.unstubAllGlobals()` in
 * `afterEach`.
 */
export function stubFetchHeaders(
  headers: Readonly<Record<string, string>>
): void {
  const plain = globalThis.fetch;
  vi.stubGlobal(
    'fetch',
    (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      const merged = new Headers(headers);
      new Headers(init?.headers).forEach((value, name) => {
        merged.set(name, value);
      });
      return plain(input, {...init, headers: merged});
    }
  );
}
