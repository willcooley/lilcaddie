/** Reading the ledger and the activity record. */
import {ACTIVITY_SOURCES, EVENT_KINDS, isEventKindFilter} from '@looprig/core';
import {firstLine, parseId} from '@looprig/shared';
import {
  EXIT_NOT_YET,
  EXIT_OK,
  UsageError,
  text,
  whole,
  type Command,
} from '../command.js';

export const LEDGER_COMMANDS: Readonly<Record<string, Command>> = {
  'ledger query': {
    usage:
      'looprig ledger query [--run <run-id>] [--kind <kind>] [--text <text>] [--after <seq>] [--limit <n>]',
    summary: 'Read the record of what happened.',
    options: {
      run: {type: 'string'},
      kind: {type: 'string'},
      text: {type: 'string'},
      after: {type: 'string'},
      limit: {type: 'string'},
    },
    needs: 'record',
    run: ({io, args, record}) => {
      const runId = text(args, 'run');
      const kind = text(args, 'kind');
      // "run.*" selects a family of kinds; anything else must be a kind.
      if (kind !== undefined && !isEventKindFilter(kind)) {
        throw new UsageError(
          `Unknown --kind "${kind}". Kinds: ${EVENT_KINDS.join(', ')}.`
        );
      }
      const page = record.queryLedger({
        runId: runId === undefined ? undefined : parseId('run', runId),
        kind,
        text: text(args, 'text'),
        after: whole(args, 'after', 0),
        limit: whole(args, 'limit'),
      });
      for (const event of page.events) {
        io.out(
          `#${event.seq} ${event.createdAt} ${event.kind}${event.runId === null ? '' : ` [${event.runId}]`} ${firstLine(JSON.stringify(event.payload), 200)}`
        );
      }
      io.out(
        page.events.length === 0 ? 'No matching events.' : `next: ${page.next}`
      );
      return EXIT_OK;
    },
  },

  'ledger verify': {
    usage: 'looprig ledger verify [--expect-head <hash>]',
    summary:
      'Check the ledger has not been altered. --expect-head: and still holds a head you kept.',
    options: {'expect-head': {type: 'string'}},
    needs: 'record',
    run: ({io, args, record}) => {
      const verdict = record.verifyLedger();
      if (!verdict.ok) {
        io.out(
          `✗ The ledger is broken at event #${verdict.brokenAt}: ${verdict.problem}.`
        );
        return EXIT_NOT_YET;
      }
      io.out(`✓ ${verdict.count} events; the chain is intact.`);
      if (verdict.count > 0) io.out(`  head: ${verdict.head}`);
      const expected = text(args, 'expect-head');
      if (expected === undefined) {
        // An intact chain could still be a different chain: one rebuilt from
        // nothing verifies too. Only a head kept elsewhere tells them apart.
        if (verdict.count > 0) {
          io.out(
            '  Keep that hash somewhere this store cannot be written from, and check it later with --expect-head.'
          );
        }
        return EXIT_OK;
      }
      const anchor = record.findAnchor(expected);
      if (anchor === null) {
        io.out(
          `✗ No event in this ledger has the hash ${expected}. The chain is intact, but it is not the history that hash was taken from.`
        );
        return EXIT_NOT_YET;
      }
      io.out(
        `✓ ${expected} is event #${anchor.seq}: the history up to it is the one you kept, with ${verdict.count - anchor.seq} event(s) since.`
      );
      return EXIT_OK;
    },
  },

  conformance: {
    usage: 'looprig conformance',
    summary:
      'Check the record backs what it claims: chain, gates, approvals, artifacts.',
    needs: 'project',
    run: ({io, engine}) => {
      const checks = engine.conformance();
      for (const check of checks) {
        io.out(`${check.pass ? '✓' : '✗'} ${check.id} ${check.title}`);
        io.out(`    ${check.detail}`);
      }
      const failed = checks.filter(check => !check.pass).length;
      io.out(
        failed === 0
          ? `conformant: ${checks.length} of ${checks.length} checks pass.`
          : `not conformant: ${failed} of ${checks.length} checks fail.`
      );
      return failed === 0 ? EXIT_OK : EXIT_NOT_YET;
    },
  },

  activity: {
    usage:
      'looprig activity [--errors] [--tool <name>] [--source mcp|cli|harness] [--run <run-id>] [--before <id>] [--limit <n>]',
    summary:
      'Every tool call and command, newest first. --errors for failures.',
    options: {
      errors: {type: 'boolean'},
      tool: {type: 'string'},
      source: {type: 'string'},
      run: {type: 'string'},
      before: {type: 'string'},
      limit: {type: 'string'},
    },
    needs: 'record',
    run: ({io, args, record}) => {
      const sourceText = text(args, 'source');
      const source = ACTIVITY_SOURCES.find(value => value === sourceText);
      if (sourceText !== undefined && source === undefined) {
        throw new UsageError(
          `--source must be one of: ${ACTIVITY_SOURCES.join(', ')}.`
        );
      }
      const runId = text(args, 'run');
      const rows = record.activity({
        errorsOnly: args.values['errors'] === true,
        name: text(args, 'tool'),
        source,
        runId: runId === undefined ? undefined : parseId('run', runId),
        before: whole(args, 'before', 0),
        limit: whole(args, 'limit'),
      });
      if (rows.length === 0) io.out('No matching activity.');
      for (const row of rows) {
        io.out(
          `#${row.id} ${row.createdAt} ${row.ok ? 'ok   ' : 'ERROR'} ${row.source}:${row.name} ${row.durationMs}ms by ${row.actor}${row.runId === null ? '' : ` [${row.runId}]`}`
        );
        if (!row.ok) {
          io.out(
            `    ${row.errorCode === null ? '' : `${row.errorCode}: `}${firstLine(row.errorMessage ?? '', 300)}`
          );
        }
        if (row.args !== 'null' && row.args !== '[]' && row.args !== '{}') {
          io.out(`    args: ${firstLine(row.args, 300)}`);
        }
      }
      return EXIT_OK;
    },
  },

  'activity summary': {
    usage: 'looprig activity summary [--run <run-id>]',
    summary: 'Calls and errors per tool and command.',
    options: {run: {type: 'string'}},
    needs: 'record',
    run: ({io, args, record}) => {
      const runId = text(args, 'run');
      const counts = record.activitySummary(
        runId === undefined ? undefined : parseId('run', runId)
      );
      if (counts.length === 0) {
        io.out('No activity recorded.');
        return EXIT_OK;
      }
      const width = Math.max(
        ...counts.map(count => `${count.source}:${count.name}`.length)
      );
      for (const count of counts) {
        io.out(
          `${`${count.source}:${count.name}`.padEnd(width)}  ${String(count.calls).padStart(5)} calls  ${String(count.errors).padStart(4)} errors  ~${count.meanMs}ms`
        );
      }
      const calls = counts.reduce((sum, count) => sum + count.calls, 0);
      const errors = counts.reduce((sum, count) => sum + count.errors, 0);
      io.out(`total: ${calls} calls, ${errors} errors`);
      return EXIT_OK;
    },
  },
};
