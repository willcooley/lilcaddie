import type {DocSection} from './model.js';
import {COMMANDS} from './sections/commands.js';
import {EXAMPLES} from './sections/examples.js';
import {FAQ} from './sections/faq.js';
import {HOWTO} from './sections/howto.js';
import {SECURITY} from './sections/security.js';
import {SETUP} from './sections/setup.js';
import {STANDARDS} from './sections/standards.js';
import {GLOSSARY, TERMS} from './sections/terms.js';
import {USE} from './sections/use.js';

export * from './model.js';
export {GLOSSARY};

export const TAGLINE = 'The control plane for coding agents';

export const DOCS_LEAD =
  'lilcaddie is the control plane for coding agents. This guide covers setting it up, using it day to day, the rules and architecture patterns it holds work to, every command, and writing loops of your own.';

export const DOCS: readonly DocSection[] = [
  SETUP,
  USE,
  STANDARDS,
  TERMS,
  COMMANDS,
  HOWTO,
  EXAMPLES,
  SECURITY,
  FAQ,
];
