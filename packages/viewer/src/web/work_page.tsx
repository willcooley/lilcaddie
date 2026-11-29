/**
 * Work in progress, by checkout.
 *
 * A repository worked on in several places at once has one checkout (a git
 * worktree) per piece of work: a bug here, a feature there. Each keeps its
 * own looprig record. This page lists them together, sorted by what a person
 * needs to know first: what is waiting on them, what is being worked on,
 * and what is idle. An item opens the run going on in that checkout.
 */
import type {ReactElement} from 'react';

import type {WorkItemView, WorkView} from '../api.js';
import {addressOf} from './client.js';
import {Command} from './command.js';
import {whereabouts} from './format.js';
import {StateIcon} from './icons.js';
import {Steps} from './overview.js';
import {runTitle, statusWords, whenWords} from './plain.js';
import {STANDING_ICON, STANDING_TONE, standingOf} from './workflows.js';

/** Where an item belongs on the page. */
const PARTS = ['needs', 'working', 'idle', 'empty'] as const;
type Part = (typeof PARTS)[number];

const PART_WORDS: Readonly<Record<Part, string>> = {
  needs: 'Waiting on you',
  working: 'Being worked on',
  idle: 'Nothing running',
  empty: 'Not using looprig',
};

function partOf(item: WorkItemView): Part {
  if (item.project === 'absent') return 'empty';
  if (item.waiting > 0) return 'needs';
  if (item.run?.live === true) return 'working';
  // A run that failed or was ended early is a person's to look at.
  if (item.run !== null && standingOf(item.run) === 'stopped') return 'needs';
  return 'idle';
}

