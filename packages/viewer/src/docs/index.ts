/**
 * looprig's user guide: the sections, in reading order.
 *
 * Drawn by the viewer's Docs page and written out as `site/docs.html`. To
 * change what the guide says, edit the section's file in `sections/`, then
 * run `pnpm --filter @looprig/viewer docs:site` to write the web page again.
 */
import type {DocSection} from './model.js';
import {COMMANDS} from './sections/commands.js';
import {EXAMPLES} from './sections/examples.js';
import {FAQ} from './sections/faq.js';
import {HOWTO} from './sections/howto.js';
import {SECURITY} from './sections/security.js';
import {SETUP} from './sections/setup.js';
import {GLOSSARY, TERMS} from './sections/terms.js';
import {USE} from './sections/use.js';

export * from './model.js';
export {GLOSSARY};

/** What looprig is, in the words every surface uses for it. */
export const TAGLINE = 'A loop-engineering framework';

/** One sentence on the guide, shown above its sections. */
export const DOCS_LEAD =
  'looprig is a loop-engineering framework for coding agents. This guide covers setting it up, using it day to day, every command, and writing loops of your own.';

/** The guide. */
export const DOCS: readonly DocSection[] = [
  SETUP,
  USE,
  TERMS,
  COMMANDS,
  HOWTO,
  EXAMPLES,
  SECURITY,
  FAQ,
];
