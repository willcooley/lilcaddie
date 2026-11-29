/**
 * Applications: every repository a person has told the viewer about, each
 * with one sentence on how its work stands and the items under way in it.
 *
 * This is the widest view there is, and the place to start a day from:
 * which application needs me, what is being worked on where. An item goes
 * to its run; an application goes to its work, checkout by checkout.
 */
import type {ReactElement} from 'react';

import type {ApplicationView, ApplicationsView, WorkItemView} from '../api.js';
import {addressOf} from './client.js';
import {Command} from './command.js';
import {whereabouts} from './format.js';
import {StateIcon} from './icons.js';
import {runTitle, statusWords} from './plain.js';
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
    <li className="app-card">
      <header className="app-head">
        <div>
          <h2>{application.name}</h2>
          <p className="app-path" title={application.path}>
            {application.path}
            {application.here && ' · this viewer was started here'}
          </p>
        </div>
        {door !== undefined && (
          <a className="button" href={addressOf(scopeOf(door), '#/work')}>
            See its work, checkout by checkout
          </a>
        )}
      </header>
      {application.problem !== null ? (
        <p className="notice tone-danger">{application.problem}</p>
      ) : (
        <>
          <p className="app-sentence">
            {applicationSentence(items)}{' '}
            <span className="quiet">
              {plural(items.length, 'checkout')}
              {items.length > 1 && ', one per piece of work'}.
            </span>
          </p>
          {under.length > 0 && (
            <ul className="app-items">
              {under.map(item => {
                const {run} = item;
                if (run === null) return null;
                const standing = standingOf(run);
                return (
                  <li key={item.id}>
                    <a
                      className={`app-item tone-${STANDING_TONE[standing]}`}
                      href={addressOf(
                        scopeOf(item),
                        `#/runs/${encodeURIComponent(run.id)}`
                      )}
                      title={run.goal ?? undefined}
                    >
                      <span className="app-item-state">
                        <StateIcon name={STANDING_ICON[standing]} />
                        {statusWords(run.status)}
                      </span>
                      <span className="app-item-title">
                        <span className="work-kind">{kindWords(run.loop)}</span>
                        {runTitle(run.goal, run.loop)}
                      </span>
                      <span className="app-item-note">
                        {run.live
                          ? whereabouts(run)
                          : (run.reason ?? 'All phases passed')}
                      </span>
                      <code className="app-item-branch">
                        {item.branch ?? 'detached'}
                      </code>
                    </a>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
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
    <main className="list-page work-page">
      <header className="page-head">
        <div>
          <h1>Your applications</h1>
          <p>
            Every repository you have added, with the work going on in each: the
            bug, feature or other run under way in each of its checkouts. Open
            an item to read its run, or an application to see all of its work.
          </p>
        </div>
      </header>
      {applications.problem !== null && (
        <p className="notice tone-danger page-notice">
          Your list of applications could not be read, so only this repository
          is shown. {applications.problem}
        </p>
      )}
      <ul className="app-cards">
        {listed.map(application => (
          <Application key={application.id} application={application} />
        ))}
      </ul>
      <section className="home-part" aria-label="Adding an application">
        <h2>
          {listed.length < 2
            ? 'Add the other repositories you work in'
            : 'Adding and removing'}
        </h2>
        <div className="home-empty work-hint">
          <p>
            {listed.length < 2
              ? 'Only the repository this viewer was started in is listed. Add each of the others once, and they are all here every time you open the viewer:'
              : 'A repository is listed because you added it. The list is yours, kept outside every repository:'}
          </p>
          <p>
            To add one:{' '}
            <Command text="looprig view --add <path to a repository>" />
          </p>
          <p>
            To take one off:{' '}
            <Command text="looprig view --forget <path to a repository>" />
          </p>
          <p className="quiet">
            The list is kept in <code>{applications.file}</code>. The viewer
            reads only the repositories on it; it never searches your disk.
          </p>
        </div>
      </section>
    </main>
  );
}
