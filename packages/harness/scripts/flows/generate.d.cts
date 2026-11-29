/** See generate.cjs. */
export function drift(): Promise<{
  readonly files: number;
  readonly problems: readonly string[];
}>;
