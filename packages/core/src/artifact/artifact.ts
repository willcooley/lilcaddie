import * as path from 'node:path';
import {z} from 'zod';

import {
  LilCaddieError,
  NAME_PATTERN,
  PROJECT_DIR,
  canonicalJson,
  isInside,
  lf,
  sha256,
  toPosix,
  withoutTrailing,
} from '@lilcaddie/shared';

import {compileTemplate, type CompiledTemplate} from './template.js';

const artifactTemplateSchema = z.strictObject({
  name: z.string().regex(NAME_PATTERN),
  output: z.string().min(1),
  body: z.string(),
  description: z.string().default(''),
});

const RESERVED_PROJECT_DIRS: ReadonlySet<string> = new Set([
  'state',
  'loops',
  'artifacts',
  'gates',
  'skills',
  'commands',
  'schema',
]);

function isReservedPath(relative: string): boolean {
  const segments = relative.toLowerCase().split('/');
  if (segments[0] === '.git') return true;
  if (segments[0] !== PROJECT_DIR) return false;
  return segments.length <= 2 || RESERVED_PROJECT_DIRS.has(segments[1] ?? '');
}

export interface ArtifactTemplate {
  readonly name: string;
  readonly description: string;
  readonly sha256: string;
  readonly renderPath: CompiledTemplate;
  readonly renderBody: CompiledTemplate;
}

export interface RenderedArtifact {
  readonly path: string;
  readonly absolute: string;
  readonly content: string;
  readonly sha256: string;
  readonly dataSha256: string;
}

export function parseArtifactTemplate(
  input: unknown,
  source: string
): ArtifactTemplate {
  const parsed = artifactTemplateSchema.safeParse(input);
  if (!parsed.success) {
    throw new LilCaddieError(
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
    throw new LilCaddieError(
      `Artifact "${template.name}" would be written to "${relative}", which is not a path inside the repository.`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'Use a relative output path such as docs/lilcaddie/{{run.id}}.md, built only from values that are set.',
      }
    );
  }
  if (isReservedPath(toPosix(path.relative(root, absolute)))) {
    throw new LilCaddieError(
      `Artifact "${template.name}" would be written to "${relative}", which lilcaddie or git depends on.`,
      {
        code: 'E_INVALID_INPUT',
        hint: `Write artifacts outside .git and outside ${PROJECT_DIR}/state, ${PROJECT_DIR}/loops and ${PROJECT_DIR}/artifacts, for example docs/lilcaddie/{{run.id}}.md or ${PROJECT_DIR}/reports/{{run.id}}.md.`,
      }
    );
  }
  const content = `${withoutTrailing(lf(template.renderBody(data)), /\n/)}\n`;
  return {
    path: relative,
    absolute,
    content,
    sha256: sha256(content),
    dataSha256: sha256(canonicalJson(data)),
  };
}
