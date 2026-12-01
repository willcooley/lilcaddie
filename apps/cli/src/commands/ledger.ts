import {
  ACTIVITY_SOURCES,
  EVENT_KINDS,
  isEventKindFilter,
} from '@lilcaddie/core';
import {firstLine, parseId} from '@lilcaddie/shared';
import {
  EXIT_NOT_YET,
  EXIT_OK,
  UsageError,
  text,
  whole,
  type Command,
} from '../command.js';
import {printJson, wantsJson} from '../json.js';

export const LEDGER_COMMANDS: Readonly<Record<string, Command>> = {
  'ledger query': {
    usage:
      'lilcaddie ledger query [--run <run-id>] [--kind <kind>] [--text <text>] [--after <seq>] [--limit <n>]',
    summary: 'Read the record of what happened.',
    options: {
      run: {type: 'string'},
      kind: {type: 'string'},
      text: {type: 'string'},
      after: {type: 'string'},
      limit: {type: 'string'},
    },
    needs: 'record',
    json: true,
    run: ({io, args, record}) => {
      const runId = text(args, 'run');
      const kind = text(args, 'kind');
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
      if (wantsJson(args)) {
        printJson(io, 'ledger', {
          untrusted: true,
          events: page.events.map(event => ({
            seq: event.seq,
            createdAt: event.createdAt,
            kind: event.kind,
            runId: event.runId,
            actor: event.actor,
            hash: event.hash,
            payload: event.payload,
          })),
          next: page.events.length === 0 ? null : page.next,
        });
        return EXIT_OK;
      }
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
    usage: 'lilcaddie ledger verify [--expect-head <hash>]',
    summary:
      'Check the ledger has not been altered. --expect-head: and still holds a head you kept.',
    options: {'expect-head': {type: 'string'}},
    needs: 'record',
    json: true,
    run: ({io, args, record}) => {
      const verdict = record.verifyLedger();
      if (wantsJson(args)) {
        const expected = text(args, 'expect-head');
        const anchor =
          verdict.ok && expected !== undefined
            ? record.findAnchor(expected)
            : null;
        const held = expected === undefined ? null : anchor !== null;
        printJson(io, 'ledger-verify', {
          intact: verdict.ok,
          count: verdict.count,
          head: verdict.ok && verdict.count > 0 ? verdict.head : null,
          brokenAt: verdict.ok ? null : verdict.brokenAt,
          problem: verdict.ok ? null : verdict.problem,
          expectedHead: expected ?? null,
          expectedHeadFound: held,
          expectedHeadSeq: anchor?.seq ?? null,
        });
        return verdict.ok && held !== false ? EXIT_OK : EXIT_NOT_YET;
      }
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
    usage: 'lilcaddie conformance',
    summary:
      'Check the record backs what it claims: chain, gates, approvals, artifacts.',
    needs: 'project',
    json: true,
    run: ({io, args, engine}) => {
      const checks = engine.conformance();
      if (wantsJson(args)) {
        const conformant = checks.every(check => check.pass);
        printJson(io, 'conformance', {
          conformant,
          checks: checks.map(check => ({
            id: check.id,
            title: check.title,
            pass: check.pass,
            detail: check.detail,
          })),
        });
        return conformant ? EXIT_OK : EXIT_NOT_YET;
      }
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
      'lilcaddie activity [--errors] [--tool <name>] [--source mcp|cli|harness] [--run <run-id>] [--before <id>] [--limit <n>]',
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
    json: true,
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
      if (wantsJson(args)) {
        printJson(io, 'activity', {
          untrusted: true,
          calls: rows.map(row => ({
            id: row.id,
            createdAt: row.createdAt,
            source: row.source,
            name: row.name,
            ok: row.ok,
            errorCode: row.errorCode,
            errorMessage: row.errorMessage,
            durationMs: row.durationMs,
            actor: row.actor,
            runId: row.runId,
            args: row.args,
          })),
        });
        return EXIT_OK;
      }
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

  usage: {
    usage: 'lilcaddie usage [--run <run-id>]',
    summary:
      'Tokens used, by run and by phase, from what the hooks recorded. Information, not evidence.',
    options: {run: {type: 'string'}},
    needs: 'record',
    json: true,
    run: ({io, args, record}) => {
      const runId = text(args, 'run');
      const report = record.usage(
        runId === undefined ? undefined : parseId('run', runId)
      );
      if (wantsJson(args)) {
        printJson(io, 'usage', {
          runs: report.runs,
          outsideRuns: report.outsideRuns,
          truncated: report.truncated,
        });
        return EXIT_OK;
      }
      if (report.runs.length === 0 && report.outsideRuns === 0) {
        io.out(
          'No tokens were recorded. The hooks record them, and read them only from a Claude Code transcript: for work in another harness this means "not counted", not "none".'
        );
        return EXIT_OK;
      }
      const number = (count: number): string => count.toLocaleString('en-US');
      for (const run of report.runs) {
        io.out(
          `${run.runId} ${run.loop} (${run.status})  ${number(run.tokens)} tokens`
        );
        const width = Math.max(...run.phases.map(phase => phase.phase.length));
        for (const phase of run.phases) {
          io.out(
            `  ${phase.phase.padEnd(width)}  ${number(phase.tokens).padStart(13)}  in ${phase.readings} reading(s)`
          );
        }
      }
      if (report.outsideRuns > 0) {
        io.out(`outside any run  ${number(report.outsideRuns)} tokens`);
      }
      if (report.truncated) {
        io.out('Older readings were left out: narrow it with --run.');
      }
      io.out(
        'Read from the harness’s own transcript on this machine: a guide to cost, never proof of anything.'
      );
      return EXIT_OK;
    },
  },

  'activity summary': {
    usage: 'lilcaddie activity summary [--run <run-id>]',
    summary: 'Calls and errors per tool and command.',
    options: {run: {type: 'string'}},
    needs: 'record',
    json: true,
    run: ({io, args, record}) => {
      const runId = text(args, 'run');
      const counts = record.activitySummary(
        runId === undefined ? undefined : parseId('run', runId)
      );
      if (wantsJson(args)) {
        printJson(io, 'activity-summary', {
          tools: counts.map(count => ({
            source: count.source,
            name: count.name,
            calls: count.calls,
            errors: count.errors,
            meanMs: count.meanMs,
          })),
        });
        return EXIT_OK;
      }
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
