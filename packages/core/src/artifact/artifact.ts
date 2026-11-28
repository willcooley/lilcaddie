/**
 * Deterministic artifacts: (template, data) → bytes.
 *
 * An artifact is a file rendered from recorded data. The same template and
 * the same data always give the same bytes, so a render can be reproduced
 * later from its stored data, and a hand-edited artifact can be detected.
 */
import * as path from 'node:path';
import {z} from 'zod';

import {
  LooprigError,
  NAME_PATTERN,
  PROJECT_DIR,
  canonicalJson,
  isInside,
  lf,
  sha256,
  toPosix,
} from '@looprig/shared';

import {compileTemplate, type CompiledTemplate} from './template.js';

const artifactTemplateSchema = z.strictObject({
  name: z.string().regex(NAME_PATTERN),
  /** Repository-relative output path. May use the template language. */
  output: z.string().min(1),
  body: z.string(),
  description: z.string().default(''),
});

/** Parts of the project directory an artifact may never be written into. */
const RESERVED_PROJECT_DIRS: ReadonlySet<string> = new Set([
  'state',
  'loops',
  'artifacts',
  'gates',
  'skills',
  'commands',
  'schema',
]);

/**
 * True when a repository-relative path is one looprig or git depends on: the
 * store, the definitions, or anything under `.git`. Compared without regard to
 * case, because Windows and macOS would resolve `.GIT` to `.git`.
 */
function isReservedPath(relative: string): boolean {
  const segments = relative.toLowerCase().split('/');
  if (segments[0] === '.git') return true;
  if (segments[0] !== PROJECT_DIR) return false;
  // Directly inside the project directory (config.json, orchestrator.json),
  // or inside one of its reserved directories.
  return segments.length <= 2 || RESERVED_PROJECT_DIRS.has(segments[1] ?? '');
}

export interface ArtifactTemplate {
  readonly name: string;
  readonly description: string;
  /** Hash of the output path template and the body. */
  readonly sha256: string;
  readonly renderPath: CompiledTemplate;
  readonly renderBody: CompiledTemplate;
}

export interface RenderedArtifact {
  /** Repository-relative, forward slashes. */
  readonly path: string;
  readonly absolute: string;
  readonly content: string;
  readonly sha256: string;
  readonly dataSha256: string;
}

/**
 * Parses an untrusted artifact template and compiles it, so every template
 * error surfaces when the template is loaded rather than mid-run.
 *
 * @throws LooprigError `E_INVALID_DEFINITION`.
 */
export function parseArtifactTemplate(
  input: unknown,
  source: string
): ArtifactTemplate {
  const parsed = artifactTemplateSchema.safeParse(input);
  if (!parsed.success) {
    throw new LooprigError(
      `${source}: the artifact template is invalid.\n${z.prettifyError(parsed.error)}`,
      {
        code: 'E_INVALID_DEFINITION',
        hint: 'An artifact template is { name: "run-report", output: "docs/{{run.id}}.md", body: "…" }.',
      }
    );
  }
  const {name, output, body, description} = parsed.data;
  return {
    name,
    description,
    sha256: sha256(canonicalJson({output, body})),
    renderPath: compileTemplate(output, `${source} output path`),
    renderBody: compileTemplate(body, `${source} body`),
  };
}

/**
 * Renders a template against data. Pure apart from resolving the path: it
 * writes nothing.
 *
 * @throws LooprigError `E_INVALID_INPUT` if the rendered path is empty,
 *     absolute, escapes the repository, or is a path looprig or git depends on.
 */
export function renderArtifact(
  root: string,
  template: ArtifactTemplate,
  data: unknown
): RenderedArtifact {
  const relative = toPosix(template.renderPath(data).trim()).replace(
    /^\.\//,
    ''
  );
  const absolute = path.resolve(root, relative);
  if (
    relative === '' ||
    relative.endsWith('/') ||
    path.isAbsolute(relative) ||
    !isInside(root, absolute)
  ) {
    throw new LooprigError(
      `Artifact "${template.name}" would be written to "${relative}", which is not a path inside the repository.`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'Use a relative output path such as docs/looprig/{{run.id}}.md, built only from values that are set.',
      }
    );
  }
  // Judged on the resolved path, so "docs/../.git/config" is caught too.
  if (isReservedPath(toPosix(path.relative(root, absolute)))) {
    throw new LooprigError(
      `Artifact "${template.name}" would be written to "${relative}", which looprig or git depends on.`,
      {
        code: 'E_INVALID_INPUT',
        hint: `Write artifacts outside .git and outside ${PROJECT_DIR}/state, ${PROJECT_DIR}/loops and ${PROJECT_DIR}/artifacts, for example docs/looprig/{{run.id}}.md or ${PROJECT_DIR}/reports/{{run.id}}.md.`,
      }
    );
  }
  // One trailing newline, LF only: byte-identical on every platform.
  const content = `${lf(template.renderBody(data)).replace(/\n+$/, '')}\n`;
  return {
    path: relative,
    absolute,
    content,
    sha256: sha256(content),
    dataSha256: sha256(canonicalJson(data)),
  };
}
