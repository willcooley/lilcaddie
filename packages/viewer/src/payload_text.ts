import {truncate} from '@lilcaddie/shared';

/** Room for the results of a phase with a dozen checks, which the page puts into a sentence. */
const MAX_PAYLOAD_CHARS = 1_200;
const MAX_FIELD_CHARS = 200;
const LEFT_OUT = '(too long to show here)';

/**
 * An event's payload as text for the page. One too long to show whole stays JSON, since the page reads it: long text
 * is cut, and the fields that still do not fit are named in place of their values.
 */
export function payloadText(
  payload: Readonly<Record<string, unknown>>
): string {
  const whole = JSON.stringify(payload);
  if (whole.length <= MAX_PAYLOAD_CHARS) return whole;
  const kept: Record<string, unknown> = {};
  const leftOut: string[] = [];
  const shortestFirst = Object.entries(payload)
    .map(([name, value]): [string, unknown] => [
      name,
      typeof value === 'string' ? truncate(value, MAX_FIELD_CHARS) : value,
    ])
    .sort(
      ([, a], [, b]) => JSON.stringify(a).length - JSON.stringify(b).length
    );
  for (const [name, value] of shortestFirst) {
    const withIt = JSON.stringify({...kept, [name]: value});
    if (withIt.length <= MAX_PAYLOAD_CHARS) kept[name] = value;
    else leftOut.push(name);
  }
  return JSON.stringify(
    leftOut.length === 0
      ? kept
      : {...kept, [LEFT_OUT]: truncate(leftOut.join(', '), MAX_FIELD_CHARS)}
  );
}
