import * as fs from 'node:fs';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';
import {z} from 'zod';

import {LilCaddieError, lf, stripBom} from '@lilcaddie/shared';

import {hookConfig, mcpConfig} from './config.js';
import {SHIPPED_PREFIX} from './flows.js';
import {COMMANDS_DIR, SKILLS_DIR, SKILL_FILE} from './sync.js';
import {shippedFiles} from './user_install.js';

export const PLUGIN_NAME = 'lilcaddie';

/** The program the plugin starts. Its name is how a running lilcaddie knows it came from the plugin: the npm package holds the same files. */
export const PLUGIN_ENTRY = 'lilcaddie-plugin.js';

/** Claude Code puts the plugin's own folder here, in hooks, in the MCP entry and in the text of a command or skill. */
const PLUGIN_ROOT = '${CLAUDE_PLUGIN_ROOT}';
const PLUGIN_CLI = `node "${PLUGIN_ROOT}/dist/${PLUGIN_ENTRY}"`;

const OWN_COMMANDS = fileURLToPath(
  new URL('../plugin/commands', import.meta.url)
);

const packageSchema = z.looseObject({
  version: z.string().min(1),
  description: z.string().min(1),
  author: z.string().min(1),
  homepage: z.url(),
  repository: z.looseObject({url: z.string().min(1)}),
  license: z.string().min(1),
  keywords: z.array(z.string()),
});

const RUNS_LILCADDIE = /`lilcaddie [a-z]/;

const HOW_TO_RUN = `lilcaddie runs here from its Claude Code plugin. Where this text has you run
\`lilcaddie …\`, run \`${PLUGIN_CLI} …\`
with the same words after it, and give me a command I am to type in that form
too. What it says about a \`lilcaddie\` command that is not found does not apply.`;

function withHowToRun(text: string): string {
  if (!RUNS_LILCADDIE.test(text)) return text;
  const end = text.indexOf('\n---\n', 3) + '\n---\n'.length;
  return `${text.slice(0, end)}\n${HOW_TO_RUN}\n${text.slice(end)}`;
}

function withoutPrefix(name: string): string {
  return name.startsWith(SHIPPED_PREFIX)
    ? name.slice(SHIPPED_PREFIX.length)
    : name;
}

/** Claude Code names a plugin's commands and skills `<plugin>:<name>`, so lilcaddie's own prefix would say it twice. */
function inPluginNames(text: string, names: ReadonlySet<string>): string {
  return text
    .replace(/^name: (\S+)$/m, (line, name: string) =>
      names.has(name) ? `name: ${withoutPrefix(name)}` : line
    )
    .replace(/`(\/?)([a-z][a-z-]*)`/g, (whole, slash: string, name: string) =>
      names.has(name)
        ? `\`${slash}${PLUGIN_NAME}:${withoutPrefix(name)}\``
        : whole
    );
}

function commandsAndSkills(): Map<string, string> {
  const shipped = shippedFiles();
  const names = new Set(
    [...shipped.keys()].map(
      file => file.split('/')[1]?.replace(/\.md$/, '') ?? ''
    )
  );
  const files = new Map<string, string>();
  for (const [file, content] of shipped) {
    const [folder = '', name = '', ...rest] = file.split('/');
    // A skill is a slash command too, so a command of the same name would only hide it.
    if (
      folder === COMMANDS_DIR &&
      shipped.has(`${SKILLS_DIR}/${name.replace(/\.md$/, '')}/${SKILL_FILE}`)
    ) {
      continue;
    }
    const text = inPluginNames(content, names);
    const read = folder === COMMANDS_DIR || rest.join('/') === SKILL_FILE;
    files.set(
      [folder, withoutPrefix(name), ...rest].join('/'),
      read ? withHowToRun(text) : text
    );
  }
  for (const name of fs.readdirSync(OWN_COMMANDS).sort()) {
    files.set(
      `${COMMANDS_DIR}/${name}`,
      lf(fs.readFileSync(path.join(OWN_COMMANDS, name), 'utf8'))
    );
  }
  return files;
}

/**
 * What Claude Code reads in the npm package to take it as a plugin, by path
 * from the package's root. `manifest` is the package's own package.json.
 */
export function claudePluginFiles(manifest: unknown): Map<string, string> {
  const parsed = packageSchema.safeParse(manifest);
  if (!parsed.success) {
    throw new LilCaddieError(
      `The package.json the plugin is made from lacks something its manifest needs:\n${z.prettifyError(parsed.error)}`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'Add it to apps/cli/package.json: the plugin’s manifest is written from that file.',
        cause: parsed.error,
      }
    );
  }
  const {
    version,
    description,
    author,
    homepage,
    repository,
    license,
    keywords,
  } = parsed.data;
  const hooks = hookConfig('claude', PLUGIN_CLI, {perToolCall: false});
  const files = commandsAndSkills();
  files.set(
    '.claude-plugin/plugin.json',
    json({
      name: PLUGIN_NAME,
      version,
      description,
      author: {name: author},
      homepage,
      repository: repository.url.replace(/^git\+/, '').replace(/\.git$/, ''),
      license,
      keywords,
    })
  );
  files.set('hooks/hooks.json', json(hooks?.content));
  files.set(
    '.mcp.json',
    `${mcpConfig('claude', 'node', [`${PLUGIN_ROOT}/dist/lilcaddie-mcp.js`]).text}\n`
  );
  return files;
}

function json(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

const enabledSchema = z.looseObject({
  enabledPlugins: z.record(z.string(), z.unknown()).optional(),
});

function enabledIn(file: string): Readonly<Record<string, unknown>> {
  try {
    const parsed = enabledSchema.safeParse(
      JSON.parse(stripBom(fs.readFileSync(file, 'utf8')))
    );
    return parsed.success ? (parsed.data.enabledPlugins ?? {}) : {};
  } catch {
    // No such settings, or none that Claude Code could read either: they turn nothing on.
    return {};
  }
}

/**
 * Whether Claude Code's settings turn the lilcaddie plugin on, from any
 * marketplace. The settings nearer the work win, key by key, as they do there.
 */
export function claudePluginEnabled(home: string, root?: string): boolean {
  const enabled = {
    ...enabledIn(path.join(home, '.claude/settings.json')),
    ...(root === undefined
      ? {}
      : {
          ...enabledIn(path.join(root, '.claude/settings.json')),
          ...enabledIn(path.join(root, '.claude/settings.local.json')),
        }),
  };
  return Object.entries(enabled).some(
    ([id, on]) => id.startsWith(`${PLUGIN_NAME}@`) && on === true
  );
}
