/** The command that indexes the source. */
export const INDEX_COMMAND = 'lilcaddie index';

export const TOOL_COMMANDS: Readonly<Record<string, string>> = {
  loop_status: 'lilcaddie status',
  loop_route: 'lilcaddie route',
  loop_start: 'lilcaddie start <loop>',
  loop_advance: 'lilcaddie advance',
  gate_check: 'lilcaddie check',
  evidence_add: 'lilcaddie evidence add <kind> <summary>',
  evidence_observe: 'lilcaddie observe --kind <kind> -- <command>',
  output_set: 'lilcaddie output set <key> <value>',
  decision_record:
    'lilcaddie decide <question> --chosen <text> --rationale <text> --reversibility two-way|one-way',
  memory_write: 'lilcaddie memory add <content>',
  memory_recall: 'lilcaddie memory recall <query>',
  map_search: 'lilcaddie map search <name>',
  map_file: 'lilcaddie map file <path>',
  map_refs: 'lilcaddie map refs <name>',
  map_affected: 'lilcaddie map affected <path>',
  map_refresh: INDEX_COMMAND,
  map_part: 'lilcaddie map part [<part>]',
  map_propose: 'lilcaddie map propose <kind>',
  map_check: 'lilcaddie map check',
  app_context: 'lilcaddie context',
  insights_report: 'lilcaddie report',
  work_list: 'lilcaddie work list',
  work_propose: 'lilcaddie work add <goal>',
  work_claim: 'lilcaddie work claim <work-id>',
  work_release: 'lilcaddie work release <work-id>',
  work_done: 'lilcaddie work done <work-id> --run <run-id>',
  files_reserve: 'lilcaddie files reserve <glob>...',
  files_release: 'lilcaddie files release',
  artifact_render: 'lilcaddie artifact render <name>',
  ledger_query: 'lilcaddie ledger query',
  agent_send: 'lilcaddie hub send <to> <text>',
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
