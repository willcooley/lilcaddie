/** Recording evidence, outputs, decisions and memory against a run. */
import {MEMORY_KINDS, REVERSIBILITY, staleNote} from '@looprig/core';
import {
  EXIT_NOT_YET,
  EXIT_OK,
  UsageError,
  required,
  text,
  whole,
  type Command,
} from '../command.js';

export const RECORD_COMMANDS: Readonly<Record<string, Command>> = {
  'evidence add': {
    usage: 'looprig evidence add <kind> <summary> [--data <text>]',
    summary: 'Record evidence for the current phase.',
    options: {data: {type: 'string'}},
    needs: 'project',
    run: ({io, args, engine}) => {
      const kind = required(args, 0, 'the evidence kind');
      const recorded = engine.addEvidence({
        kind,
        summary: required(args, 1, 'the summary'),
        data: text(args, 'data'),
      });
      io.out(`Recorded "${kind}" evidence #${recorded.id}.`);
      return EXIT_OK;
    },
  },

  observe: {
    usage:
      'looprig observe --kind <kind> [--cwd <dir>] [--timeout-ms <n>] -- <command>',
    summary:
      'Run a command and record what it did: evidence looprig saw itself.',
    options: {
      kind: {type: 'string'},
      cwd: {type: 'string'},
      'timeout-ms': {type: 'string'},
    },
    needs: 'project',
    run: async ({io, args, engine}) => {
      const kind = text(args, 'kind');
      if (kind === undefined) {
        throw new UsageError(
          'Missing --kind: the evidence kind a gate asks for, e.g. test-run.'
        );
      }
      if (args.positionals.length === 0) {
        throw new UsageError('Missing the command to run, after `--`.');
      }
      const seen = await engine.observe({
        kind,
        command: args.positionals.join(' '),
        cwd: text(args, 'cwd'),
        timeoutMs: whole(args, 'timeout-ms'),
      });
      if (seen.output !== '') io.out(seen.output);
      io.out(
        seen.timedOut
          ? `Recorded "${kind}" evidence #${seen.id}: stopped for running too long.`
          : `Recorded "${kind}" evidence #${seen.id}: exited ${seen.exitCode}.`
      );
      if (seen.weak !== null) io.out(`Caveat: ${seen.weak}`);
      if (seen.fingerprint === null) {
        io.out(
          'This is not a git working tree, so a gate cannot tell whether the code has changed since: it will count this run only if it sets "fresh": false.'
        );
      }
      return seen.exitCode === 0 ? EXIT_OK : EXIT_NOT_YET;
    },
  },

  'output set': {
    usage: 'looprig output set <key> <value>',
    summary: 'Set a declared output of the current phase.',
    needs: 'project',
    run: ({io, args, engine}) => {
      const key = required(args, 0, 'the output key');
      const raw = required(args, 1, 'the value');
      // A command line only carries text. Convert it using the type the phase
      // declares; the engine itself never coerces.
      const declared = engine.status().phase?.outputs[key]?.type;
      let value: string | number | boolean = raw;
      if (
        declared === 'number' &&
        // Decimal only: Number() would also read "0x10" and " 42 ".
        /^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(raw)
      ) {
        value = Number(raw);
      } else if (
        declared === 'boolean' &&
        (raw === 'true' || raw === 'false')
      ) {
        value = raw === 'true';
      }
      engine.setOutput(key, value);
      io.out(`${key} = ${JSON.stringify(value)}`);
      return EXIT_OK;
    },
  },

  decide: {
    usage:
      'looprig decide <question> --chosen <text> --rationale <text> --reversibility two-way|one-way [--confidence 0..1] [--option <text>]...',
    summary: 'Record a decision.',
    options: {
      chosen: {type: 'string'},
      rationale: {type: 'string'},
      reversibility: {type: 'string'},
      confidence: {type: 'string'},
      option: {type: 'string', multiple: true},
    },
    needs: 'project',
    run: ({io, args, engine}) => {
      const reversibility = REVERSIBILITY.find(
        value => value === text(args, 'reversibility')
      );
      if (reversibility === undefined) {
        throw new UsageError(
          `--reversibility must be one of: ${REVERSIBILITY.join(', ')}.`
        );
      }
      const options = args.values['option'];
      const decided = engine.recordDecision({
        question: required(args, 0, 'the question'),
        chosen: text(args, 'chosen') ?? '',
        rationale: text(args, 'rationale') ?? '',
        reversibility,
        confidence: Number(text(args, 'confidence') ?? '1'),
        options: Array.isArray(options) ? options : [],
      });
      io.out(
        decided.status === 'applied'
          ? `Decision ${decided.id} applied (${decided.rule}).`
          : `Decision ${decided.id} is waiting for approval (${decided.rule}). Approve it with: looprig approve ${decided.id}`
      );
      return EXIT_OK;
    },
  },

  'memory add': {
    usage:
      'looprig memory add <content> [--kind <kind>] [--scope <scope>] [--key <key>] [--tag <tag>]...',
    summary: 'Keep a lesson for future sessions.',
    options: {
      kind: {type: 'string'},
      scope: {type: 'string'},
      key: {type: 'string'},
      tag: {type: 'string', multiple: true},
    },
    needs: 'project',
    run: ({io, args, engine}) => {
      const kindText = text(args, 'kind');
      const kind = MEMORY_KINDS.find(value => value === kindText);
      if (kindText !== undefined && kind === undefined) {
        throw new UsageError(
          `--kind must be one of: ${MEMORY_KINDS.join(', ')}.`
        );
      }
      const tags = args.values['tag'];
      const written = engine.writeMemory({
        content: required(args, 0, 'the content'),
        kind,
        scope: text(args, 'scope'),
        key: text(args, 'key'),
        tags: Array.isArray(tags) ? tags : undefined,
      });
      io.out(
        `Remembered ${written.id}${written.supersedes === null ? '' : `, replacing ${written.supersedes}`}.`
      );
      return EXIT_OK;
    },
  },

  'memory recall': {
    usage: 'looprig memory recall [<query>] [--scope <scope>] [--limit <n>]',
    summary: 'Search what earlier sessions learned.',
    options: {scope: {type: 'string'}, limit: {type: 'string'}},
    needs: 'project',
    run: ({io, args, engine}) => {
      const scope = text(args, 'scope');
      const memories = engine.recall({
        query: args.positionals.join(' '),
        scopes: scope === undefined ? undefined : [scope],
        limit: whole(args, 'limit'),
      });
      if (memories.length === 0) io.out('No matching memories.');
      for (const memory of memories) {
        io.out(
          `[${memory.id}] (${memory.kind}, ${memory.scope}) ${memory.content}${staleNote(memory)}`
        );
      }
      return EXIT_OK;
    },
  },
};
