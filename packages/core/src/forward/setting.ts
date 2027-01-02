import * as fs from 'node:fs';
import * as path from 'node:path';
import {z} from 'zod';

import {
  CLUBHOUSE_FILE,
  LilCaddieError,
  PROJECT_DIR,
  errorChain,
  errorCode,
  stripBom,
  writeFileWhole,
} from '@lilcaddie/shared';

import {assertHuman} from '../engine/context.js';
import {normalAddress, serverAddress} from './messages.js';
import {FORWARD_LEVELS, type ForwardLevel} from './record.js';

const LABEL = `${PROJECT_DIR}/${CLUBHOUSE_FILE}`;
/** The words for the choice to send documents, with what each is kept as. */
const DOCUMENTS_WORDS: ReadonlyMap<string, boolean> = new Map([
  ['on', true],
  ['off', false],
]);
const LEVEL_NAMES = FORWARD_LEVELS.map(level => `"${level}"`).join(', ');

const levelSchema = z.enum(FORWARD_LEVELS, {
  error: `must be one of ${LEVEL_NAMES}`,
});
const settingSchema = z.strictObject({
  $schema: z.string().optional(),
  level: levelSchema.optional(),
  documents: z.boolean().optional(),
  server: z
    .string()
    .refine(server => normalAddress(server) === server, {
      error:
        'must be a server’s address as `lilcaddie clubhouse link` writes it, such as "https://clubhouse.example.com"',
    })
    .optional(),
});
type SettingFile = z.infer<typeof settingSchema>;

export interface ClubhouseSetting {
  readonly level: ForwardLevel;
  /** Whether the documents of a run are sent beside its record. Never, unless a person chose it. */
  readonly documents: boolean;
  /** The one server this repository's checkouts may send to, or null where none is named. */
  readonly server: string | null;
}

function readFile(directory: string): SettingFile {
  let text: string;
  try {
    text = fs.readFileSync(path.join(directory, CLUBHOUSE_FILE), 'utf8');
  } catch (error) {
    // Nobody has chosen anything for this repository.
    if (errorCode(error) === 'ENOENT') return {};
    throw new LilCaddieError(`${LABEL} cannot be read.`, {
      code: 'E_STORE',
      hint: 'Check that it is a file this user may read. Nothing is sent until it can be.',
      cause: error,
    });
  }
  let json: unknown;
  try {
    json = JSON.parse(stripBom(text));
  } catch (error) {
    throw new LilCaddieError(`${LABEL}: is not valid JSON.`, {
      code: 'E_INVALID_DEFINITION',
      hint: `Fix the syntax (${errorChain(error)}). Nothing is sent until it can be read.`,
      cause: error,
    });
  }
  const parsed = settingSchema.safeParse(json);
  if (!parsed.success) {
    throw new LilCaddieError(
      `${LABEL}: is invalid.\n${z.prettifyError(parsed.error)}`,
      {
        code: 'E_INVALID_DEFINITION',
        hint: `It is {"level": "...", "server": "https://..."}, and the level is one of ${LEVEL_NAMES}. Nothing is sent until it is.`,
      }
    );
  }
  return parsed.data;
}

function changeFile(directory: string, change: SettingFile): void {
  const next: SettingFile = {...readFile(directory), ...change};
  try {
    writeFileWhole(
      path.join(directory, CLUBHOUSE_FILE),
      `${JSON.stringify(next, null, 2)}\n`
    );
  } catch (error) {
    throw new LilCaddieError(`${LABEL} could not be written.`, {
      code: 'E_STORE',
      hint: 'Check that the folder is one this user may write to, and run the command again. The file was left as it was.',
      cause: error,
    });
  }
}

/** `directory` is the project's `.lilcaddie` folder. Where no level was chosen it is `off`, and no documents are sent. */
export function readClubhouseSetting(directory: string): ClubhouseSetting {
  const {level = 'off', documents = false, server = null} = readFile(directory);
  return {level, documents, server};
}

/** Keeps how much of a run's record may leave the machine, for everyone who works in this repository. */
export function setLevel(directory: string, level: string): void {
  assertHuman('choose what may leave this machine');
  const parsed = levelSchema.safeParse(level);
  if (!parsed.success) {
    throw new LilCaddieError(`"${level}" is not a level.`, {
      code: 'E_INVALID_INPUT',
      hint: `A level is one of ${LEVEL_NAMES}. Nothing was changed.`,
    });
  }
  changeFile(directory, {level: parsed.data});
}

/** Keeps whether the documents of runs may leave the machine, for everyone who works in this repository: `on` or `off`. */
export function setDocuments(directory: string, word: string): void {
  assertHuman('choose what may leave this machine');
  const documents = DOCUMENTS_WORDS.get(word);
  if (documents === undefined) {
    const words = [...DOCUMENTS_WORDS.keys()].map(known => `"${known}"`);
    throw new LilCaddieError(`"${word}" is not a choice for documents.`, {
      code: 'E_INVALID_INPUT',
      hint: `Say one of ${words.join(' and ')}. Nothing was changed.`,
    });
  }
  changeFile(directory, {documents});
}

/** Names the server this repository's checkouts may send to. */
export function setServer(directory: string, address: string): void {
  assertHuman('choose where this repository’s records are sent');
  changeFile(directory, {server: serverAddress(address)});
}
