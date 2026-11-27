import {defineConfig} from 'drizzle-kit';

// `pnpm --filter @looprig/core db:generate` after changing src/store/schema.ts.
// Hand-written SQL that Drizzle cannot express (append-only triggers, FTS5)
// lives in a custom migration: `drizzle-kit generate --custom --name=<name>`.
export default defineConfig({
  dialect: 'sqlite',
  schema: './src/store/schema.ts',
  out: './drizzle',
  strict: true,
  verbose: true,
});
