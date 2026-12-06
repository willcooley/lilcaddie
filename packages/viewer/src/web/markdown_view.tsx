import type {ReactElement} from 'react';

import {Diagram} from './diagram.js';
import {markdownBlocks, markdownSpans, type MarkdownBlock} from './markdown.js';
import {cx} from './ui/index.js';

const INLINE_CODE =
  'rounded-md bg-secondary px-1.5 py-0.5 font-mono text-[0.88em] break-words text-foreground';
const HEADING_SIZE: Readonly<Record<number, string>> = {
  1: 'text-xl',
  2: 'text-lg',
  3: 'text-md',
};
const DIAGRAM_LANGUAGE = 'mermaid';

function Marked({text}: {readonly text: string}): ReactElement {
  return (
    <>
      {markdownSpans(text).map((span, index) =>
        span.kind === 'code' ? (
          <code key={index} className={INLINE_CODE}>
            {span.text}
          </code>
        ) : span.kind === 'strong' ? (
          <strong key={index} className="font-semibold text-foreground">
            {span.text}
          </strong>
        ) : span.kind === 'emphasis' ? (
          <em key={index}>{span.text}</em>
        ) : span.kind === 'link' && span.href !== null ? (
          <a
            key={index}
            href={span.href}
            target="_blank"
            rel="noreferrer"
            className="font-semibold break-words text-accent-strong underline underline-offset-2 hover:text-accent-strong"
          >
            {span.text}
          </a>
        ) : (
          <span key={index}>{span.text}</span>
        )
      )}
    </>
  );
}

/** Text shown exactly as it was written. */
export function Written({text}: {readonly text: string}): ReactElement {
  return (
    <pre
      tabIndex={0}
      className="overflow-x-auto rounded-lg bg-background p-3 font-mono text-[13px] leading-6 whitespace-pre text-foreground"
    >
      <code>{text}</code>
    </pre>
  );
}

function Block({block}: {readonly block: MarkdownBlock}): ReactElement {
  if (block.kind === 'heading') {
    const className = cx(
      'mt-2 font-semibold break-words text-foreground first:mt-0',
      HEADING_SIZE[block.level] ?? 'text-sm'
    );
    const words = <Marked text={block.text} />;
    if (block.level === 1) return <h3 className={className}>{words}</h3>;
    if (block.level === 2) return <h4 className={className}>{words}</h4>;
    return <h5 className={className}>{words}</h5>;
  }
  if (block.kind === 'code') {
    return block.language.toLowerCase() === DIAGRAM_LANGUAGE ? (
      <Diagram code={block.code} />
    ) : (
      <Written text={block.code} />
    );
  }
  if (block.kind === 'rule') return <hr className="border-border" />;
  if (block.kind === 'quote') {
    return (
      <blockquote className="border-l-2 border-border pl-3 text-md break-words text-muted-foreground">
        <Marked text={block.text} />
      </blockquote>
    );
  }
  if (block.kind === 'list') {
    return (
      <ul className="flex flex-col gap-1.5 text-md text-secondary-foreground">
        {block.items.map((item, index) => (
          <li
            key={index}
            className="flex min-w-0 gap-2"
            style={{marginInlineStart: `${item.depth * 1.25}rem`}}
          >
            <span
              aria-hidden
              className="shrink-0 text-muted-foreground tabular-nums"
            >
              {item.marker}
            </span>
            <span className="min-w-0 break-words">
              <Marked text={item.text} />
            </span>
          </li>
        ))}
      </ul>
    );
  }
  if (block.kind === 'table') {
    return (
      <div
        tabIndex={0}
        className="overflow-x-auto rounded-lg ring-1 ring-border"
      >
        <table className="w-full border-collapse text-left text-sm">
          <thead className="bg-background">
            <tr>
              {block.head.map((cell, index) => (
                <th
                  key={index}
                  scope="col"
                  className="border-b border-border px-3 py-2 text-xs font-semibold text-muted-foreground"
                >
                  <Marked text={cell} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {block.rows.map((row, rowIndex) => (
              <tr
                key={rowIndex}
                className="border-b border-border last:border-b-0"
              >
                {row.map((cell, index) => (
                  <td
                    key={index}
                    className="min-w-32 px-3 py-2 align-top break-words text-secondary-foreground"
                  >
                    <Marked text={cell} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  return (
    <p className="text-md break-words text-secondary-foreground">
      <Marked text={block.text} />
    </p>
  );
}

/** A Markdown document laid out, with its Mermaid blocks drawn. */
export function MarkdownView({text}: {readonly text: string}): ReactElement {
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {markdownBlocks(text).map((block, index) => (
        <Block key={index} block={block} />
      ))}
    </div>
  );
}
