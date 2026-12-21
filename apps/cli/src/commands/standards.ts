import * as fs from 'node:fs';
import * as path from 'node:path';

import {
  ADAPTER_LANGUAGES,
  CATALOGUES_DIR,
  EXAMPLE_BINDINGS,
  PROFILES,
  PROFILE_FILE,
  SENSITIVE_DATA,
  adapterTemplate,
  bundledLibrary,
  catalogueFromAsvsExport,
  catalogueName,
  checkLibrary,
  exampleBindings,
  explainStandard,
  libraryMarkdown,
  profileSchema,
  readBindings,
  readProjectPacks,
  readStandardsProfile,
  trialPasses,
  tryBinding,
  type Engine,
} from '@lilcaddie/core';
import {
  LilCaddieError,
  errorChain,
  oneLine,
  parseId,
  stripBom,
  writeFileWhole,
  type RunId,
} from '@lilcaddie/shared';

import {
  EXIT_NOT_YET,
  EXIT_OK,
  UsageError,
  each,
  required,
  text,
  whole,
  type CliIo,
  type Command,
  type Parsed,
} from '../command.js';
import {agentText, printJson, wantsJson} from '../json.js';

/** The largest ASVS export read. OWASP's 5.0.0 export is about 300 KB. */
const MAX_EXPORT_BYTES = 10 * 1024 * 1024;

function reasonOf(args: Parsed): string {
  return text(args, 'reason') ?? '';
}

function runOf(args: Parsed): RunId | undefined {
  const raw = text(args, 'run');
  return raw === undefined ? undefined : parseId('run', raw);
}

function conditionText(
  condition:
    | {
        readonly all?: readonly string[] | undefined;
        readonly any?: readonly string[] | undefined;
      }
    | undefined
): string {
  const all = condition?.all ?? [];
  const any = condition?.any;
  const parts = [
    ...(all.length === 0 ? [] : [all.join(' and ')]),
    ...(any === undefined ? [] : [`any of ${any.join(', ')}`]),
  ];
  return parts.length === 0 ? 'always' : parts.join('; ');
}

async function previewCommand(
  io: CliIo,
  args: Parsed,
  engine: Engine,
  stage: 'resolve' | 'enforce'
): Promise<number> {
  const preview = await engine.previewStandards({
    stage,
    runId: runOf(args),
    spec: text(args, 'spec'),
  });
  if (wantsJson(args)) {
    printJson(io, 'standards', {
      stage,
      pass: preview.pass,
      runId: preview.runId,
      message: agentText(preview.message),
      obligations:
        preview.obligations === null ? null : agentText(preview.obligations),
    });
  } else {
    if (stage === 'resolve' && preview.obligations !== null)
      io.out(preview.obligations);
    io.out(preview.message);
    io.out(
      'Nothing was recorded: the standards gate records its result when the run is judged.'
    );
  }
  return preview.pass ? EXIT_OK : EXIT_NOT_YET;
}

async function signed(
  io: CliIo,
  engine: Engine,
  input: Parameters<Engine['recordStandardsSignoff']>[0]
): Promise<number> {
  const row = await engine.recordStandardsSignoff(input);
  io.out(
    `Sign-off ${row.id} recorded: ${row.kind} ${oneLine(row.subject)}${row.runId === null ? '' : ` in run ${row.runId}`}, by ${row.by}. It counts from the next judging.`
  );
  return EXIT_OK;
}

function readJson(file: string): unknown {
  const stat = fs.statSync(file);
  if (stat.size > MAX_EXPORT_BYTES) {
    throw new LilCaddieError(
      `${file} is larger than ${MAX_EXPORT_BYTES} bytes.`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'Give OWASP’s JSON export of ASVS. Nothing was written.',
      }
    );
  }
  try {
    return JSON.parse(stripBom(fs.readFileSync(file, 'utf8'))) as unknown;
  } catch (error) {
    throw new LilCaddieError(`${file} is not JSON.`, {
      code: 'E_INVALID_INPUT',
      hint: 'Give OWASP’s JSON export of ASVS. Nothing was written.',
      cause: error,
    });
  }
}

