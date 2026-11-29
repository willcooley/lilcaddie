// Gate: the plan splits the work into units that cannot collide.
//
//   {"type": "custom", "name": "units-isolated", "options": {}}
//
// A unit is a "### U-<n> <name>" section of plan.md that owns files:
//
//   ### U-1 Export logic
//   Files: `src/orders/export.ts`, `src/orders/csv.ts`
//   Depends on: none
//   - [ ] T-1 [AC-1] ...
//
// It passes only when every task belongs to a unit, every unit names the
// files it owns, no file is owned by two units, and a unit depends only on
// units above it. Units that do not depend on each other can then be built
// at the same time, by different workers, without touching the same file.
//
// With the option "placed", every owned file that does not exist yet must
// also be named in one section of another of the run's documents, where its
// place in the repository is justified:
//
//   "options": {"placed": {"doc": "architecture", "section": "File placement"}}
//
// The two labelled lines may be list items and may be emphasised
// ("- **Files:** ..."): the label is what is read, not how it is set.
import * as fs from 'node:fs';
import * as path from 'node:path';

import {
  labelled,
  readDoc,
  sectionBody,
  taskLine,
  withoutCode,
  notApplicable,
} from './lib/work.mjs';

const UNIT = /^###\s+(U-\d+)\b\s*(.*)$/;
const HEADING = /^#{1,3}\s/;

/** A path as written, made comparable: forward slashes, no ./ or trailing /. */
function normalize(file) {
  return file
    .trim()
    .replaceAll('\\', '/')
    .replace(/^\.\//, '')
    .replace(/\/+$/, '');
}

/** True when two owned paths are the same, or one is a folder holding the other. */
function overlaps(a, b) {
  const [x, y] = [a.toLowerCase(), b.toLowerCase()];
  return x === y || x.startsWith(`${y}/`) || y.startsWith(`${x}/`);
}

function parseUnits(text) {
  const units = [];
  const strays = [];
  let current = null;
  for (const line of withoutCode(text).split(/\r?\n/)) {
    const unit = UNIT.exec(line);
    if (unit !== null) {
      current = {
        id: unit[1],
        name: unit[2].trim(),
        files: null,
        depends: null,
        tasks: [],
      };
      units.push(current);
      continue;
    }
    // Any other heading of this level or above ends the unit.
    if (HEADING.test(line)) {
      current = null;
      continue;
    }
    const task = taskLine(line);
    if (task !== null) {
      if (current === null) strays.push(task.id);
      else current.tasks.push(task.id);
      continue;
    }
    if (current === null) continue;
    const files = labelled(line, 'Files');
    if (files !== null) {
      current.files = [...files.matchAll(/`([^`]+)`/g)].map(match =>
        normalize(match[1])
      );
      continue;
    }
    const depends = labelled(line, 'Depends on');
    if (depends !== null) current.depends = depends.match(/U-\d+/g) ?? [];
  }
  return {units, strays};
}

/**
 * Adds a problem for each owned file that is new and that the named section
 * does not place. A file that is already in the repository has its place;
 * only one the work will create needs it justified.
 */
function unplaced(context, gate, units, problems) {
  const placed = gate.options?.placed;
  if (placed === undefined || placed === null) return;
  const doc = readDoc(context, gate, String(placed.doc));
  if (!doc.ok) {
    problems.push(doc.message);
    return;
  }
  const section = String(placed.section);
  const body = sectionBody(doc.text, section);
  if (body === null) {
    problems.push(`${doc.rel} has no "## ${section}" section: add it`);
    return;
  }
  const written = body.replaceAll('\\', '/').toLowerCase();
  const root = path.resolve(context.root);
  for (const unit of units) {
    for (const file of unit.files ?? []) {
      const resolved = path.resolve(root, file);
      if (resolved !== root && !resolved.startsWith(root + path.sep)) {
        problems.push(
          `${unit.id} owns \`${file}\`, which is outside the repository: give a path inside it`
        );
        continue;
      }
      if (fs.existsSync(resolved)) continue;
      if (!written.includes(file.toLowerCase())) {
        problems.push(
          `${unit.id} creates \`${file}\`, and "${section}" in ${doc.rel} does not name it: add one line there giving that exact path, who uses it, what kind of file it is, and the existing file whose place and name it copies`
        );
      }
    }
  }
}

export default (context, gate) => {
  const skip = notApplicable(context, gate);
  if (skip !== null) return {pass: true, message: skip};
  const plan = readDoc(context, gate, 'plan');
  if (!plan.ok) return {pass: false, message: plan.message};
  const {units, strays} = parseUnits(plan.text);
  const problems = [];

  if (units.length === 0) {
    return {
      pass: false,
      message: `${plan.rel} has no work units. Group the tasks under headings "### U-1 <name>", each followed by a line "Files: \`path\`, \`path\`" and a line "Depends on: none" or "Depends on: U-1".`,
    };
  }
  if (strays.length > 0) {
    problems.push(
      `${strays.join(', ')} are not inside a work unit: move each under the "### U-<n>" that owns its files`
    );
  }
  const seen = new Set();
  units.forEach((unit, index) => {
    if (seen.has(unit.id))
      problems.push(
        `${unit.id} is used for two units: number them U-1, U-2, ...`
      );
    seen.add(unit.id);
    if (unit.tasks.length === 0) problems.push(`${unit.id} has no tasks`);
    if (unit.files === null || unit.files.length === 0) {
      problems.push(
        `${unit.id} does not say which files it owns: add a line "Files: \`path\`" with each path in backticks`
      );
    }
    if (unit.depends === null) {
      problems.push(
        `${unit.id} does not say what it depends on: add "Depends on: none" or "Depends on: U-<n>"`
      );
    }
    const earlier = new Set(units.slice(0, index).map(other => other.id));
    for (const needed of unit.depends ?? []) {
      if (!earlier.has(needed)) {
        problems.push(
          `${unit.id} depends on ${needed}, which is not a unit above it: a unit may depend only on units written before it`
        );
      }
    }
  });
  for (let i = 0; i < units.length; i++) {
    for (let j = i + 1; j < units.length; j++) {
      for (const a of units[i].files ?? []) {
        for (const b of units[j].files ?? []) {
          if (overlaps(a, b)) {
            problems.push(
              `${units[i].id} and ${units[j].id} both own \`${a === b ? a : `${a}\` / \`${b}`}\`: give each file to exactly one unit, by merging the units or moving the work`
            );
          }
        }
      }
    }
  }
  unplaced(context, gate, units, problems);
  if (problems.length > 0) {
    return {
      pass: false,
      message: `${plan.rel} does not isolate the work: ${problems.join('; ')}.`,
      evidence: {problems},
    };
  }
  const files = units.reduce((count, unit) => count + unit.files.length, 0);
  return {
    pass: true,
    message: `${units.length} work unit(s) own ${files} file(s), none shared.`,
    evidence: {
      units: units.map(unit => ({
        id: unit.id,
        files: unit.files,
        depends: unit.depends,
      })),
    },
  };
};
