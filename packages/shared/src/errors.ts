/**
 * Stable error codes. Callers branch on `code`, never on message text.
 */
export type ErrorCode =
  | 'E_LOOPRIG'
  | 'E_INVALID_INPUT'
  | 'E_INVALID_DEFINITION'
  | 'E_NOT_INITIALIZED'
  | 'E_NOT_FOUND'
  | 'E_NOT_ACTIVE'
  | 'E_RUN_LIVE'
  | 'E_CURSOR_CONFLICT'
  | 'E_CONCURRENT'
  | 'E_LEASED'
  | 'E_HUMAN_ONLY'
  | 'E_SANDBOX_OWNED'
  | 'E_SCHEMA'
  | 'E_STORE'
  | 'E_SYNC_CONFLICT'
  | 'E_UNTRUSTED_SOURCE'
  | 'E_UNTRUSTED'
  | 'E_FETCH'
  | 'E_DRIFT'
  | 'E_INVARIANT';

export interface LooprigErrorOptions {
  readonly code?: ErrorCode;
  /** What to do instead. Agents act on this verbatim, so make it concrete. */
  readonly hint?: string;
  readonly cause?: unknown;
}

/**
 * An error whose message is written as a prompt: what went wrong, then what to
 * do instead. Agents read these verbatim.
 */
export class LooprigError extends Error {
  readonly code: ErrorCode;
  readonly hint: string | undefined;

  constructor(message: string, options: LooprigErrorOptions = {}) {
    super(options.hint ? `${message}\n→ ${options.hint}` : message, {
      cause: options.cause,
    });
    this.name = 'LooprigError';
    this.code = options.code ?? 'E_LOOPRIG';
    this.hint = options.hint;
  }
}

/** Exhaustiveness check for discriminated unions. */
export function assertNever(value: never, context = 'value'): never {
  throw new LooprigError(`Unhandled ${context}: ${JSON.stringify(value)}`, {
    code: 'E_INVARIANT',
  });
}

/**
 * Asserts an internal invariant. Use for programmer errors, not user input.
 * Takes a real boolean so callers write the comparison out (`x !== undefined`)
 * and never lean on truthiness, where 0 and '' would wrongly fail.
 */
export function invariant(
  condition: boolean,
  message: string
): asserts condition {
  if (!condition) {
    throw new LooprigError(`Invariant violated: ${message}`, {
      code: 'E_INVARIANT',
    });
  }
}

/** Extracts a message from any thrown value without assuming its type. */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Returns the string `code` of an error, if it has one: a Node.js system code
 * (ENOENT, EPERM, …) or a looprig `ErrorCode`. Use this instead of casting a
 * caught value to `NodeJS.ErrnoException`.
 */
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
 * Joins the messages down an error's `cause` chain, outermost first.
 *
 * Libraries wrap driver errors (Drizzle reports "Failed to run the query …"
 * and puts the real SQLite reason in `cause`). Use this — not `errorMessage` —
 * wherever an error is shown to a human or an agent, so the actual reason is
 * never hidden behind a wrapper.
 */
export function errorChain(error: unknown, maxDepth = 5): string {
  const messages: string[] = [];
  let current: unknown = error;
  for (let depth = 0; depth < maxDepth && current != null; depth++) {
    const message = errorMessage(current);
    // A wrapper often quotes its cause; saying it twice helps nobody.
    if (!messages.some(earlier => earlier.includes(message))) {
      messages.push(message);
    }
    current = current instanceof Error ? current.cause : undefined;
  }
  return messages.join(' ← ');
}

export function isLooprigError(
  error: unknown,
  code?: ErrorCode
): error is LooprigError {
  return (
    error instanceof LooprigError && (code === undefined || error.code === code)
  );
}
