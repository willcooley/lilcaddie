export const SECRET_KINDS = [
  'private-key',
  'aws-access-key',
  'github-token',
  'api-key',
  'slack-token',
  'google-api-key',
  'payment-key',
  'jwt',
  'authorization',
  'url-password',
  'named-secret',
  'environment-secret',
] as const;
export type SecretKind = (typeof SECRET_KINDS)[number];

export const UNCHECKED_TEXT = '[unrecorded: could not be checked for secrets]';

const SECRET_NAME =
  'pass(?:word|wd|phrase)|secret|token|api[_-]?key|access[_-]?key|private[_-]?key|credential';
const SECRET_NAME_PATTERN = new RegExp(SECRET_NAME, 'i');

const MIN_SECRET_CHARS = 8;
const MAX_KNOWN_VALUES = 200;
const MAX_DEPTH = 8;
const MAX_SCANNED_CHARS = 200_000;

interface Shape {
  readonly kind: SecretKind;
  readonly pattern: RegExp;
}

const SHAPES: readonly Shape[] = [
  {
    kind: 'private-key',
    pattern:
      /-----BEGIN [A-Z ]{0,40}PRIVATE KEY-----(?:[A-Za-z0-9+/=\\\s:,-]{0,20000}?-----END [A-Z ]{0,40}PRIVATE KEY-----|[A-Za-z0-9+/=\\\s:,-]{0,20000})/g,
  },
  {kind: 'aws-access-key', pattern: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g},
  {
    kind: 'github-token',
    pattern:
      /\b(?:gh[pousr]_[A-Za-z0-9]{36,255}|github_pat_[A-Za-z0-9_]{22,255})\b/g,
  },
  {kind: 'api-key', pattern: /\bsk-[A-Za-z0-9_-]{20,255}/g},
  {kind: 'api-key', pattern: /\bgl[a-z]{2,6}-[A-Za-z0-9_-]{20,255}/g},
  {kind: 'api-key', pattern: /\bnpm_[A-Za-z0-9]{36}\b/g},
  {kind: 'slack-token', pattern: /\bxox[abeprs]-[A-Za-z0-9-]{10,255}/g},
  {kind: 'google-api-key', pattern: /\bAIza[0-9A-Za-z_-]{35}/g},
  {kind: 'payment-key', pattern: /\b[sr]k_live_[A-Za-z0-9]{16,255}/g},
  {
    kind: 'jwt',
    pattern:
      /\beyJ[A-Za-z0-9_-]{8,2000}\.eyJ[A-Za-z0-9_-]{8,4000}\.[A-Za-z0-9_-]{8,2000}/g,
  },
  {
    kind: 'authorization',
    pattern: /\b((?:Bearer|Basic)\s{1,3})[A-Za-z0-9._~+/=-]{16,4000}/gi,
  },
  {
    kind: 'url-password',
    pattern:
      /\b([a-z][a-z0-9+.-]{1,20}:\/\/[^\s:/@"']{1,100}:)[^\s@/"']{1,200}(?=@)/gi,
  },
  {
    kind: 'named-secret',
    pattern: new RegExp(
      `((?:${SECRET_NAME})[A-Za-z0-9_.-]{0,20}\\\\?["']?\\s{0,3}[=:]\\s{0,3}\\\\?["']?)(?=[^\\s"'\\\\]{0,199}\\d)(?=[^\\s"'\\\\]{0,199}[A-Za-z])[^\\s"'\\\\]{${MIN_SECRET_CHARS},200}`,
      'gi'
    ),
  },
];

function marker(kind: SecretKind): string {
  return `[redacted:${kind}]`;
}

export function isSecretName(name: string): boolean {
  return SECRET_NAME_PATTERN.test(name);
}

export function redactSecrets(
  text: string,
  known: readonly string[] = []
): string {
  let result =
    text.length > MAX_SCANNED_CHARS
      ? `${text.slice(0, MAX_SCANNED_CHARS)}\n… [${text.length - MAX_SCANNED_CHARS} chars not kept: too long to check for secrets]`
      : text;
  const values = known
    .filter(value => value.length >= MIN_SECRET_CHARS)
    .sort((a, b) => b.length - a.length)
    .slice(0, MAX_KNOWN_VALUES);
  for (const value of values) {
    if (result.includes(value)) {
      result = result.split(value).join(marker('environment-secret'));
    }
  }
  for (const shape of SHAPES) {
    result = result.replace(
      shape.pattern,
      (_match: string, kept: unknown) =>
        `${typeof kept === 'string' ? kept : ''}${marker(shape.kind)}`
    );
  }
  return result;
}

export function redactValue(
  value: unknown,
  known: readonly string[] = [],
  depth = 0
): unknown {
  if (typeof value === 'string') return redactSecrets(value, known);
  if (typeof value !== 'object' || value === null) return value;
  if (depth >= MAX_DEPTH) return UNCHECKED_TEXT;
  if (Array.isArray(value)) {
    return value.map(item => redactValue(item, known, depth + 1));
  }
  const prototype: unknown = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return value;
  return Object.fromEntries(
    Object.entries(value as Readonly<Record<string, unknown>>).map(
      ([key, held]) => [
        key,
        typeof held === 'string' && held !== '' && isSecretName(key)
          ? marker('named-secret')
          : redactValue(held, known, depth + 1),
      ]
    )
  );
}

export function secretValuesOf(
  variables: Readonly<Record<string, string | undefined>>
): string[] {
  const values = new Set<string>();
  for (const [name, value] of Object.entries(variables)) {
    if (
      value !== undefined &&
      value.length >= MIN_SECRET_CHARS &&
      isSecretName(name)
    ) {
      values.add(value);
    }
  }
  return [...values];
}
