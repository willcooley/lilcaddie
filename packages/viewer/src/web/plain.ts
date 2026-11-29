/**
 * looprig's own terms, said the way a person new to it would say them.
 *
 * The engine names things precisely and tersely: a run is `escalated`, a
 * gate is ``command: `pnpm verify` exits 0``. Those are the record, and the
 * page keeps them within reach. What it leads with is the same fact in
 * ordinary words, so that nobody has to learn the vocabulary to read a page.
 */
import type {PhaseView} from '../api.js';

/** What each run status is called on the page. One not listed is shown as it is. */
const STATUS_WORDS: Readonly<Record<string, string>> = {
  active: 'Working',
  completed: 'Completed',
  escalated: 'Waiting on you',
  paused: 'Paused',
  failed: 'Failed',
  aborted: 'Ended early',
};

/** A run's status in a reader's words. */
export function statusWords(status: string): string {
  return Object.hasOwn(STATUS_WORDS, status)
    ? (STATUS_WORDS[status] ?? status)
    : status;
}

/** A check, said plainly, and as the workflow writes it. */
export interface PlainCheck {
  /** What has to be true, as a sentence without its full stop. */
  readonly text: string;
  /** The check as the workflow states it, for whoever wants the exact terms. */
  readonly written: string;
}

function pieces(number: string, one: string, many: string): string {
  return number === '1' ? `a ${one}` : `${number} ${many}`;
}

/**
 * A gate's description in plain words. The descriptions are written by the
 * engine (`describeGate`); one in a form this does not know is shown as
 * written, never guessed at.
 */
export function plainCheck(description: string): PlainCheck {
  // The engine marks names with backticks; a page shows them without.
  const written = description.replaceAll('`', '');
  const match = (pattern: RegExp): readonly string[] | null => {
    const found = pattern.exec(written);
    return found === null ? null : found.slice(1);
  };
  let found = match(/^command: (.+) exits (\d+)$/);
  if (found !== null) {
    const [command = '', exit = '0'] = found;
    return {
      written,
      text:
        exit === '0'
          ? `The command “${command}” runs without an error`
          : `The command “${command}” ends with exit code ${exit}`,
    };
  }
  found = match(/^file: (.+) (exists|absent)$/);
  if (found !== null) {
    const [file = '', state = ''] = found;
    return {
      written,
      text:
        state === 'exists'
          ? `The file “${file}” exists`
          : `There is no file “${file}”`,
    };
  }
  found = match(/^grep: \/(.+)\/ (in|absent from) (.+)$/);
  if (found !== null) {
    const [pattern = '', where = '', file = ''] = found;
    return {
      written,
      text:
        where === 'in'
          ? `“${pattern}” appears in ${file}`
          : `“${pattern}” does not appear in ${file}`,
    };
  }
  found = match(
    /^evidence: (\d+) "(.+?)" run\(s\) in this \w+ that looprig observed exit (\d+)(.*)$/
  );
  if (found !== null) {
    const [number = '1', kind = '', , rest = ''] = found;
    return {
      written,
      text: `looprig itself watches ${pieces(number, `“${kind}” run`, `“${kind}” runs`)} succeed${rest.includes('since your last edit') ? ', after the last edit' : ''}`,
    };
  }
  found = match(/^evidence: (\d+) "(.+?)" record\(s\) in this \w+$/);
  if (found !== null) {
    const [number = '1', kind = ''] = found;
    return {
      written,
      text: `The agent records ${pieces(number, `piece of “${kind}” evidence`, `pieces of “${kind}” evidence`)}`,
    };
  }
  found = match(/^output: "(.+)" is set$/);
  if (found !== null) {
    return {written, text: `The agent writes down its “${found[0] ?? ''}”`};
  }
  found = match(/^unchanged: (.+)$/);
  if (found !== null) {
    return {written, text: `These files are left untouched: ${found[0] ?? ''}`};
  }
  found = match(/^scope: nothing changes in this phase outside (.+)$/);
  if (found !== null) {
    return {written, text: `Nothing changes outside ${found[0] ?? ''}`};
  }
  if (written.startsWith('approval:')) {
    return {written, text: 'A person approves this phase'};
  }
  found = match(/^artifact: "(.+)" is rendered and unedited$/);
  if (found !== null) {
    return {
      written,
      text: `The report “${found[0] ?? ''}” is produced, and nobody has edited it by hand`,
    };
  }
  found = match(/^custom: (.+)$/);
  if (found !== null) {
    return {
      written,
      text: `The project’s own check “${found[0] ?? ''}” passes`,
    };
  }
  return {written, text: written};
}

