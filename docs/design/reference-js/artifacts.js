// Deterministic artifacts: (template, ledger data) → bytes.
//
// Every render records sha256 of the output, the template and the data snapshot.
// `looprig artifact verify` re-renders from the stored snapshot and compares, so
// an artifact is provably reproducible and provably unedited.
import fs from 'node:fs';
import path from 'node:path';
import { splitFrontmatter } from './frontmatter.js';
import { renderTemplate } from './template.js';
import { RigError, canonical, lf, sha256, toPosix } from './util.js';

export function listArtifactTemplates(project) {
  const dir = project.paths.artifacts;
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => /\.(md|txt|json|ya?ml|html)$/.test(f))
    .sort()
    .map((f) => f.replace(/\.[^.]+$/, ''));
}

export function loadArtifactTemplate(project, name) {
  const dir = project.paths.artifacts;
  const file = fs.existsSync(dir) ? fs.readdirSync(dir).find((f) => f.replace(/\.[^.]+$/, '') === name) : null;
  if (!file) {
    const known = listArtifactTemplates(project);
    throw new RigError(`No artifact template "${name}" in .looprig/artifacts/.`, {
      hint: known.length ? `Known artifacts: ${known.join(', ')}.` : 'Create .looprig/artifacts/<name>.md with an `output:` path in its frontmatter.',
    });
  }
  const raw = lf(fs.readFileSync(path.join(dir, file), 'utf8'));
  const { data, body } = splitFrontmatter(raw);
  const ext = path.extname(file);
  return {
    name,
    file: `.looprig/artifacts/${file}`,
    output: data.output || `docs/looprig/{{run.id}}-${name}${ext}`,
    description: data.description || '',
    body,
    templateSha: sha256(raw),
  };
}

export function renderArtifact(root, tpl, data) {
  const rel = toPosix(renderTemplate(tpl.output, data).trim()).replace(/^\.\//, '');
  const abs = path.resolve(root, rel);
  if (!rel || path.isAbsolute(rel) || !abs.startsWith(path.resolve(root) + path.sep)) {
    throw new RigError(`Artifact "${tpl.name}" output path "${rel}" escapes the repository.`, { hint: 'Use a relative path such as docs/looprig/{{run.id}}.md.' });
  }
  const content = `${lf(renderTemplate(tpl.body, data)).replace(/\n+$/, '')}\n`;
  return { path: rel, abs, content, sha256: sha256(content), dataSha: sha256(canonical(data)) };
}
