import {
  MAP_DRAFT_KINDS,
  READING_VERDICTS,
  RULE_COMMANDS,
  SYMBOL_KINDS,
  coverageNotes,
  describeAffected,
  describeAppContext,
  describeArchitecture,
  describeOutline,
  describeReferences,
  describeRefresh,
  describeSymbols,
  type ArchitectureView,
  type MapDraft,
  type MapProposal,
  type RuleCheck,
  type RuleState,
  type RuleView,
} from '@lilcaddie/core';
import {invariant, namedFew, oneLine, quoted} from '@lilcaddie/shared';

import {
  EXIT_OK,
  UsageError,
  each,
  nonEmpty,
  required,
  text,
  whole,
  type Command,
  type Parsed,
} from '../command.js';

const MAX_PLACES_SHOWN = 10;

type DraftKind = MapDraft['kind'];

/** How each kind is proposed. A kind takes only the options its form names. */
const PROPOSE_FORMS: Readonly<Record<DraftKind, string>> = {
  explanation: 'lilcaddie map propose explanation <part> --text <text>',
  feature:
    'lilcaddie map propose feature <name> --file <path> [--file <path>]... --text <text>',
  walkthrough:
    'lilcaddie map propose walkthrough --step <part>=<text> [--step <part>=<text>]...',
  reading: `lilcaddie map propose reading <rule> --verdict ${READING_VERDICTS.join('|')} --text <text> [--at <path>[:<line>]]`,
};

function malformed(kind: DraftKind, problem: string): UsageError {
  return new UsageError(
    `${problem} Nothing was kept. Write it as: ${PROPOSE_FORMS[kind]}`
  );
}

function draftKind(args: Parsed): DraftKind {
  const given = args.positionals[0];
  const kind = MAP_DRAFT_KINDS.find(known => known === given);
  if (kind !== undefined) return kind;
  throw new UsageError(
    `${given === undefined ? 'Missing the kind of proposal' : `"${oneLine(given)}" is not a kind of proposal`}. It must be one of: ${MAP_DRAFT_KINDS.join(', ')}. Nothing was kept.`
  );
}

function stepOf(given: string): {part: string; text: string} {
  const at = given.indexOf('=');
  if (at <= 0) {
    throw malformed(
      'walkthrough',
      `--step takes <part>=<text>, got "${oneLine(given)}".`
    );
  }
  return {part: given.slice(0, at), text: given.slice(at + 1)};
}

function placeIn(given: string): {file: string; line?: number} {
  const [, file, line] = /^(.+):(\d+)$/.exec(given) ?? [];
  return file === undefined || line === undefined
    ? {file: given}
    : {file, line: Number(line)};
}

/** The draft that the words of `map propose` describe. The engine checks that what it names exists. */
function draftFrom(args: Parsed): MapDraft {
  const kind = draftKind(args);
  const stray = Object.keys(args.values).find(
    name => !PROPOSE_FORMS[kind].includes(`--${name} `)
  );
  if (stray !== undefined) {
    throw malformed(kind, `--${stray} is not an option for this kind.`);
  }
  const subject = (what: string): string => {
    const given = args.positionals[1];
    if (given === undefined || given.trim() === '') {
      throw malformed(kind, `Missing ${what}.`);
    }
    return given;
  };
  const words = (): string => {
    const given = nonEmpty(args, 'text');
    if (given === undefined) throw malformed(kind, 'Missing --text.');
    return given;
  };
  switch (kind) {
    case 'explanation':
      return {kind, part: subject('the part'), text: words()};
    case 'feature': {
      const name = subject('the name of the feature');
      const files = each(args, 'file');
      if (files.length === 0) throw malformed(kind, 'Missing --file.');
      return {kind, name, files, text: words()};
    }
    case 'walkthrough': {
      const extra = args.positionals[1];
      if (extra !== undefined) {
        throw malformed(kind, `"${oneLine(extra)}" was not expected.`);
      }
      const steps = each(args, 'step').map(stepOf);
      if (steps.length === 0) throw malformed(kind, 'Missing --step.');
      return {kind, steps};
    }
    case 'reading': {
      const rule = subject('the rule');
      const verdict = READING_VERDICTS.find(
        known => known === text(args, 'verdict')
      );
      if (verdict === undefined) {
        throw malformed(
          kind,
          `--verdict must be one of: ${READING_VERDICTS.join(', ')}.`
        );
      }
      const at = text(args, 'at');
      return {
        kind,
        rule,
        verdict,
        text: words(),
        ...(at === undefined ? {} : placeIn(at)),
      };
    }
  }
}

