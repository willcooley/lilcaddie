import {
  EVIDENCE_METHODS,
  MEMORY_KINDS,
  REVERSIBILITY,
  describeIssued,
  evidenceAddedLines,
  staleNote,
  type EvidenceMethod,
} from '@lilcaddie/core';
import {oneLine, parseId} from '@lilcaddie/shared';
import {
  EXIT_NOT_YET,
  EXIT_OK,
  UsageError,
  commandLine,
  nonEmpty,
  required,
  text,
  whole,
  type Command,
  type Parsed,
} from '../command.js';
import {agentText, printJson, wantsJson} from '../json.js';

function methodAsked(args: Parsed): EvidenceMethod | undefined {
  const raw = text(args, 'method');
  if (raw === undefined) return undefined;
  const method = EVIDENCE_METHODS.find(known => known === raw);
  if (method === undefined) {
    throw new UsageError(
      `--method must be one of ${EVIDENCE_METHODS.join(', ')}, got "${raw}".`
    );
  }
  return method;
}

export const RECORD_COMMANDS: Readonly<Record<string, Command>> = {
  'evidence add': {
    usage:
      'lilcaddie evidence add <kind> <summary> [--data <text>] [--method <separate|author>]',
    summary:
      'Record evidence for the current phase; for a review, say how it was made.',
    options: {data: {type: 'string'}, method: {type: 'string'}},
    needs: 'project',
    run: ({io, args, engine}) => {
      const kind = required(args, 0, 'the evidence kind');
      const recorded = engine.addEvidence({
        kind,
        summary: required(args, 1, 'the summary'),
        data: text(args, 'data'),
        method: methodAsked(args),
      });
      for (const line of evidenceAddedLines(kind, recorded)) io.out(line);
      return EXIT_OK;
    },
  },

  observe: {
    usage:
      'lilcaddie observe --kind <kind> [--cwd <dir>] [--timeout-ms <n>] -- <command>',
    summary:
      'Run a command and record what it did: evidence lilcaddie saw itself.',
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
        command: commandLine(args.positionals),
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
    usage: 'lilcaddie output set <key> <value>',
    summary: 'Set a declared output of the current phase.',
    needs: 'project',
    run: ({io, args, engine}) => {
      const key = required(args, 0, 'the output key');
      const raw = required(args, 1, 'the value');
      const declared = engine.status().phase?.outputs[key]?.type;
      let value: string | number | boolean = raw;
      if (declared === 'number' && /^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(raw)) {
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
      'lilcaddie decide <question> --chosen <text> --rationale <text> --reversibility two-way|one-way --confidence 0..1 [--option <text>]...',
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
      const confidence = text(args, 'confidence');
      if (confidence === undefined) {
        throw new UsageError(
          'Missing --confidence: how sure you are, from 0 to 1. A decision below the project’s least confidence waits for a person.'
        );
      }
      const options = args.values['option'];
      const decided = engine.recordDecision({
        question: required(args, 0, 'the question'),
        chosen: text(args, 'chosen') ?? '',
        rationale: text(args, 'rationale') ?? '',
        reversibility,
        confidence: Number(confidence),
        options: Array.isArray(options) ? options : [],
      });
      io.out(
        decided.status === 'applied'
          ? `Decision ${decided.id} applied (${decided.rule}).`
          : `Decision ${decided.id} is waiting for approval (${decided.rule}). Approve it with: lilcaddie approve ${decided.id}`
      );
      return EXIT_OK;
    },
  },

  'memory add': {
    usage:
      'lilcaddie memory add <content> [--kind <kind>] [--scope <scope>] [--key <key>] [--tag <tag>]...',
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

  'memory list': {
    usage: 'lilcaddie memory list [--all] [--stale] [--limit <n>]',
    summary:
      'Every memory later sessions are shown, newest first. --all: those replaced or retired too. --stale: only those whose files have changed.',
    options: {
      all: {type: 'boolean'},
      stale: {type: 'boolean'},
      limit: {type: 'string'},
    },
    needs: 'project',
    json: true,
    run: ({io, args, engine}) => {
      const listed = engine.listMemories({
        state: args.values['all'] === true ? 'all' : 'active',
        limit: whole(args, 'limit'),
      });
      const memories =
        args.values['stale'] === true
          ? listed.filter(memory => memory.stale.length > 0)
          : listed;
      if (wantsJson(args)) {
        printJson(io, 'memory', {
          memories: memories.map(memory => ({
            id: memory.id,
            kind: memory.kind,
            scope: memory.scope,
            key: memory.key,
            state: memory.state,
            createdAt: memory.createdAt,
            stale: memory.stale,
            content: agentText(memory.content),
            retiredReason: memory.retiredReason,
          })),
          retirementRequests: engine.retirementRequests().map(request => ({
            id: request.id,
            createdAt: request.createdAt,
            question: agentText(request.question),
            reason: agentText(request.reason),
          })),
        });
        return EXIT_OK;
      }
      if (memories.length === 0) io.out('No memories.');
      for (const memory of memories) {
        const state =
          memory.state === 'active'
            ? ''
            : memory.state === 'retired'
              ? ` [retired: ${oneLine(memory.retiredReason ?? '')}]`
              : ' [superseded]';
        io.out(
          `[${memory.id}] ${memory.createdAt.slice(0, 10)} (${memory.kind}, ${memory.scope}${memory.key === null ? '' : `, ${memory.key}`})${state} ${oneLine(memory.content)}${staleNote(memory)}`
        );
      }
      const requests = engine.retirementRequests();
      if (requests.length > 0) {
        io.out('');
        io.out('Asked to be retired, waiting for you:');
        for (const request of requests) {
          io.out(`  ${request.id} — ${oneLine(request.question)}`);
          io.out(`    Why: ${oneLine(request.reason)}`);
        }
        io.out(
          '  Retire one with `lilcaddie approve <decision-id>`; keep the memory with `lilcaddie reject <decision-id>`.'
        );
      }
      return EXIT_OK;
    },
  },

  'memory retire': {
    usage: 'lilcaddie memory retire <memory-id> --reason <text>',
    summary:
      'Human only. Stop a memory being shown to later sessions. It is kept in the record, with your reason.',
    options: {reason: {type: 'string'}},
    needs: 'project',
    humanOnly: true,
    run: ({io, args, engine}) => {
      const reason = nonEmpty(args, 'reason');
      if (reason === undefined) {
        throw new UsageError('Say why with --reason "<text>".');
      }
      const retired = engine.retireMemory(
        parseId('memory', required(args, 0, 'the memory id')),
        reason
      );
      io.out(
        `Retired ${retired.id}. It is no longer recalled; the record keeps it.`
      );
      return EXIT_OK;
    },
  },

  'instructions issue': {
    usage: 'lilcaddie instructions issue',
    summary:
      'In a phase that has a reviewer, write the reviewer’s instructions from the specification and the change alone.',
    needs: 'project',
    run: ({io, engine}) => {
      io.out(describeIssued(engine.issueInstructions()));
      return EXIT_OK;
    },
  },

  'instructions show': {
    usage: 'lilcaddie instructions show [--run <run-id>]',
    summary:
      'Print the reviewer’s instructions last issued in a run, exactly as they were written.',
    options: {run: {type: 'string'}},
    needs: 'project',
    run: ({io, args, engine}) => {
      const named = text(args, 'run');
      const runId =
        named === undefined ? engine.status().run?.id : parseId('run', named);
      if (runId === undefined) {
        throw new UsageError(
          'There is no current run: name one with --run <run-id>.'
        );
      }
      const shown = engine.shownInstructions(runId);
      io.out(
        shown === null
          ? `No instructions were issued in run ${runId}.`
          : shown.text.replace(/\n$/, '')
      );
      return EXIT_OK;
    },
  },

  'memory recall': {
    usage: 'lilcaddie memory recall [<query>] [--scope <scope>] [--limit <n>]',
    summary: 'Search what earlier sessions learned.',
    options: {scope: {type: 'string'}, limit: {type: 'string'}},
    joinsWords: true,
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
