/**
 * `ask`: a question about using looprig, answered from its own guide.
 *
 * It prints the part of the guide that fits the question and the commands
 * that go with it. It is a search, not a model: the answer is the guide's
 * text, the same every time, and it works with no network and no key. In a
 * harness, the `/looprig-help` command has the agent run this and answer in
 * its own words from what it prints.
 */
import {
  EXIT_OK,
  UsageError,
  type Command,
  type CommandBase,
} from '../command.js';
import {
  focusOn,
  parseGuide,
  readGuide,
  searchGuide,
  type GuideCommand,
  type GuideSection,
} from '../guide.js';

/** Lines of a section shown before the rest is offered with `--more`. */
const SECTION_LINES = 40;

function heading(section: GuideSection): string {
  return section.trail.length <= 1
    ? section.title
    : `${section.title}   (${section.trail.slice(1).join(' › ')})`;
}

/**
 * Builds the command. It is given the other commands when asked, not when
 * built, because they are assembled after it.
 */
export function askCommands(
  all: () => Readonly<Record<string, CommandBase>>
): Readonly<Record<string, Command>> {
  return {
    ask: {
      usage: 'looprig ask "<question>" [--more]',
      summary:
        'Answer a question about using looprig from its guide: the section that fits, and the commands that go with it. --more prints sections whole.',
      options: {more: {type: 'boolean'}},
      needs: 'nothing',
      // A question is not work on the project; it is not written to its record.
      unrecorded: true,
      run: ({io, args}) => {
        const question = args.positionals.join(' ').trim();
        if (question === '') {
          throw new UsageError(
            'Ask something, in quotes: looprig ask "how do I write a custom gate?"'
          );
        }
        const commands: GuideCommand[] = Object.entries(all()).map(
          ([name, command]) => ({
            name,
            usage: command.usage,
            summary: command.summary,
          })
        );
        const guide = readGuide();
        const answer = searchGuide(
          guide === null ? [] : parseGuide(guide),
          commands,
          question
        );
        const whole = args.values['more'] === true;
        const [best, ...others] = answer.sections;

        if (best !== undefined) {
          io.out(heading(best));
          io.out('');
          // A table is shown as the rows that fit; --more shows all of it.
          const lines = (
            whole ? best.body : focusOn(best.body, question)
          ).split('\n');
          io.out(
            (whole ? lines : lines.slice(0, SECTION_LINES)).join('\n').trimEnd()
          );
          if (!whole && lines.length > SECTION_LINES) {
            io.out('');
            io.out(
              `… ${lines.length - SECTION_LINES} more line(s) of this section: add --more.`
            );
          }
        }
        if (answer.commands.length > 0) {
          io.out(best === undefined ? 'Commands that fit:' : '');
          if (best !== undefined) io.out('Commands that go with it:');
          for (const command of answer.commands) {
            io.out(`  ${command.usage}`);
            io.out(`      ${command.summary}`);
          }
        }
        if (others.length > 0) {
          io.out('');
          io.out(
            `Also in the guide: ${others.map(section => `“${section.title}”`).join(', ')}. Ask about one by its name.`
          );
        }
        if (best === undefined && answer.commands.length === 0) {
          io.out(`Nothing in looprig's guide fits “${question}”.`);
          io.out(
            'Try the words the guide uses (loop, phase, gate, flow, evidence, hook, sandbox), or `looprig help` for every command.'
          );
        }
        if (guide === null) {
          io.out('');
          io.out(
            'This installation has no guide to search, so only the commands were looked at. The guide is README.md in looprig’s repository.'
          );
        }
        return EXIT_OK;
      },
    },
  };
}
