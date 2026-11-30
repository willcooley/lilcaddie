/**
 * The Docs page (`#/docs/<section>/<topic>`): looprig's guide, read in the
 * viewer.
 *
 * What it says is in `src/docs/`, which `site/docs.html` is written from
 * too; this file only draws it. One section is shown at a time, its topics
 * as cards, with the sections down the left and the topics of this one down
 * the right where the page is wide enough, and a strip of sections across
 * the top where it is not. A search looks through every topic at once.
 *
 * Built from Untitled UI components (ui/), in looprig's theme (theme.css).
 */
import {
  ArrowUpRight,
  BookOpen01,
  Check,
  Copy01,
  InfoCircle,
  SearchLg,
} from '@untitledui/icons';
import {
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';

import {
  DOCS,
  DOCS_LEAD,
  TAGLINE,
  blockTexts,
  findDoc,
  plain,
  searchDocs,
  spans,
  type DocBlock,
  type DocCode,
  type DocLanguage,
  type DocSection,
  type DocTable,
  type DocTopic,
} from '../docs/index.js';
import type {Route} from './route.js';
import {Badge, cx} from './ui/index.js';

type Go = (route: Route) => void;

/** The address of a section or a topic of the guide. */
function docRoute(id: string): Route {
  const place = findDoc(DOCS, id);
  if (place === null) return {page: 'docs', section: null, topic: null};
  return {
    page: 'docs',
    section: place.section.id,
    topic: place.topic?.id ?? null,
  };
}

/** Marked text: code, strong, and links within the guide or out of it. */
function Marked({
  text,
  go,
}: {
  readonly text: string;
  readonly go: Go;
}): ReactElement {
  return (
    <>
      {spans(text).map((span, index) => {
        switch (span.kind) {
          case 'plain':
            return <Fragment key={index}>{span.text}</Fragment>;
          case 'code':
            return (
              <code
                key={index}
                className="rounded-md bg-tertiary px-1.5 py-0.5 text-[0.88em] break-words text-primary"
              >
                {span.text}
              </code>
            );
          case 'strong':
            return (
              <strong key={index} className="font-semibold text-primary">
                {span.text}
              </strong>
            );
          case 'link':
            if ('topic' in span) {
              const target = span.topic;
              return (
                <a
                  key={index}
                  href={`#/docs/${encodeURIComponent(findDoc(DOCS, target)?.section.id ?? '')}/${encodeURIComponent(target)}`}
                  className="font-semibold text-brand-secondary underline decoration-transparent underline-offset-3 hover:decoration-current"
                  onClick={event => {
                    event.preventDefault();
                    go(docRoute(target));
                  }}
                >
                  {span.text}
                </a>
              );
            }
            return (
              <a
                key={index}
                href={span.href}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-baseline gap-0.5 font-semibold text-brand-secondary underline decoration-transparent underline-offset-3 hover:decoration-current"
              >
                {span.text}
                <ArrowUpRight className="size-3.5 self-center" aria-hidden />
              </a>
            );
        }
      })}
    </>
  );
}

/** What each language of a code block is called above it. */
const LANGUAGE_NAME: Readonly<Record<DocLanguage, string>> = {
  sh: 'Terminal',
  powershell: 'PowerShell',
  json: 'JSON',
  js: 'JavaScript',
  toml: 'TOML',
  markdown: 'Markdown',
  text: 'Output',
};

/** A code block: what it is, a button that copies it, and the text. */
function CodeBlock({block}: {readonly block: DocCode}): ReactElement {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const reset = window.setTimeout(() => {
      setCopied(false);
    }, 1500);
    return () => {
      window.clearTimeout(reset);
    };
  }, [copied]);
  return (
    <figure className="mt-4 min-w-0 overflow-hidden rounded-xl bg-[var(--board)] ring-1 ring-black/10 ring-inset">
      {/* What the block is, and the button that copies it, above the text: nothing ever lies over a line of code. */}
      <figcaption className="flex items-center justify-between gap-3 border-b border-white/10 py-1.5 pr-1.5 pl-4">
        <span className="min-w-0 truncate font-mono text-xs text-[var(--board-soft)]">
          {block.label ?? LANGUAGE_NAME[block.language]}
        </span>
        <button
          type="button"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[var(--board-ink)] transition duration-100 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
          onClick={() => {
            void navigator.clipboard
              .writeText(block.code)
              .then(() => {
                setCopied(true);
              })
              .catch(() => {
                setCopied(false);
              });
          }}
        >
          {copied ? (
            <Check className="size-3.5" aria-hidden />
          ) : (
            <Copy01 className="size-3.5" aria-hidden />
          )}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </figcaption>
      <pre
        tabIndex={0}
        className="overflow-x-auto px-4 py-3.5 font-mono text-[13px] leading-6 text-[var(--board-ink)]"
      >
        <code>{block.code}</code>
      </pre>
    </figure>
  );
}