export const STANDARDS_COMMANDS: Readonly<Record<string, Command>> = {
  'standards list': {
    usage: 'lilcaddie standards list',
    summary:
      'The rule packs: the library’s version and hash, its packs and what pulls each in, its patterns, and this project’s profile, bindings and packs, each approved or not.',
    needs: 'project',
    json: true,
    run: ({io, args, engine}) => {
      const {library, hash} = bundledLibrary();
      const root = engine.standardsRoot();
      const profile = readStandardsProfile(root);
      const signoffs = engine
        .standardsSignoffs()
        .filter(one => one.state === 'in-force');
      const approved = (file: string, fileHash: string): boolean =>
        signoffs.some(
          one =>
            one.kind === 'approve' &&
            one.subject === file &&
            one.hash === fileHash
        );
      const bindings = readBindings(root).map(one =>
        one.ok
          ? {
              path: one.path,
              approved: approved(one.path, one.hash),
              problem: null,
            }
          : {path: one.path, approved: false, problem: one.problem}
      );
      const packs = readProjectPacks(root).map(one =>
        one.ok
          ? {
              path: one.path,
              approved: approved(one.path, one.hash),
              problem: null,
            }
          : {path: one.path, approved: false, problem: one.problem}
      );
      if (wantsJson(args)) {
        printJson(io, 'standards', {
          library: {name: library.name, version: library.version, hash},
          packs: library.packs.map(one => ({
            id: one.id,
            kind: one.kind,
            when: one.when,
            controls: one.controls.length,
          })),
          patterns: library.patterns.map(one => ({id: one.id, auto: one.auto})),
          capabilities: library.capabilities.map(one => one.id),
          profile: !profile.found
            ? null
            : profile.document.ok
              ? profile.document.value
              : {problem: profile.document.problem},
          bindings,
          projectPacks: packs,
          signoffsInForce: signoffs.length,
        });
        return EXIT_OK;
      }
      io.out(
        `Library ${library.name} ${library.version} (${hash.slice(0, 12)}): ${library.controls.length} controls, ${library.packs.length} packs, ${library.patterns.length} patterns.`
      );
      io.out('Packs, and the capability tags that pull each in:');
      for (const pack of library.packs)
        io.out(
          `  ${pack.id.padEnd(18)} ${conditionText(pack.when)} (${pack.controls.length} controls)`
        );
      io.out(
        `Capability tags: ${library.capabilities.map(one => one.id).join(', ')}.`
      );
      io.out(
        `Patterns: ${library.patterns.map(one => `${one.id}${one.auto ? '' : ' (tag only)'}`).join(', ')}.`
      );
      io.out(
        !profile.found
          ? `Profile: none (${PROFILE_FILE}). The project is held to ASVS level 2; \`lilcaddie standards init\` sets one.`
          : profile.document.ok
            ? `Profile: ${profile.document.value.profile}${profile.document.value.sensitive.length === 0 ? '' : `, holding ${profile.document.value.sensitive.join(', ')} data`}.`
            : `Profile: unreadable. ${profile.document.problem}`
      );
      for (const [what, list] of [
        ['Binding', bindings],
        ['Pack', packs],
      ] as const) {
        for (const one of list)
          io.out(
            `${what}: ${one.path}, ${one.problem ?? (one.approved ? 'approved as it stands' : 'not approved as it stands')}.`
          );
      }
      io.out(
        `${signoffs.length} sign-off(s) in force; \`lilcaddie standards signoffs\` lists them.`
      );
      return EXIT_OK;
    },
  },
  'standards show': {
    usage: 'lilcaddie standards show <id>',
    summary:
      'One control, pack, pattern, concept or capability of the library: what it asks, where its rule comes from, and how it is checked.',
    needs: 'nothing',
    run: ({io, args}) => {
      const id = required(
        args,
        0,
        'the id of a control, pack, pattern or concept'
      );
      const lines = explainStandard(bundledLibrary().library, id);
      if (lines === null) {
        throw new UsageError(
          `"${id}" is not a control, pack, pattern, concept or capability. \`lilcaddie standards list\` lists them.`
        );
      }
      for (const line of lines) io.out(line);
      return EXIT_OK;
    },
  },
  'standards markdown': {
    usage: 'lilcaddie standards markdown',
    summary:
      'The library as Markdown for people to read, generated from its JSON.',
    needs: 'nothing',
    run: ({io}) => {
      io.out(libraryMarkdown(bundledLibrary().library, exampleBindings()));
      return EXIT_OK;
    },
  },
  'standards obligations': {
    usage: 'lilcaddie standards obligations [--run <id>] [--spec <file>]',
    summary:
      'What a feature owes: the rule packs its specification’s Capabilities section pulls in, at the project’s level, as the standards gate resolves them. The current run’s, or a specification’s. Records nothing.',
    options: {run: {type: 'string'}, spec: {type: 'string'}},
    needs: 'project',
    json: true,
    run: ({io, args, engine}) => previewCommand(io, args, engine, 'resolve'),
  },
  'standards check': {
    usage: 'lilcaddie standards check [--run <id>] [--spec <file>]',
    summary:
      'Runs the check of every obligation now, as the standards gate does at verification, and says which pass. Records nothing.',
    options: {run: {type: 'string'}, spec: {type: 'string'}},
    needs: 'project',
    json: true,
    run: ({io, args, engine}) => previewCommand(io, args, engine, 'enforce'),
  },
  'standards concepts': {
    usage: 'lilcaddie standards concepts',
    summary:
      'The concepts a binding maps to a framework, with what each means and hints for known frameworks.',
    needs: 'nothing',
    run: ({io}) => {
      for (const concept of bundledLibrary().library.concepts) {
        io.out(`${concept.id}: ${concept.meaning}`);
        for (const [framework, hint] of Object.entries(concept.hints))
          io.out(`  ${framework}: ${hint}`);
      }
      return EXIT_OK;
    },
  },
  'standards example': {
    usage: 'lilcaddie standards example <framework>',
    summary: `Print an example binding to start a project’s from: ${Object.keys(EXAMPLE_BINDINGS).join(', ')}. It counts for nothing until it is the project’s own file and a person approved it.`,
    needs: 'nothing',
    run: ({io, args}) => {
      const framework = required(args, 0, 'the framework');
      const example = EXAMPLE_BINDINGS[framework];
      if (example === undefined) {
        throw new UsageError(
          `There is no example for "${framework}". There are: ${Object.keys(EXAMPLE_BINDINGS).join(', ')}.`
        );
      }
      io.out(JSON.stringify(example, null, 2));
      return EXIT_OK;
    },
  },
  'standards adapter': {
    usage: 'lilcaddie standards adapter <language>',
    summary: `Print an adapter to start from, which hands the library’s cases to the project’s own code and prints its answers: ${ADAPTER_LANGUAGES.join(', ')}.`,
    needs: 'nothing',
    run: ({io, args}) => {
      const language = required(args, 0, 'the language');
      const known = ADAPTER_LANGUAGES.find(one => one === language);
      if (known === undefined)
        throw new UsageError(
          `There is no adapter for "${language}". There are: ${ADAPTER_LANGUAGES.join(', ')}.`
        );
      io.out(adapterTemplate(known));
      return EXIT_OK;
    },
  },
  'standards bindings': {
    usage: 'lilcaddie standards bindings',
    summary:
      'Tries each binding in .lilcaddie/standards/bindings on its own samples: each concept’s check must pass its good samples and fail its bad ones. Command checks are tried only once a person approved the binding.',
    needs: 'project',
    run: async ({io, engine}) => {
      const documents = readBindings(engine.standardsRoot());
      if (documents.length === 0) {
        io.out(
          'There is no binding. `lilcaddie standards example <framework>` prints one to start from.'
        );
        return EXIT_NOT_YET;
      }
      let pass = true;
      for (const document of documents) {
        if (!document.ok) {
          pass = false;
          io.out(`✗ ${document.problem}`);
          continue;
        }
        const trial = await tryBinding(
          bundledLibrary().library,
          document.value,
          {}
        );
        pass &&= trialPasses(trial, true);
        io.out(
          `${trialPasses(trial, true) ? '✓' : '✗'} ${document.path} (${document.value.framework})`
        );
        for (const problem of trial.problems) io.out(`    ${problem}`);
        for (const concept of trial.concepts) {
          const state =
            concept.problems.length > 0
              ? `✗ ${concept.problems.join(' ')}`
              : concept.untried
                ? '… tried once approved'
                : '✓';
          io.out(`    ${concept.concept}: ${state}`);
        }
      }
      return pass ? EXIT_OK : EXIT_NOT_YET;
    },
  },
  'standards import-asvs': {
    usage: 'lilcaddie standards import-asvs <export.json>',
    summary:
      'Read OWASP’s JSON export of ASVS into a catalogue under .lilcaddie/standards/catalogues, and check the library against it: every control must cite a requirement the catalogue has, at the control’s level. This is how an ASVS upgrade is checked before it is used.',
    needs: 'project',
    run: ({io, args, engine}) => {
      const file = path.resolve(io.cwd, required(args, 0, 'the export file'));
      const catalogue = catalogueFromAsvsExport(
        readJson(file),
        path.basename(file)
      );
      const {library} = bundledLibrary();
      const name = catalogueName(catalogue.standard, catalogue.version);
      const target = path.join(
        engine.standardsRoot(),
        CATALOGUES_DIR,
        `${name}.json`
      );
      try {
        fs.mkdirSync(path.dirname(target), {recursive: true});
        writeFileWhole(target, `${JSON.stringify(catalogue, null, 2)}\n`);
      } catch (error) {
        throw new LilCaddieError(
          `The catalogue could not be written to ${target}: ${errorChain(error)}`,
          {
            code: 'E_LILCADDIE',
            hint: 'Check the folder can be written to.',
            cause: error,
          }
        );
      }
      io.out(
        `Catalogue ${name} written: ${catalogue.requirements.length} requirements in ${catalogue.chapters.length} chapters.`
      );
      const problems = checkLibrary(library, {
        ...library.catalogues,
        [name]: catalogue,
      });
      if (problems.length === 0) {
        io.out(
          `Every control the library ${library.version} cites in ASVS ${catalogue.version} is there, at its level.`
        );
        return EXIT_OK;
      }
      for (const problem of problems) io.out(`✗ ${problem}`);
      return EXIT_NOT_YET;
    },
  },
  'standards init': {
    usage:
      'lilcaddie standards init --profile <prototype|internal|public|regulated> [--sensitive <money|health|identity>]... [--services <n>] [--team-size <n>] [--frontend] [--cli] [--scale <small|medium|large>]',
    summary: `Human only. Set the project’s risk profile in ${PROFILE_FILE}, and approve it as written: it says what level the project is held to (ASVS level 2 for any, 3 for regulated work or money, health or identity data) and the signals architecture patterns go by. A profile edited later counts once a person approves it again. Lowering the level is a separate sign-off.`,
    options: {
      profile: {type: 'string'},
      sensitive: {type: 'string', multiple: true},
      services: {type: 'string'},
      'team-size': {type: 'string'},
      frontend: {type: 'boolean'},
      cli: {type: 'boolean'},
      scale: {type: 'string'},
    },
    needs: 'project',
    humanOnly: true,
    run: async ({io, args, engine}) => {
      const target = path.join(engine.standardsRoot(), PROFILE_FILE);
      if (fs.existsSync(target)) {
        throw new UsageError(
          `${PROFILE_FILE} is there already. Edit it, or remove it first.`
        );
      }
      const services = whole(args, 'services', 0);
      const teamSize = whole(args, 'team-size', 0);
      const scale = text(args, 'scale');
      const parsed = profileSchema.safeParse({
        profile: text(args, 'profile'),
        sensitive: each(args, 'sensitive'),
        signals: {
          ...(services === undefined ? {} : {services}),
          ...(teamSize === undefined ? {} : {teamSize}),
          ...(args.values['frontend'] === true ? {frontend: true} : {}),
          ...(args.values['cli'] === true ? {cli: true} : {}),
          ...(scale === undefined ? {} : {scale}),
        },
      });
      if (!parsed.success) {
        throw new UsageError(
          `--profile is one of ${PROFILES.join(', ')}; --sensitive one of ${SENSITIVE_DATA.join(', ')}; --scale small, medium or large.`
        );
      }
      fs.mkdirSync(path.dirname(target), {recursive: true});
      writeFileWhole(target, `${JSON.stringify(parsed.data, null, 2)}\n`);
      const described = `${parsed.data.profile}${parsed.data.sensitive.length === 0 ? '' : `, holding ${parsed.data.sensitive.join(', ')} data`}`;
      try {
        await engine.recordStandardsSignoff({
          kind: 'approve',
          subject: PROFILE_FILE,
          reason: `Set with lilcaddie standards init: ${described}.`,
        });
      } catch (error) {
        // A profile no person approved counts for nothing: leave none behind.
        fs.rmSync(target, {force: true});
        throw error;
      }
      io.out(
        `Wrote and approved ${PROFILE_FILE}: ${described}. Commit it with the code.`
      );
      return EXIT_OK;
    },
  },
  'standards approve': {
    usage: 'lilcaddie standards approve <file> --reason <what you checked>',
    summary: `Human only. Approve the profile (${PROFILE_FILE}), a binding or a project pack exactly as it now stands, after reading it. Its hash is recorded, a binding's with the files its adapter runs; once one changes, it needs approving again. A binding is refused if its checks cannot tell its samples apart.`,
    options: {reason: {type: 'string'}},
    needs: 'project',
    humanOnly: true,
    run: ({io, args, engine}) =>
      signed(io, engine, {
        kind: 'approve',
        subject: required(args, 0, 'the file to approve'),
        reason: reasonOf(args),
      }),
  },
  'standards not-applicable': {
    usage:
      'lilcaddie standards not-applicable <control|capability:<tag>> --reason <why> [--run <id>]',
    summary:
      'Human only. Set a rule aside where it does not apply, with the reason: in every run, or in one with --run. It is listed with every manifest, never silently gone. capability:<tag> clears a capability the backstop names wrongly.',
    options: {reason: {type: 'string'}, run: {type: 'string'}},
    needs: 'project',
    humanOnly: true,
    run: ({io, args, engine}) => {
      const runId = text(args, 'run');
      return signed(io, engine, {
        kind: 'not-applicable',
        subject: required(args, 0, 'the control'),
        reason: reasonOf(args),
        ...(runId === undefined ? {} : {runId}),
      });
    },
  },
  'standards drop': {
    usage: 'lilcaddie standards drop <control> --run <id> --reason <why>',
    summary:
      'Human only. Let a run drop an obligation an earlier phase of it fixed, as when the specification changed. Without this, a dropped obligation fails the gate.',
    options: {reason: {type: 'string'}, run: {type: 'string'}},
    needs: 'project',
    humanOnly: true,
    run: ({io, args, engine}) =>
      signed(io, engine, {
        kind: 'drop',
        subject: required(args, 0, 'the control'),
        runId: text(args, 'run') ?? '',
        reason: reasonOf(args),
      }),
  },
  'standards lower': {
    usage: 'lilcaddie standards lower --level <1|2> --reason <why>',
    summary:
      'Human only. Let the project’s profile ask for a lower ASVS level than its risk calls for. The profile must ask for it too.',
    options: {level: {type: 'string'}, reason: {type: 'string'}},
    needs: 'project',
    humanOnly: true,
    run: ({io, args, engine}) =>
      signed(io, engine, {
        kind: 'lower-level',
        subject: text(args, 'level') ?? '',
        reason: reasonOf(args),
      }),
  },
  'standards revoke': {
    usage: 'lilcaddie standards revoke <id>',
    summary:
      'Human only. Take back a rule-pack sign-off; what it allowed counts no longer from the next judging.',
    needs: 'project',
    humanOnly: true,
    run: ({io, args, engine}) => {
      const row = engine.revokeStandardsSignoff(
        required(args, 0, 'the id of the sign-off')
      );
      io.out(`Sign-off ${row.id} revoked.`);
      return EXIT_OK;
    },
  },
  'standards signoffs': {
    usage: 'lilcaddie standards signoffs',
    summary:
      'The rule-pack sign-offs, newest first: what each allowed, who signed it, when and why, and whether it is in force.',
    needs: 'project',
    run: ({io, engine}) => {
      const rows = engine.standardsSignoffs();
      if (rows.length === 0) {
        io.out('No rule-pack sign-off is recorded.');
        return EXIT_OK;
      }
      for (const row of rows) {
        io.out(
          `  ${row.id}  ${row.state}  ${row.kind}  ${oneLine(row.subject)}${row.runId === null ? '' : `  run ${row.runId}`}  ${row.by}  ${row.createdAt}  ${oneLine(row.reason)}`
        );
      }
      return EXIT_OK;
    },
  },
};
