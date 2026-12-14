import {
  MAX_WAIVERS_LISTED,
  MAX_WAIVER_REASON_CHARS,
  MIN_WAIVER_REASON_CHARS,
  UNUSED_WAIVER_NOTE,
  WAIVER_ACTIONS,
  WAIVER_SCOPES,
  waiverStateLabel,
  waiverTarget,
  type WaiverAction,
  type WaiverScope,
} from '@lilcaddie/core';
import {oneLine} from '@lilcaddie/shared';

import {
  EXIT_OK,
  UsageError,
  required,
  text,
  type Command,
  type Parsed,
} from '../command.js';
import {agentText, printJson, wantsJson} from '../json.js';

function scopeAsked(args: Parsed): WaiverScope {
  const raw = text(args, 'scope');
  const scope = WAIVER_SCOPES.find(known => known === raw);
  if (scope === undefined) {
    throw new UsageError(
      `--scope must be one of ${WAIVER_SCOPES.join(', ')}, got "${raw ?? ''}".`
    );
  }
  return scope;
}

function actionAsked(args: Parsed): WaiverAction {
  const raw = required(args, 0, 'what to do: confirm, refuse or revoke');
  const action = WAIVER_ACTIONS.find(known => known === raw);
  if (action === undefined) {
    throw new UsageError(
      `"${raw}" is not something to do with a waiver: use one of ${WAIVER_ACTIONS.join(', ')}.`
    );
  }
  return action;
}

const SETTLED = {
  confirm: 'confirmed: it is in force in every run.',
  refuse: 'refused: it covers nothing.',
  revoke: 'revoked: it covers nothing.',
} as const satisfies Record<WaiverAction, string>;

export const WAIVER_COMMANDS: Readonly<Record<string, Command>> = {
  waive: {
    usage:
      'lilcaddie waive <gate> --scope <finding|file|path|everywhere> --reason <why> [--rule <rule>] [--file <file>] [--line <text>] [--path <pattern>]',
    summary: `Human only. Record that findings of a gate may stand, in every run from now on: one finding (--rule, --file and --line, the text of the line), one file (--file), the files a pattern matches (--path), or everywhere. The reason is kept, in ${MIN_WAIVER_REASON_CHARS} to ${MAX_WAIVER_REASON_CHARS} characters. Only a gate that reports its findings one by one is affected.`,
    options: {
      scope: {type: 'string'},
      reason: {type: 'string'},
      rule: {type: 'string'},
      file: {type: 'string'},
      line: {type: 'string'},
      path: {type: 'string'},
    },
    needs: 'project',
    humanOnly: true,
    run: ({io, args, engine}) => {
      const gate = required(args, 0, 'the gate whose findings may stand');
      const rule = text(args, 'rule');
      const file = text(args, 'file');
      const line = text(args, 'line');
      const path = text(args, 'path');
      const waiver = engine.recordHumanWaiver({
        gate,
        scope: scopeAsked(args),
        reason: text(args, 'reason') ?? '',
        ...(rule === undefined ? {} : {rule}),
        ...(file === undefined ? {} : {file}),
        ...(line === undefined ? {} : {text: line}),
        ...(path === undefined ? {} : {path}),
      });
      io.out(
        `Waiver ${waiver.id} recorded for the gate "${oneLine(waiver.gate)}", ${oneLine(waiverTarget(waiver))}. It is in force now.`
      );
      return EXIT_OK;
    },
  },
  waiver: {
    usage: 'lilcaddie waiver <confirm|refuse|revoke> <id>',
    summary:
      'Human only. Settle a waiver: confirm one an agent recorded, so that it counts in every run; refuse it, so that it covers nothing; or revoke one that is in force.',
    needs: 'project',
    humanOnly: true,
    run: ({io, args, engine}) => {
      const action = actionAsked(args);
      const id = required(args, 1, 'the id of the waiver');
      const waiver = engine.settleWaiver(id, action);
      io.out(`Waiver ${waiver.id} ${SETTLED[action]}`);
      return EXIT_OK;
    },
  },
  waivers: {
    usage: 'lilcaddie waivers',
    summary: `List the waivers, newest first (at most ${MAX_WAIVERS_LISTED}): each one’s state, gate, what it covers, who recorded it, when and why. One in force that covered nothing the last time its gate was judged is marked, so that it can be revoked.`,
    needs: 'project',
    json: true,
    run: ({io, args, engine}) => {
      const {waivers, more} = engine.waivers();
      if (wantsJson(args)) {
        printJson(io, 'waivers', {
          more,
          waivers: waivers.map(waiver => ({
            id: waiver.id,
            gate: agentText(waiver.gate),
            scope: waiver.scope,
            rule: waiver.rule === null ? null : agentText(waiver.rule),
            file: waiver.file === null ? null : agentText(waiver.file),
            text: waiver.text === null ? null : agentText(waiver.text),
            path: waiver.path === null ? null : agentText(waiver.path),
            reason: agentText(waiver.reason),
            by: waiver.by,
            agent: waiver.agent,
            runId: waiver.runId,
            state: waiver.state,
            unused: waiver.unused,
            at: waiver.createdAt,
          })),
        });
        return EXIT_OK;
      }
      if (waivers.length === 0) {
        io.out('No waiver is recorded.');
        return EXIT_OK;
      }
      io.out(`${waivers.length} waiver(s), newest first:`);
      for (const waiver of waivers) {
        io.out(
          `  ${waiver.id}  ${waiverStateLabel(waiver.state)}  ${oneLine(waiver.gate)}  ${oneLine(waiverTarget(waiver))}  ${oneLine(waiver.by)}  ${waiver.createdAt}  ${oneLine(waiver.reason)}${waiver.unused ? `  ${UNUSED_WAIVER_NOTE}` : ''}`
        );
      }
      if (more) {
        io.out(
          `There are more: only the newest ${MAX_WAIVERS_LISTED} are listed.`
        );
      }
      return EXIT_OK;
    },
  },
};
