export const ERROR_CODES = [
  'E_LILCADDIE',
  'E_INVALID_INPUT',
  'E_TOO_LARGE',
  'E_INVALID_DEFINITION',
  'E_NOT_INITIALIZED',
  'E_NOT_FOUND',
  'E_NOT_ACTIVE',
  'E_RUN_LIVE',
  'E_CURSOR_CONFLICT',
  'E_CONCURRENT',
  'E_LEASED',
  'E_HUMAN_ONLY',
  'E_NOT_YOURS',
  'E_SANDBOX_OWNED',
  'E_SCHEMA',
  'E_STORE',
  'E_SYNC_CONFLICT',
  'E_UNTRUSTED_SOURCE',
  'E_UNTRUSTED',
  'E_FETCH',
  'E_DRIFT',
  'E_INVARIANT',
  'E_STALE_SERVER',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export interface LilCaddieErrorOptions {
  readonly code?: ErrorCode;
  readonly hint?: string;
  readonly cause?: unknown;
}

export class LilCaddieError extends Error {
  readonly code: ErrorCode;
  readonly hint: string | undefined;

  constructor(message: string, options: LilCaddieErrorOptions = {}) {
    super(options.hint ? `${message}\n→ ${options.hint}` : message, {
      cause: options.cause,
    });
    this.name = 'LilCaddieError';
    this.code = options.code ?? 'E_LILCADDIE';
    this.hint = options.hint;
  }
}

export function assertNever(value: never, context = 'value'): never {
  throw new LilCaddieError(`Unhandled ${context}: ${JSON.stringify(value)}`, {
    code: 'E_INVARIANT',
  });
}

export function invariant(
  condition: boolean,
  message: string
): asserts condition {
  if (!condition) {
    throw new LilCaddieError(`Invariant violated: ${message}`, {
      code: 'E_INVARIANT',
    });
  }
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function errorCode(error: unknown): string | undefined {
  if (
    error instanceof Error &&
    'code' in error &&
    typeof error.code === 'string'
  ) {
    return error.code;
  }
  return undefined;
}

/**
 * Why a file could not be read, for a message an agent sees: the system's
 * code only, never its message, which names the file's absolute path.
 */
export function whyUnread(error: unknown): string {
  const code = errorCode(error);
  if (code === 'ENOENT') return 'there is no such file';
  return code === undefined
    ? 'it could not be read'
    : `the system refused to read it (${code})`;
}

export function errorChain(error: unknown, maxDepth = 5): string {
  const messages: string[] = [];
  let current: unknown = error;
  for (let depth = 0; depth < maxDepth && current != null; depth++) {
    const message = errorMessage(current);
    if (!messages.some(earlier => earlier.includes(message))) {
      messages.push(message);
    }
    current = current instanceof Error ? current.cause : undefined;
  }
  return messages.join(' ← ');
}

export function isLilCaddieError(
  error: unknown,
  code?: ErrorCode
): error is LilCaddieError {
  return (
    error instanceof LilCaddieError &&
    (code === undefined || error.code === code)
  );
}
