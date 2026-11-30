import {vi} from 'vitest';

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