function proposalLines({
  id,
  subject,
  text: proposed,
  createdAt,
}: MapProposal): readonly string[] {
  return [
    '',
    `${id} — ${oneLine(subject)}, proposed at ${createdAt}`,
    quoted(proposed),
    `  To show it on the map: lilcaddie approve ${id}`,
    `  To turn it down: lilcaddie reject ${id}`,
  ];
}

function commandLines({commands}: RuleCheck): readonly string[] {
  if (commands.length === 0) {
    return [
      `No command was run: no rule names a command that this application has. A rule can name: ${RULE_COMMANDS.join(', ')}.`,
    ];
  }
  return commands.map(({kind, run, code}) => {
    const failed =
      code === 0
        ? ''
        : '. It failed, so a rule that names it and is not found broken stays not checked';
    return `Ran ${kind}: \`${oneLine(run)}\` exited ${code}${failed}.`;
  });
}

function brokenLine({id, title, places, judgedBy}: RuleView): string {
  const named = places.flatMap(({file, line}) =>
    file === null ? [] : [line === null ? file : `${file}:${line}`]
  );
  const where =
    named.length === 0
      ? 'no file was named'
      : `at ${namedFew(named, MAX_PLACES_SHOWN)}`;
  return oneLine(
    `- ${id} — ${title}: ${where}${judgedBy === null ? '' : ` (judged by: ${judgedBy})`}`
  );
}

function ruleLines({rules}: ArchitectureView): readonly string[] {
  const inState = (state: RuleState): readonly RuleView[] =>
    rules.filter(rule => rule.state === state);
  const broken = inState('broken');
  return [
    `${inState('met').length} met, ${broken.length} broken, ${inState('not-checked').length} not checked`,
    ...broken.map(brokenLine),
  ];
}