/**
 * A failing gate, named by the engine as an id (`command:pnpm verify`), in
 * plain words: the description of the gate with that id, or the id.
 */
export function plainFailing(
  phases: readonly PhaseView[],
  phase: string,
  id: string
): string {
  const gate = phases
    .find(candidate => candidate.id === phase)
    ?.gates.find(candidate => candidate.id === id);
  return gate === undefined ? id : plainCheck(gate.description).text;
}

/** The longest a run's title runs before it is cut at a word. */
const TITLE_CHARS = 72;

/**
 * A short name for a run, taken from its goal. A goal is whatever was typed
 * when the run started, often a paragraph; a list needs a line. The title is
 * the goal up to its first colon or full stop, cut at a word if still long.
 */
export function runTitle(goal: string | null, loop: string): string {
  if (goal === null || goal.trim() === '') return `A run of ${loop}`;
  const lead =
    /^(.+?)(?::\s|\.\s|\.$|\n)/.exec(goal.trim())?.[1] ?? goal.trim();
  if (lead.length <= TITLE_CHARS) return lead;
  const cut = lead.slice(0, TITLE_CHARS);
  const space = cut.lastIndexOf(' ');
  return `${space > TITLE_CHARS / 2 ? cut.slice(0, space) : cut}…`;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Midnight at the start of an instant's day, in the reader's own zone. */
function dayOf(at: Date): number {
  return new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime();
}

/** The day an instant falls on: `Today`, `Yesterday`, or its date. */
export function dayWords(iso: string, now: string): string {
  const at = new Date(iso);
  const today = new Date(now);
  if (Number.isNaN(at.getTime()) || Number.isNaN(today.getTime())) return iso;
  const days = Math.round((dayOf(today) - dayOf(at)) / DAY_MS);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return at.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(at.getFullYear() === today.getFullYear() ? {} : {year: 'numeric'}),
  });
}

/**
 * When something happened, against the server's clock: `Today 14:42`,
 * `Yesterday 10:59`, `Nov 27, 16:22`. A day, not a count of minutes: the
 * page hears the time only when something changes, and "5 minutes ago"
 * would go on saying so for an hour.
 */
export function whenWords(iso: string, now: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return iso;
  const time = at.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const day = dayWords(iso, now);
  return day === 'Today' || day === 'Yesterday'
    ? `${day} ${time}`
    : `${day}, ${time}`;
}

/** Something a run made: an output it wrote down, or a report it rendered. */
export interface Produced {
  readonly kind: 'output' | 'report';
  /** What it is called: the output's key, or the report's name. */
  readonly name: string;
  /** The output's value, or where the report was written. */
  readonly text: string;
}

/**
 * What a run produced, read from the gates that checked for it: an `output`
 * gate that passed says `key = "value"`, and an `artifact` gate that passed
 * names the file it compared.
 */
export function producedBy(phases: readonly PhaseView[]): Produced[] {
  const produced: Produced[] = [];
  for (const gate of phases.flatMap(phase => phase.gates)) {
    if (gate.state !== 'pass') continue;
    const output = /^output: "(.+)" is set$/.exec(gate.description)?.[1];
    if (output !== undefined) {
      const value = gate.message.startsWith(`${output} = `)
        ? gate.message.slice(output.length + 3)
        : gate.message;
      produced.push({
        kind: 'output',
        name: output,
        text: value.replace(/^"([\s\S]*)"$/, '$1'),
      });
      continue;
    }
    const report = /^artifact: "(.+)" is rendered and unedited$/.exec(
      gate.description
    )?.[1];
    const file = /^(\S+) matches its recorded hash\.$/.exec(gate.message)?.[1];
    if (report !== undefined && file !== undefined) {
      produced.push({kind: 'report', name: report, text: file});
    }
  }
  return produced;
}

/** What each family of ledger event is called in a filter. */
const FAMILY_WORDS: Readonly<Record<string, string>> = {
  run: 'Runs starting and ending',
  phase: 'Phases',
  gates: 'Checks',
  decision: 'Decisions',
  approval: 'Approvals',
  evidence: 'Evidence',
  output: 'Outputs',
  memory: 'Notes kept',
  artifact: 'Reports',
  invariant: 'Protected files',
  agent: 'Agent messages',
  index: 'Code map',
  profile: 'Application profile',
  cursor: 'Orchestrator',
  lease: 'Sessions',
  iteration: 'Rounds',
  activity: 'Tool calls logged',
};

/** A family of ledger event (`gates`, `run`) in a reader's words. */
export function familyWords(family: string): string {
  return Object.hasOwn(FAMILY_WORDS, family)
    ? (FAMILY_WORDS[family] ?? family)
    : family;
}
