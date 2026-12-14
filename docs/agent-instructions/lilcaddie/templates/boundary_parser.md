# Template: parsing something that comes from outside

- **Place:** in the module that reads the value, at the point it enters.
- **Rules:** R-8, R-9, R-17, R-19, R-20.
- **Taken from:** `packages/core/src/store/store.ts`.

A structured value: the schema is the one statement of the shape, and the
type is taken from it.

```ts
const sandboxMarkerSchema = z.object({
  pid: z.number().int().positive(),
  startedAt: z.string().min(1),
});
export type SandboxMarker = z.infer<typeof sandboxMarkerSchema>;
```

A single value from a closed set: an absent value has a stated default, a
wrong one is refused with an error that says what to do.

```ts
function parseJournal(raw: string | undefined): JournalMode {
  const value = (raw ?? 'delete').toLowerCase();
  if (value === 'delete' || value === 'wal') return value;
  throw new LilCaddieError(`"${raw}" is not a journal mode.`, {
    code: 'E_INVALID_INPUT',
    hint: `Use "delete" (default) or "wal" — as the openStore argument or in ${ENV.journal}.`,
  });
}
```

What to keep when you change it:

- Parse once, where the value enters; inside, trust the type.
- `JSON.parse(raw) as unknown`, then `schema.safeParse(…)`. Never
  `JSON.parse(raw) as T`: lint refuses it.
- No interface written beside the schema.
- `z.strictObject` where an unknown key must be refused; `z.enum` over the
  set's `as const` tuple.
- The error has a `code` from `ErrorCode` and a `hint`. A required value
  that is missing or malformed is refused, never replaced by a default.
- Say which way a malformed value fails, and test it: `parseSandboxMarker`
  in the same file treats an unreadable marker as stale, on purpose.
