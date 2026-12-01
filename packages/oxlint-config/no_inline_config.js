#!/usr/bin/env node
import {readFileSync, readdirSync, statSync} from 'node:fs';
import {join, relative} from 'node:path';

const SOURCE_FILE = /\.(?:[cm]?[jt]s|[jt]sx)$/;
const SKIPPED_DIRECTORIES = new Set(['node_modules', 'dist', 'coverage']);
const DIRECTIVE = /(?:\/\/|\/\*)\s*(?:oxlint|eslint)-(?:disable|enable)\b/;

function sourceFiles(path) {
  if (!statSync(path).isDirectory())
    return SOURCE_FILE.test(path) ? [path] : [];
  const files = [];
  for (const entry of readdirSync(path, {withFileTypes: true})) {
    if (entry.isDirectory()) {
      if (!SKIPPED_DIRECTORIES.has(entry.name)) {
        files.push(...sourceFiles(join(path, entry.name)));
      }
    } else if (SOURCE_FILE.test(entry.name)) {
      files.push(join(path, entry.name));
    }
  }
  return files;
}

export function inlineConfigComments(paths) {
  const found = [];
  for (const file of paths.flatMap(sourceFiles)) {
    const lines = readFileSync(file, 'utf8').split('\n');
    for (const [index, text] of lines.entries()) {
      if (DIRECTIVE.test(text)) {
        found.push({file, line: index + 1, text: text.trim()});
      }
    }
  }
  return found;
}

function main(paths) {
  if (paths.length === 0) {
    process.stderr.write(
      'lilcaddie-no-inline-config: give the paths to check, e.g. `lilcaddie-no-inline-config src`.\n'
    );
    return 2;
  }
  let found;
  try {
    found = inlineConfigComments(paths);
  } catch (error) {
    process.stderr.write(
      `lilcaddie-no-inline-config: could not read the files to check: ${error instanceof Error ? error.message : String(error)}\n`
    );
    return 2;
  }
  for (const {file, line, text} of found) {
    process.stderr.write(
      `${relative(process.cwd(), file)}:${line}  [N1] A comment may not switch a lint rule off. Fix the code; a genuine exception goes in this package's oxlint.config.ts (ask first).\n    ${text}\n`
    );
  }
  return found.length === 0 ? 0 : 1;
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2));
}
