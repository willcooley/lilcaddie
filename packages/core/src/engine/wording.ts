export const TOOL_COMMANDS: Readonly<Record<string, string>> = {
  loop_status: 'looprig status',
  loop_route: 'looprig route',
  loop_start: 'looprig start <loop>',
  loop_advance: 'looprig advance',
  gate_check: 'looprig check',
  evidence_add: 'looprig evidence add <kind> <summary>',
  evidence_observe: 'looprig observe --kind <kind> -- <command>',
  output_set: 'looprig output set <key> <value>',
  decision_record:
    'looprig decide <question> --chosen <text> --rationale <text> --reversibility two-way|one-way',
  memory_write: 'looprig memory add <content>',
  memory_recall: 'looprig memory recall <query>',
  map_search: 'looprig map search <name>',
  map_file: 'looprig map file <path>',
  map_refs: 'looprig map refs <name>',
  map_affected: 'looprig map affected <path>',
  map_refresh: 'looprig index',
  app_context: 'looprig context',
  insights_report: 'looprig report',
  work_list: 'looprig work list',
  work_propose: 'looprig work add <goal>',
  work_claim: 'looprig work claim <work-id>',
  work_release: 'looprig work release <work-id>',
  work_done: 'looprig work done <work-id> --run <run-id>',
  files_reserve: 'looprig files reserve <glob>...',
  files_release: 'looprig files release',
  artifact_render: 'looprig artifact render <name>',
  ledger_query: 'looprig ledger query',
  agent_send: 'looprig hub send <to> <text>',
};

const NAMES = Object.keys(TOOL_COMMANDS)
  .sort((a, b) => b.length - a.length)
  .join('|');

const MENTION = new RegExp(
  `(?:(Call|call) |(?:the |The ))?\`?(?<![\\w./-])(${NAMES})(?![\\w-]|\\.\\w)\`?(?: tool\\b)?`,
  'g'
);

export const MEMORY_HEADING = '## Memory from earlier sessions';

function reworded(line: string): string {
  return line.replace(
    MENTION,
    (whole: string, call: unknown, name: unknown) => {
      const command =
        typeof name === 'string' && Object.hasOwn(TOOL_COMMANDS, name)
          ? TOOL_COMMANDS[name]
          : undefined;
      if (command === undefined) return whole;
      const verb = call === 'Call' ? 'Run ' : call === 'call' ? 'run ' : '';
      return `${verb}\`${command}\``;
    }
  );
}

export function forTerminal(text: string): string {
  let inMemories = false;
  return text
    .split('\n')
    .map(line => {
      if (line.startsWith('## ')) inMemories = line === MEMORY_HEADING;
      return inMemories && line.startsWith('- ') ? line : reworded(line);
    })
    .join('\n');
}