export const MAP_COMMANDS: Readonly<Record<string, Command>> = {
  index: {
    usage: 'lilcaddie index [--full]',
    summary: 'Bring the code map up to date with the source tree.',
    options: {full: {type: 'boolean'}},
    needs: 'project',
    run: async ({io, args, engine}) => {
      const refreshed = await engine.refreshCodeMap({
        full: args.values['full'] === true,
      });
      io.out(describeRefresh(refreshed, engine.codeMapStats()));
      return EXIT_OK;
    },
  },

  context: {
    usage: 'lilcaddie context',
    summary:
      'What lilcaddie knows about this application: packages, commands, what imports what, and what has been written about it.',
    needs: 'project',
    run: async ({io, engine}) => {
      const refreshed = await engine.refreshCodeMap();
      io.out(describeAppContext(engine.appContext()));
      for (const note of coverageNotes(refreshed)) io.out(note);
      return EXIT_OK;
    },
  },

  'map search': {
    usage: 'lilcaddie map search <name> [--kind <kind>] [--limit <n>]',
    summary: 'Find where something is defined.',
    options: {kind: {type: 'string'}, limit: {type: 'string'}},
    needs: 'project',
    run: async ({io, args, engine}) => {
      const query = required(args, 0, 'the name to look for');
      const kindText = text(args, 'kind');
      const kind = SYMBOL_KINDS.find(value => value === kindText);
      if (kindText !== undefined && kind === undefined) {
        throw new UsageError(
          `--kind must be one of: ${SYMBOL_KINDS.join(', ')}.`
        );
      }
      const refreshed = await engine.refreshCodeMap();
      io.out(
        describeSymbols(
          query,
          engine.searchSymbols({query, kind, limit: whole(args, 'limit')})
        )
      );
      for (const note of coverageNotes(refreshed)) io.out(note);
      return EXIT_OK;
    },
  },

  'map file': {
    usage: 'lilcaddie map file <path>',
    summary: 'Outline a file: what it defines, imports and is imported by.',
    needs: 'project',
    run: async ({io, args, engine}) => {
      const file = required(args, 0, 'the file');
      const refreshed = await engine.refreshCodeMap();
      const outline = engine.fileOutline(file);
      io.out(describeOutline(file, outline, engine.recallForPaths([file])));
      for (const note of coverageNotes(refreshed)) io.out(note);
      return EXIT_OK;
    },
  },

  'map refs': {
    usage: 'lilcaddie map refs <name> [--limit <n>]',
    summary: 'Find where a name is used. Matched by name alone.',
    options: {limit: {type: 'string'}},
    needs: 'project',
    run: async ({io, args, engine}) => {
      const name = required(args, 0, 'the name');
      const refreshed = await engine.refreshCodeMap();
      io.out(
        describeReferences(
          name,
          engine.findReferences(name, whole(args, 'limit'))
        )
      );
      for (const note of coverageNotes(refreshed)) io.out(note);
      return EXIT_OK;
    },
  },

  'map affected': {
    usage: 'lilcaddie map affected <path> [--depth <n>] [--limit <n>]',
    summary: 'List the files that depend on a file.',
    options: {depth: {type: 'string'}, limit: {type: 'string'}},
    needs: 'project',
    run: async ({io, args, engine}) => {
      const file = required(args, 0, 'the file');
      const refreshed = await engine.refreshCodeMap();
      io.out(
        describeAffected(
          file,
          engine.affectedBy(file, {
            depth: whole(args, 'depth'),
            limit: whole(args, 'limit'),
          })
        )
      );
      for (const note of coverageNotes(refreshed)) io.out(note);
      return EXIT_OK;
    },
  },

  'map part': {
    usage: 'lilcaddie map part [<part>]',
    summary:
      'Show the architecture of a part, or of the application: its parts, connections, explanation, advice and rules.',
    needs: 'project',
    run: async ({io, args, engine}) => {
      const refreshed = await engine.refreshCodeMap();
      io.out(describeArchitecture(engine.architectureOf(args.positionals[0])));
      for (const note of coverageNotes(refreshed)) io.out(note);
      return EXIT_OK;
    },
  },

  'map check': {
    usage: 'lilcaddie map check',
    summary:
      'Check the project’s written rules with its own lint and typecheck commands, and record what they find.',
    needs: 'project',
    run: async ({io, engine}) => {
      const check = await engine.checkRules();
      const answer = engine.architectureOf();
      invariant(answer.state === 'part', 'the source was indexed to check it');
      for (const line of commandLines(check)) io.out(line);
      for (const line of ruleLines(answer)) io.out(line);
      io.out(
        `Recorded at ${check.at}. \`lilcaddie map part\` shows every rule.`
      );
      return EXIT_OK;
    },
  },

  'map propose': {
    usage: [
      `lilcaddie map propose <${MAP_DRAFT_KINDS.join('|')}> [<part|name|rule>]`,
      ...Object.values(PROPOSE_FORMS),
    ].join(' | '),
    summary:
      'Propose an explanation, a feature, a walkthrough or a reading of a rule for the architecture map. It waits for a person.',
    options: {
      text: {type: 'string'},
      file: {type: 'string', multiple: true},
      step: {type: 'string', multiple: true},
      verdict: {type: 'string'},
      at: {type: 'string'},
    },
    needs: 'project',
    run: async ({io, args, engine}) => {
      const draft = draftFrom(args);
      await engine.refreshCodeMap();
      const {id} = engine.proposeForMap(draft);
      io.out(
        `Kept as ${id}. It is not on the map until a person approves it. \`lilcaddie map proposals\` lists what waits.`
      );
      return EXIT_OK;
    },
  },

  'map proposals': {
    usage: 'lilcaddie map proposals',
    summary:
      'List what is proposed for the architecture map and waits for a person, with the command that approves each.',
    needs: 'project',
    run: ({io, engine}) => {
      const proposals = engine.mapProposals();
      if (proposals.length === 0) {
        io.out('No proposal waits.');
        return EXIT_OK;
      }
      io.out(
        'These wait for a person to approve or reject. The lines that start with ">" are the proposed text, which nobody has checked.'
      );
      for (const line of proposals.flatMap(proposalLines)) io.out(line);
      return EXIT_OK;
    },
  },
};
