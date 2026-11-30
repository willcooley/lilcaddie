/**
 * Applications: every repository a person has told the viewer about, each
 * with one sentence on how its work stands and the items under way in it.
 *
 * This is the widest view there is, and the place to start a day from:
 * which application needs me, what is being worked on where. An item goes
 * to its run; an application goes to its work, checkout by checkout.
 *
 * Built from Untitled UI components (ui/) and the page kit (kit.tsx), in
 * looprig's theme: each application is a card, each item under way a row of
 * it.
 */
import type {ReactElement} from 'react';

import type {ApplicationView, ApplicationsView, WorkItemView} from '../api.js';
import {addressOf} from './client.js';
import {whereabouts} from './format.js';
import {
  Act,
  Notice,
  Page,
  PageHeader,
  Part,
  Row,
  RowList,
  Section,
  StandingMark,
} from './kit.js';
import {runTitle, statusWords} from './plain.js';
import {Badge, Button} from './ui/index.js';
import {STANDING_ICON, STANDING_TONE, standingOf} from './workflows.js';

function plural(number: number, one: string, many = `${one}s`): string {
  return `${number} ${number === 1 ? one : many}`;
}

/** How an application's work stands, as one sentence. */
export function applicationSentence(items: readonly WorkItemView[]): string {
  const waiting = items.reduce((sum, item) => sum + item.waiting, 0);
  const working = items.filter(
    item => item.run?.live === true && item.run.status === 'active'
  ).length;
  const ran = items.some(item => item.run !== null);
  if (!ran) return 'Nothing has been run in it yet.';
  const need =
    waiting === 0
      ? 'Nothing needs you'
      : `${plural(waiting, 'thing needs', 'things need')} you`;
  const work =
    working === 0
      ? 'nothing is being worked on'
      : `${plural(working, 'item is', 'items are')} being worked on`;
  return `${need}, and ${work}.`;
}

/** A workflow's name as the kind of work it is: `bug` reads "Bug". */
function kindWords(loop: string): string {
  const words = loop.replaceAll('-', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function Application({
  application,
}: {
  readonly application: ApplicationView;
}): ReactElement {
  const {items} = application;
  const under = items.filter(item => item.run !== null);
  // Its work page is read from a checkout that has a record.
  const door = items.find(item => item.project === 'ready');
  const scopeOf = (item: WorkItemView): string | null =>
    item.here ? null : item.id;
  return (
    <li className="min-w-0">
      <Section
        flush
        title={application.name}
        description={
          <span
            className="font-mono text-xs break-all"
            title={application.path}
          >
            {application.path}
            {application.here && ' · this viewer was started here'}
          </span>
        }
        aside={
          door === undefined ? undefined : (
            <Button
              color="secondary"
              size="md"
              href={addressOf(scopeOf(door), '#/work')}
            >
              See its work, checkout by checkout
            </Button>
          )
        }
      >
        {application.problem !== null ? (
          <div className="p-4 sm:p-6">
            <Notice tone="danger">{application.problem}</Notice>
          </div>
        ) : (
          <>
            <p className="px-4 py-4 text-md break-words text-secondary sm:px-6">
              {applicationSentence(items)}{' '}
              <span className="text-tertiary">
                {plural(items.length, 'checkout')}
                {items.length > 1 && ', one per piece of work'}.
              </span>
            </p>
            {under.length > 0 && (
              <div className="border-t border-secondary">
                <RowList>
                  {under.map(item => {
                    const {run} = item;
                    if (run === null) return null;
                    const standing = standingOf(run);
                    return (
                      <Row
                        key={item.id}
                        href={addressOf(
                          scopeOf(item),
                          `#/runs/${encodeURIComponent(run.id)}`
                        )}
                        title={run.goal ?? undefined}
                      >
                        <span className="shrink-0 sm:w-36">
                          <StandingMark
                            tone={STANDING_TONE[standing]}
                            icon={STANDING_ICON[standing]}
                          >
                            {statusWords(run.status)}
                          </StandingMark>
                        </span>
                        <span className="flex min-w-0 flex-1 flex-col gap-1">
                          <span className="flex min-w-0 flex-wrap items-center gap-2">
                            <Badge type="pill-color" color="gray" size="sm">
                              {kindWords(run.loop)}
                            </Badge>
                            <span className="min-w-0 text-md font-semibold break-words text-primary">
                              {runTitle(run.goal, run.loop)}
                            </span>
                          </span>
                          <span className="text-sm break-words text-tertiary">
                            {run.live
                              ? whereabouts(run)
                              : (run.reason ?? 'All phases passed')}
                          </span>
                        </span>
                        <code className="min-w-0 font-mono text-xs break-all text-tertiary sm:max-w-56 sm:shrink-0 sm:text-right">
                          {item.branch ?? 'detached'}
                        </code>
                      </Row>
                    );
                  })}
                </RowList>
              </div>
            )}
          </>
        )}
      </Section>
    </li>
  );
}

export interface AppsPageProps {
  readonly applications: ApplicationsView;
}

/** The applications page. */
export function AppsPage({applications}: AppsPageProps): ReactElement {
  const {applications: listed} = applications;
  return (
    <Page>
      <PageHeader
        title="Your applications"
        lead="Every repository you have added, with the work going on in each: the bug, feature or other run under way in each of its checkouts. Open an item to read its run, or an application to see all of its work."
      />
      {applications.problem !== null && (
        <Notice tone="danger">
          Your list of applications could not be read, so only this repository
          is shown. {applications.problem}
        </Notice>
      )}
      <ul className="flex min-w-0 flex-col gap-6">
        {listed.map(application => (
          <Application key={application.id} application={application} />
        ))}
      </ul>
      <Part
        label="Adding an application"
        title={
          listed.length < 2
            ? 'Add the other repositories you work in'
            : 'Adding and removing'
        }
      >
        <Section>
          <div className="flex min-w-0 flex-col gap-3">
            <p className="max-w-3xl text-sm text-secondary">
              {listed.length < 2
                ? 'Only the repository this viewer was started in is listed. Add each of the others once, and they are all here every time you open the viewer:'
                : 'A repository is listed because you added it. The list is yours, kept outside every repository:'}
            </p>
            <Act
              lead="To add one:"
              command="looprig view --add <path to a repository>"
            />
            <Act
              lead="To take one off:"
              command="looprig view --forget <path to a repository>"
            />
            <p className="max-w-3xl text-sm text-tertiary">
              The list is kept in{' '}
              <code className="rounded-md bg-tertiary px-1.5 py-0.5 font-mono text-[0.88em] break-all text-primary">
                {applications.file}
              </code>
              . The viewer reads only the repositories on it; it never searches
              your disk.
            </p>
          </div>
        </Section>
      </Part>
    </Page>
  );
}
