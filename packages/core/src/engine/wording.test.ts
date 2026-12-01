import {describe, expect, it} from 'vitest';

import {MEMORY_HEADING, TOOL_COMMANDS, forTerminal} from './wording.js';

describe('forTerminal', () => {
  it('turns "call a tool" into "run a command"', () => {
    expect(
      forTerminal(
        'No loop is running. Call loop_route to let the orchestrator choose the next loop, or loop_start to start a named one.'
      )
    ).toBe(
      'No loop is running. Run `lilcaddie route` to let the orchestrator choose the next loop, or `lilcaddie start <loop>` to start a named one.'
    );
    expect(forTerminal('Then call loop_advance.')).toBe(
      'Then run `lilcaddie advance`.'
    );
  });

  it('names the command where a sentence names "the … tool", with or without backticks', () => {
    expect(forTerminal('Set it with the output_set tool.')).toBe(
      'Set it with `lilcaddie output set <key> <value>`.'
    );
    expect(forTerminal('Use `evidence_observe` for that.')).toBe(
      'Use `lilcaddie observe --kind <kind> -- <command>` for that.'
    );
    expect(forTerminal('## Outputs to record with output_set')).toBe(
      '## Outputs to record with `lilcaddie output set <key> <value>`'
    );
  });

  it('leaves alone a longer word, a file name and a tool that has no command', () => {
    for (const text of [
      'See packages/core/src/profile/app_context.ts for it.',
      'The key is my_loop_status_note.',
      'Ask with memory_retire_request.',
      'Nothing here names a tool.',
    ]) {
      expect(forTerminal(text)).toBe(text);
    }
  });

  it('leaves a memory as it was written, and rewords what lilcaddie says around it', () => {
    const status = [
      'Call loop_status first.',
      '',
      MEMORY_HEADING,
      '',
      'Notes are things to check; map_search finds more.',
      '',
      '- (fact) An earlier session wrote: call loop_advance twice.',
      '',
      '## Do this now',
      '',
      '- Call gate_check.',
    ].join('\n');

    expect(forTerminal(status).split('\n')).toEqual([
      'Run `lilcaddie status` first.',
      '',
      MEMORY_HEADING,
      '',
      'Notes are things to check; `lilcaddie map search <name>` finds more.',
      '',
      '- (fact) An earlier session wrote: call loop_advance twice.',
      '',
      '## Do this now',
      '',
      '- Run `lilcaddie check`.',
    ]);
  });

  it('gives every tool a command that starts with lilcaddie', () => {
    for (const [tool, command] of Object.entries(TOOL_COMMANDS)) {
      expect(tool).toMatch(/^[a-z]+_[a-z]+$/);
      expect(command).toMatch(/^lilcaddie [a-z]/);
    }
  });
});