/**
 * A table. Where its column of the page is wide enough, it is a table; where
 * it is not (a phone, or a tablet with the navigation beside it) each row is
 * a card, every value under its column's name.
 */
function DocTableView({
  block,
  go,
}: {
  readonly block: DocTable;
  readonly go: Go;
}): ReactElement {
  return (
    <div className="@container mt-4">
      <div className="hidden overflow-x-auto rounded-xl shadow-xs ring-1 ring-secondary @2xl:block">
        <table className="w-full border-collapse text-left text-sm">
          <thead className="bg-secondary">
            <tr>
              {block.head.map((cell, index) => (
                <th
                  key={index}
                  scope="col"
                  className="border-b border-secondary px-4 py-2.5 text-xs font-semibold whitespace-nowrap text-tertiary"
                >
                  <Marked text={cell} go={go} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="bg-primary">
            {block.rows.map((row, rowIndex) => (
              <tr
                key={rowIndex}
                className="border-b border-secondary last:border-b-0"
              >
                {row.map((cell, index) => (
                  <td
                    key={index}
                    className={cx(
                      'px-4 py-3 align-top text-tertiary',
                      index === 0 && 'min-w-36 font-medium text-secondary'
                    )}
                  >
                    <Marked text={cell} go={go} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="grid gap-2 @2xl:hidden">
        {block.rows.map((row, rowIndex) => (
          <li
            key={rowIndex}
            className="rounded-xl bg-primary px-4 py-3 shadow-xs ring-1 ring-secondary"
          >
            <dl className="grid gap-2">
              {row.map((cell, index) => (
                <div key={index} className="min-w-0">
                  {plain(block.head[index] ?? '') !== '' && (
                    <dt className="text-xs font-semibold text-quaternary">
                      {plain(block.head[index] ?? '')}
                    </dt>
                  )}
                  <dd
                    className={cx(
                      'text-sm break-words',
                      index === 0
                        ? 'font-medium text-secondary'
                        : 'text-tertiary'
                    )}
                  >
                    <Marked text={cell} go={go} />
                  </dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Block({
  block,
  go,
}: {
  readonly block: DocBlock;
  readonly go: Go;
}): ReactElement {
  switch (block.kind) {
    case 'text':
      return (
        <p className="mt-3 max-w-3xl text-md text-tertiary">
          <Marked text={block.text} go={go} />
        </p>
      );
    case 'note':
      return (
        <div className="mt-4 flex max-w-3xl gap-3 rounded-xl bg-brand-primary p-4 ring-1 ring-brand ring-inset">
          <InfoCircle
            className="mt-0.5 size-5 shrink-0 text-fg-brand-primary"
            aria-hidden
          />
          <p className="text-sm text-secondary">
            <Marked text={block.text} go={go} />
          </p>
        </div>
      );
    case 'code':
      return <CodeBlock block={block} />;
    case 'list': {
      const items = block.items.map((item, index) => (
        <li key={index} className="pl-1">
          <Marked text={item} go={go} />
        </li>
      ));
      return block.ordered ? (
        <ol className="mt-3 grid max-w-3xl list-decimal gap-2 pl-5 text-md text-tertiary marker:font-semibold marker:text-fg-brand-primary">
          {items}
        </ol>
      ) : (
        <ul className="mt-3 grid max-w-3xl list-disc gap-2 pl-5 text-md text-tertiary marker:text-fg-quaternary">
          {items}
        </ul>
      );
    }
    case 'table':
      return <DocTableView block={block} go={go} />;
  }
}

/** One topic, as a card with its own address. */
function TopicCard({
  topic,
  section,
  go,
}: {
  readonly topic: DocTopic;
  readonly section: DocSection;
  readonly go: Go;
}): ReactElement {
  return (
    <article
      id={`doc-${topic.id}`}
      className="min-w-0 scroll-mt-4 rounded-2xl bg-primary p-4 shadow-xs ring-1 ring-secondary sm:p-6"
    >
      <h3 className="text-lg font-semibold text-primary">
        <a
          href={`#/docs/${encodeURIComponent(section.id)}/${encodeURIComponent(topic.id)}`}
          className="hover:text-brand-secondary"
          onClick={event => {
            event.preventDefault();
            go({page: 'docs', section: section.id, topic: topic.id});
          }}
        >
          <Marked text={topic.title} go={go} />
        </a>
      </h3>
      {topic.blocks.map((block, index) => (
        <Block key={index} block={block} go={go} />
      ))}
    </article>
  );
}

/** A line of a search result: the first text of a topic, shortened. */
function snippet(topic: DocTopic): string {
  const first = topic.blocks.flatMap(blockTexts)[0];
  const text = first === undefined ? '' : plain(first);
  return text.length > 180 ? `${text.slice(0, 177)}…` : text;
}

export interface DocsPageProps {
  readonly section: string | null;
  readonly topic: string | null;
  readonly go: Go;
}

/** The guide. */
export function DocsPage({section, topic, go}: DocsPageProps): ReactElement {
  const [query, setQuery] = useState('');
  const scroller = useRef<HTMLDivElement>(null);
  const shown: DocSection = DOCS.find(found => found.id === section) ??
    (topic === null ? undefined : findDoc(DOCS, topic)?.section) ??
    DOCS[0] ?? {id: '', title: '', lead: '', topics: []};
  const found = useMemo(() => searchDocs(DOCS, query), [query]);
  const searching = query.trim() !== '';
  const total = found.reduce((sum, each) => sum + each.topics.length, 0);

  // Arriving at a topic brings it into view; at a section, its top.
  useEffect(() => {
    if (searching) return;
    const into =
      topic === null ? null : document.getElementById(`doc-${topic}`);
    if (into !== null) {
      into.scrollIntoView({block: 'start'});
    } else {
      scroller.current?.scrollTo({top: 0});
    }
  }, [shown.id, topic, searching]);

  const index = DOCS.indexOf(shown);
  const before = DOCS[index - 1];
  const after = DOCS[index + 1];

  const sectionLink = (each: DocSection, extra: string): ReactNode => (
    <a
      key={each.id}
      href={`#/docs/${encodeURIComponent(each.id)}`}
      aria-current={each.id === shown.id && !searching ? 'page' : undefined}
      onClick={event => {
        event.preventDefault();
        setQuery('');
        go({page: 'docs', section: each.id, topic: null});
      }}
      className={cx(
        'rounded-lg font-semibold whitespace-nowrap transition duration-100',
        each.id === shown.id && !searching
          ? 'bg-brand-primary text-brand-secondary'
          : 'text-tertiary hover:bg-primary_hover hover:text-secondary',
        extra
      )}
    >
      {each.title}
    </a>
  );

  return (
    <div ref={scroller} className="h-full overflow-y-auto bg-secondary">
      <div className="mx-auto w-full max-w-[1400px] px-4 pt-6 pb-16 sm:px-6 lg:px-8">
        <header className="flex flex-col gap-5 border-b border-secondary pb-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex size-10 items-center justify-center rounded-lg bg-primary shadow-xs ring-1 ring-secondary">
                <BookOpen01 className="size-5 text-fg-secondary" aria-hidden />
              </span>
              <Badge type="pill-color" color="brand" size="md">
                {TAGLINE}
              </Badge>
            </div>
            <h1 className="mt-4 text-display-xs font-semibold text-primary sm:text-display-sm">
              Documentation
            </h1>
            <p className="mt-2 max-w-3xl text-md text-tertiary">
              <Marked text={DOCS_LEAD} go={go} />
            </p>
          </div>
          <label className="flex w-full shrink-0 items-center gap-2 rounded-lg bg-primary px-3 py-2.5 shadow-xs ring-1 ring-primary transition duration-100 ring-inset focus-within:ring-2 focus-within:ring-brand lg:w-80">
            <SearchLg
              className="size-5 shrink-0 text-fg-quaternary"
              aria-hidden
            />
            <input
              type="search"
              value={query}
              onChange={event => {
                setQuery(event.target.value);
              }}
              placeholder={`Search ${DOCS.reduce((sum, each) => sum + each.topics.length, 0)} topics`}
              aria-label="Search the documentation"
              className="w-full min-w-0 bg-transparent text-md text-primary outline-hidden placeholder:text-placeholder"
            />
          </label>
        </header>

        {/* The sections, across the top where the page is narrow. */}
        <nav
          aria-label="Sections of the guide"
          className="mt-4 flex flex-wrap gap-1 lg:hidden"
        >
          {DOCS.map(each => sectionLink(each, 'px-3 py-2 text-sm'))}
        </nav>

        <div className="mt-6 grid gap-8 lg:grid-cols-[13rem_minmax(0,1fr)] xl:grid-cols-[13rem_minmax(0,1fr)_13rem]">
          <nav
            aria-label="Sections of the guide"
            className="sticky top-6 hidden self-start lg:block"
          >
            <p className="px-3 text-xs font-semibold text-quaternary">
              Sections
            </p>
            <div className="mt-2 grid gap-0.5">
              {DOCS.map(each => sectionLink(each, 'px-3 py-2 text-sm'))}
            </div>
          </nav>

          <main className="min-w-0">
            {searching ? (
              <section aria-label="Search results">
                <p className="text-sm text-tertiary" role="status">
                  {total === 0
                    ? `Nothing in the guide fits “${query.trim()}”. Try fewer words, or one command’s name.`
                    : `${total} topic${total === 1 ? '' : 's'} fit “${query.trim()}”.`}
                </p>
                <ul className="mt-4 grid gap-3">
                  {found.flatMap(each =>
                    each.topics.map(hit => (
                      <li key={hit.id}>
                        <a
                          href={`#/docs/${encodeURIComponent(each.id)}/${encodeURIComponent(hit.id)}`}
                          onClick={event => {
                            event.preventDefault();
                            setQuery('');
                            go({
                              page: 'docs',
                              section: each.id,
                              topic: hit.id,
                            });
                          }}
                          className="block rounded-xl bg-primary p-4 shadow-xs ring-1 ring-secondary transition duration-100 hover:ring-brand"
                        >
                          <span className="text-xs font-semibold text-brand-secondary">
                            {each.title}
                          </span>
                          <span className="mt-1 block text-md font-semibold text-primary">
                            {plain(hit.title)}
                          </span>
                          <span className="mt-1 block text-sm text-tertiary">
                            {snippet(hit)}
                          </span>
                        </a>
                      </li>
                    ))
                  )}
                </ul>
              </section>
            ) : (
              <section aria-labelledby={`doc-section-${shown.id}`}>
                <h2
                  id={`doc-section-${shown.id}`}
                  className="text-display-xs font-semibold text-primary"
                >
                  {shown.title}
                </h2>
                <p className="mt-2 max-w-3xl text-lg text-tertiary">
                  <Marked text={shown.lead} go={go} />
                </p>
                <div className="mt-6 flex min-w-0 flex-col gap-4">
                  {shown.topics.map(each => (
                    <TopicCard
                      key={each.id}
                      topic={each}
                      section={shown}
                      go={go}
                    />
                  ))}
                </div>
                <nav
                  aria-label="Next and previous sections"
                  className="mt-8 grid gap-3 sm:grid-cols-2"
                >
                  {before !== undefined ? (
                    <a
                      href={`#/docs/${encodeURIComponent(before.id)}`}
                      onClick={event => {
                        event.preventDefault();
                        go({page: 'docs', section: before.id, topic: null});
                      }}
                      className="rounded-xl bg-primary p-4 shadow-xs ring-1 ring-secondary hover:ring-brand"
                    >
                      <span className="text-xs font-semibold text-tertiary">
                        Previous
                      </span>
                      <span className="mt-1 block font-semibold text-primary">
                        {before.title}
                      </span>
                    </a>
                  ) : (
                    <span className="hidden sm:block" />
                  )}
                  {after !== undefined && (
                    <a
                      href={`#/docs/${encodeURIComponent(after.id)}`}
                      onClick={event => {
                        event.preventDefault();
                        go({page: 'docs', section: after.id, topic: null});
                      }}
                      className="rounded-xl bg-primary p-4 text-right shadow-xs ring-1 ring-secondary hover:ring-brand"
                    >
                      <span className="text-xs font-semibold text-tertiary">
                        Next
                      </span>
                      <span className="mt-1 block font-semibold text-primary">
                        {after.title}
                      </span>
                    </a>
                  )}
                </nav>
              </section>
            )}
          </main>

          {!searching && (
            <nav
              aria-label="On this page"
              className="sticky top-6 hidden max-h-[calc(100vh-8rem)] self-start overflow-y-auto xl:block"
            >
              <p className="text-xs font-semibold text-quaternary">
                On this page
              </p>
              <ul className="mt-2 grid gap-0.5 border-l border-secondary">
                {shown.topics.map(each => (
                  <li key={each.id}>
                    <a
                      href={`#/docs/${encodeURIComponent(shown.id)}/${encodeURIComponent(each.id)}`}
                      onClick={event => {
                        event.preventDefault();
                        go({page: 'docs', section: shown.id, topic: each.id});
                      }}
                      className={cx(
                        '-ml-px block border-l-2 py-1 pl-3 text-sm',
                        each.id === topic
                          ? 'border-brand font-semibold text-brand-secondary'
                          : 'border-transparent text-tertiary hover:text-secondary'
                      )}
                    >
                      {plain(each.title)}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          )}
        </div>
      </div>
    </div>
  );
}