/** A workflow's name as the kind of work it is: `bug` reads "Bug". */
function kindWords(loop: string): string {
  const words = loop.replaceAll('-', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function changesWords(changes: number | null): string {
  if (changes === null) return 'changes not known';
  if (changes === 0) return 'no uncommitted changes';
  return `${changes} file${changes === 1 ? '' : 's'} changed, not committed`;
}

function Item({
  item,
  now,
}: {
  readonly item: WorkItemView;
  readonly now: string;
}): ReactElement {
  const {run, forge} = item;
  const standing = standingOf(run ?? undefined);
  // The checkout the viewer was started in is addressed with no name.
  const scope = item.here ? null : item.id;
  return (
    <li
      className={`work-item tone-${run === null ? 'unlit' : STANDING_TONE[standing]}`}
    >
      <div className="work-main">
        {run === null ? (
          <>
            <span className="work-state">
              {item.project === 'absent'
                ? item.missing
                  ? 'Its folder is gone'
                  : 'No looprig project here'
                : item.project === 'unreadable'
                  ? 'Could not be read'
                  : 'Nothing has been run here yet'}
            </span>
            <span className="work-title is-quiet">
              {item.branch ?? 'A checkout on no branch'}
            </span>
            {item.problem !== null && (
              <span className="work-note">{item.problem}</span>
            )}
          </>
        ) : (
          <>
            <span className="work-state">
              <StateIcon name={STANDING_ICON[standing]} />
              {statusWords(run.status)}
              <span className="work-kind">{kindWords(run.loop)}</span>
            </span>
            <a
              className="work-title"
              href={addressOf(scope, `#/runs/${encodeURIComponent(run.id)}`)}
              title={run.goal ?? undefined}
            >
              {runTitle(run.goal, run.loop)}
            </a>
            <span className="work-note">
              {run.live
                ? whereabouts(run)
                : (run.reason ?? 'All phases passed')}
              {item.waiting > 0 &&
                ` · ${item.waiting} thing${item.waiting === 1 ? '' : 's'} waiting on you`}
            </span>
            <Steps run={run} />
          </>
        )}
      </div>
      <dl className="work-where">
        <div>
          <dt>Branch</dt>
          <dd>
            {forge?.marker !== null && forge?.marker !== undefined && (
              <span className="work-marker">{forge.marker} </span>
            )}
            <code>{item.branch ?? 'detached'}</code>
            {item.main && <span className="quiet"> · main checkout</span>}
            {item.viewing && <span className="quiet"> · you are here</span>}
          </dd>
        </div>
        <div>
          <dt>Folder</dt>
          <dd className="work-path" title={item.path}>
            {item.path}
          </dd>
        </div>
        <div>
          <dt>Working copy</dt>
          <dd>
            {item.missing ? 'folder is gone' : changesWords(item.changes)}
            {typeof forge?.ahead === 'number' &&
              typeof forge.behind === 'number' &&
              ` · ${forge.ahead} ahead, ${forge.behind} behind the default branch`}
          </dd>
        </div>
        {forge !== null && (forge.pr !== null || forge.checks !== null) && (
          <div>
            <dt>Pull request</dt>
            <dd>
              {forge.pr === null ? (
                'none'
              ) : forge.pr.url === null ||
                // A link only to a web page: the address comes from another
                // program's output, and is not followed whatever it is.
                !/^https?:\/\//i.test(forge.pr.url) ? (
                `#${forge.pr.number}`
              ) : (
                <a href={forge.pr.url} rel="noreferrer">
                  #{forge.pr.number}
                </a>
              )}
              {forge.checks !== null && ` · checks ${forge.checks}`}
            </dd>
          </div>
        )}
        {run !== null && (
          <div>
            <dt>{run.live ? 'Started' : 'Ended'}</dt>
            <dd>
              {whenWords(run.live ? run.startedAt : run.updatedAt, now)}
              {item.runs > 1 && ` · ${item.runs} runs here in all`}
            </dd>
          </div>
        )}
      </dl>
      {item.project === 'ready' && (
        <p className="work-open">
          {run !== null && (
            <a
              className="button"
              href={addressOf(scope, `#/runs/${encodeURIComponent(run.id)}`)}
            >
              Read this run
            </a>
          )}
          {!item.viewing && (
            <a className="button" href={addressOf(scope, '#/')}>
              Open this checkout
            </a>
          )}
        </p>
      )}
    </li>
  );
}

export interface WorkPageProps {
  readonly work: WorkView;
  /** The server's clock, for calling a day today or yesterday. */
  readonly now: string;
}

/** The work page. */
export function WorkPage({work, now}: WorkPageProps): ReactElement {
  const used = work.items.filter(item => item.project !== 'absent');
  return (
    <main className="list-page work-page">
      <header className="page-head">
        <div>
          <h1>Work in progress in {work.application}</h1>
          <p>
            One row for each checkout of this repository, with the branch it is
            on and the run going on in it. Each checkout keeps its own record,
            so a bug being fixed in one and a feature being built in another
            show up here side by side.
          </p>
        </div>
      </header>

      {PARTS.map(part => {
        const items = work.items.filter(item => partOf(item) === part);
        if (items.length === 0) return null;
        return (
          <section
            key={part}
            className="home-part"
            aria-label={PART_WORDS[part]}
          >
            <h2>
              {PART_WORDS[part]} <span className="count">{items.length}</span>
            </h2>
            <ul className="work-items">
              {items.map(item => (
                <Item key={item.id} item={item} now={now} />
              ))}
            </ul>
          </section>
        );
      })}

      {work.items.length < 2 && (
        <section className="home-part" aria-label="Working on several things">
          <h2>Working on several things at once</h2>
          <div className="home-empty work-hint">
            <p>
              {work.git
                ? 'This repository has one checkout, so there is one row above. Give each piece of work its own checkout, and each appears here with its own run:'
                : 'This folder is not in a git repository, so it is the only place work can happen. In a git repository, each checkout appears here with its own run:'}
            </p>
            <p>
              With git:{' '}
              <Command text="git worktree add ../<folder> -b <branch>" />
            </p>
            <p>
              With Worktrunk: <Command text="wt switch --create <branch>" />
            </p>
          </div>
        </section>
      )}

      <p className="quiet work-foot">
        {used.length} of {work.items.length} checkout
        {work.items.length === 1 ? '' : 's'} use looprig.{' '}
        {work.worktrunk
          ? 'Pull requests, checks and markers come from Worktrunk.'
          : 'With Worktrunk installed, each row also shows its pull request, its checks and its marker.'}
      </p>
    </main>
  );
}
