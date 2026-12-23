const THIS_MACHINE: ReadonlySet<string> = new Set([
  'localhost',
  '127.0.0.1',
  '[::1]',
]);

/** Whether lilcaddie may send to this address: any `https://` one, and `http://` to this machine only. */
export function isServerAddress(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    // Not an address at all, which is refused as any other address is.
    return false;
  }
  return (
    parsed.protocol === 'https:' ||
    (parsed.protocol === 'http:' && THIS_MACHINE.has(parsed.hostname))
  );
}
