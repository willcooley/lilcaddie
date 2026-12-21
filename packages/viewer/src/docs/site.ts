import {THEME, themeStylesheet} from '@lilcaddie/shared/theme';

import {
  DOCS_LEAD,
  TAGLINE,
  spans,
  type DocBlock,
  type DocSection,
  type DocTopic,
} from './index.js';

const ESCAPES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"]/g, found => ESCAPES[found] ?? found);
}

function inline(value: string): string {
  return spans(value)
    .map(span => {
      const words = escapeHtml(span.text);
      switch (span.kind) {
        case 'plain':
          return words;
        case 'code':
          return `<code>${words}</code>`;
        case 'strong':
          return `<strong>${words}</strong>`;
        case 'link':
          return 'topic' in span
            ? `<a href="#${escapeHtml(span.topic)}">${words}</a>`
            : `<a href="${escapeHtml(span.href)}" rel="noopener">${words}</a>`;
      }
    })
    .join('');
}

function block(value: DocBlock): string {
  switch (value.kind) {
    case 'text':
      return `<p>${inline(value.text)}</p>`;
    case 'note':
      return `<p class="note"><span class="note-mark">Note</span> ${inline(value.text)}</p>`;
    case 'code':
      return [
        '<figure class="code">',
        value.label === null
          ? ''
          : `<figcaption>${escapeHtml(value.label)}</figcaption>`,
        `<pre tabindex="0"><code data-language="${value.language}">${escapeHtml(value.code)}</code></pre>`,
        '</figure>',
      ].join('');
    case 'list': {
      const tag = value.ordered ? 'ol' : 'ul';
      const items = value.items.map(item => `<li>${inline(item)}</li>`);
      return `<${tag} class="list">${items.join('')}</${tag}>`;
    }
    case 'table': {
      const head = value.head
        .map(cell => `<th scope="col">${inline(cell)}</th>`)
        .join('');
      const rows = value.rows.map(
        row =>
          `<tr>${row
            .map(
              (cell, index) =>
                `<td data-label="${escapeHtml(value.head[index] ?? '')}">${inline(cell)}</td>`
            )
            .join('')}</tr>`
      );
      return `<div class="table"><table><thead><tr>${head}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
    }
  }
}

function topicHtml(value: DocTopic): string {
  return [
    `<article class="topic" id="${escapeHtml(value.id)}">`,
    `<h3><a href="#${escapeHtml(value.id)}">${inline(value.title)}</a></h3>`,
    ...value.blocks.map(block),
    '</article>',
  ].join('\n');
}

function sectionHtml(value: DocSection): string {
  return [
    `<section class="doc-section" id="${escapeHtml(value.id)}">`,
    `<h2>${escapeHtml(value.title)}</h2>`,
    `<p class="lead">${inline(value.lead)}</p>`,
    ...value.topics.map(topicHtml),
    '</section>',
  ].join('\n');
}

function contents(sections: readonly DocSection[]): string {
  return sections
    .map(
      section =>
        `<li><a href="#${escapeHtml(section.id)}">${escapeHtml(section.title)}</a><ul>${section.topics
          .map(
            value =>
              `<li><a href="#${escapeHtml(value.id)}">${inline(value.title)}</a></li>`
          )
          .join('')}</ul></li>`
    )
    .join('\n');
}

const FONT_FACES = (
  [
    ['Overpass', 400, 'overpass-latin-400-normal'],
    ['Overpass', 600, 'overpass-latin-600-normal'],
    ['Overpass', 800, 'overpass-latin-800-normal'],
    ['Overpass Mono', 400, 'overpass-mono-latin-400-normal'],
    ['Overpass Mono', 600, 'overpass-mono-latin-600-normal'],
  ] as const
)
  .map(
    ([family, weight, file]) =>
      `@font-face { font-family: '${family}'; font-weight: ${weight}; font-display: swap; src: url('fonts/${file}.woff2') format('woff2'); }`
  )
  .join('\n');

const STYLES = `
:root {
  --board: ${THEME.dark.paper};
  --board-ink: ${THEME.dark.ink};
  --board-soft: ${THEME.dark.soft};
  --board-rule: ${THEME.dark.rule};
  --sans: Inter, 'Segoe UI Variable Text', 'Segoe UI', -apple-system, BlinkMacSystemFont, system-ui, 'Helvetica Neue', sans-serif;
  --mono: 'Cascadia Code', 'Cascadia Mono', ui-monospace, 'SF Mono', Menlo, Consolas, monospace;
  --radius: 8px;
  --ring: color-mix(in srgb, var(--accent) 24%, transparent);
  --tint: color-mix(in srgb, var(--accent) 9%, transparent);
  --shadow: 0 1px 2px color-mix(in srgb, var(--ink) 6%, transparent);
}
*, *::before, *::after { box-sizing: border-box; }
html { scroll-padding-top: 5.5rem; -webkit-text-size-adjust: 100%; }
@media (prefers-reduced-motion: no-preference) { html { scroll-behavior: smooth; } }
body { margin: 0; background: var(--paper); color: var(--ink); font-family: var(--sans); font-size: 1rem; line-height: 1.6; -webkit-font-smoothing: antialiased; }
a { color: var(--accent); text-underline-offset: 0.2em; }
:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; border-radius: 4px; }
h1, h2, h3 { margin: 0; font-weight: 800; line-height: 1.15; letter-spacing: -0.02em; }
code { font-family: var(--mono); font-size: 0.88em; overflow-wrap: anywhere; }
:not(pre) > code { padding: 0.1em 0.35em; border-radius: 4px; background: color-mix(in srgb, var(--track) 10%, transparent); }
.wrap { max-width: 82rem; margin: 0 auto; padding: 0 1.25rem; }

.nav { position: sticky; top: 0; z-index: 10; border-bottom: 1px solid var(--rule); background: color-mix(in srgb, var(--paper) 90%, transparent); backdrop-filter: blur(12px); }
.nav-row { display: flex; align-items: center; gap: 1rem 1.5rem; min-height: 3.75rem; }
.wordmark { display: inline-flex; align-items: center; gap: 0.55rem; margin-right: auto; color: var(--ink); font-size: 1.35rem; font-weight: 800; letter-spacing: -0.03em; text-decoration: none; }
.wordmark small { color: var(--soft); font-size: 0.8rem; font-weight: 600; letter-spacing: 0; }
.mark { flex: none; width: 2rem; height: 2rem; color: var(--accent); }
.mark .cut { fill: var(--paper); }
.mark .lamp { fill: var(--proceed); }
.nav-row nav { min-width: 0; }
.nav-links { display: flex; gap: 1.25rem; margin: 0; padding: 0; overflow-x: auto; list-style: none; }
.nav-links a { color: var(--ink); font-size: 0.95rem; font-weight: 600; text-decoration: none; white-space: nowrap; }
.nav-links a:hover, .nav-links a[aria-current] { color: var(--accent); }
.nav-links a[aria-current] { text-decoration: underline; text-decoration-thickness: 3px; text-underline-offset: 0.5em; }

.hero { padding: 3rem 0 2rem; border-bottom: 1px solid var(--rule); }
.eyebrow { margin: 0 0 0.6rem; color: var(--accent); font-size: 0.85rem; font-weight: 600; }
.hero h1 { font-size: clamp(2rem, 5vw, 3.1rem); letter-spacing: -0.03em; }
.hero p { max-width: 46rem; margin: 1rem 0 0; color: var(--soft); font-size: 1.12rem; }
.search { display: flex; align-items: center; gap: 0.6rem; max-width: 30rem; margin-top: 1.5rem; padding: 0 0.85rem; border: 1px solid var(--rule); border-radius: var(--radius); background: var(--panel); box-shadow: var(--shadow); }
.search:focus-within { border-color: var(--accent); box-shadow: 0 0 0 4px var(--ring); }
.search svg { flex: none; color: var(--soft); }
.search input { flex: 1; min-width: 0; padding: 0.7rem 0; border: 0; outline: 0; background: none; color: var(--ink); font: inherit; }
.search-count { margin: 0.6rem 0 0; color: var(--soft); font-size: 0.9rem; }

.layout { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1.5rem; padding-top: 1.5rem; padding-bottom: 4rem; }
.contents { border: 1px solid var(--rule); border-radius: var(--radius); background: var(--panel); box-shadow: var(--shadow); }
.contents summary { padding: 0.8rem 1rem; font-weight: 600; cursor: pointer; }
.contents ol { margin: 0; padding: 0 1rem 1rem; list-style: none; }
.contents ol > li > a { display: block; padding: 0.4rem 0.6rem; border-radius: 6px; color: var(--ink); font-weight: 600; text-decoration: none; }
.contents ol > li > a:hover { background: var(--tint); }
.contents ol > li > a[aria-current] { background: var(--tint); color: var(--accent); }
.contents ul { display: none; margin: 0.1rem 0 0.5rem; padding: 0 0 0 0.6rem; border-left: 1px solid var(--rule); list-style: none; }
.contents li.is-open > ul { display: block; }
.contents ul a { display: block; padding: 0.22rem 0.6rem; color: var(--soft); font-size: 0.9rem; text-decoration: none; }
.contents ul a:hover { color: var(--accent); }

.doc-section { padding: 2.5rem 0 1rem; border-top: 1px solid var(--rule); }
.doc-section:first-child { padding-top: 0.5rem; border-top: 0; }
.doc-section > h2 { font-size: clamp(1.6rem, 3.6vw, 2.2rem); }
.lead { max-width: 46rem; margin: 0.75rem 0 0; color: var(--soft); font-size: 1.08rem; }
.topic { margin-top: 1.5rem; padding: 1.25rem; border: 1px solid var(--rule); border-radius: 12px; background: var(--panel); box-shadow: var(--shadow); }
.topic h3 { font-size: 1.2rem; letter-spacing: -0.01em; }
.topic h3 a { color: inherit; text-decoration: none; }
.topic h3 a:hover { color: var(--accent); }
.topic p, .topic .list { max-width: 48rem; margin: 0.9rem 0 0; }
.list { padding-left: 1.3rem; }
.list li + li { margin-top: 0.4rem; }
.note { padding: 0.8rem 1rem; border: 1px solid color-mix(in srgb, var(--accent) 30%, var(--rule)); border-radius: var(--radius); background: var(--tint); }
.note-mark { display: inline-block; margin-right: 0.35rem; padding: 0.05rem 0.5rem; border-radius: 999px; background: var(--accent); color: var(--panel); font-size: 0.75rem; font-weight: 600; vertical-align: 0.1em; }

.code { position: relative; max-width: 100%; margin: 1rem 0 0; }
.code figcaption { margin-bottom: 0.35rem; color: var(--soft); font-family: var(--mono); font-size: 0.8rem; overflow-wrap: anywhere; }
.code pre { margin: 0; padding: 1rem 1.1rem; overflow-x: auto; border: 1px solid var(--board-rule); border-radius: var(--radius); background: var(--board); color: var(--board-ink); font-family: var(--mono); font-size: 0.85rem; line-height: 1.6; }
.code pre code { font-size: inherit; overflow-wrap: normal; }
.code.has-copy pre { padding-bottom: 2.9rem; }
.copy { position: absolute; right: 0.6rem; bottom: 0.6rem; padding: 0.3rem 0.65rem; border: 1px solid rgb(255 255 255 / 0.2); border-radius: 6px; background: rgb(255 255 255 / 0.1); color: var(--board-ink); font: 600 0.75rem var(--sans); cursor: pointer; }
.copy:hover { background: rgb(255 255 255 / 0.22); }

.table { margin-top: 1rem; overflow-x: auto; border: 1px solid var(--rule); border-radius: var(--radius); }
table { width: 100%; border-collapse: collapse; font-size: 0.95rem; }
th, td { padding: 0.65rem 0.9rem; border-bottom: 1px solid var(--rule); text-align: left; vertical-align: top; }
th { background: var(--paper); color: var(--soft); font-size: 0.82rem; font-weight: 600; }
tbody tr:last-child td { border-bottom: 0; }
td:first-child { min-width: 9rem; }
.empty { margin: 2rem 0; color: var(--soft); }
[hidden] { display: none !important; }

footer { padding: 2rem 0 3rem; border-top: 1px solid var(--rule); color: var(--soft); font-size: 0.92rem; }
footer p { max-width: 46rem; margin: 0; }

@media (min-width: 64rem) {
  .layout { grid-template-columns: 17rem minmax(0, 1fr); gap: 3rem; }
  .contents { position: sticky; top: 5rem; align-self: start; max-height: calc(100vh - 6.5rem); overflow-y: auto; border: 0; background: none; box-shadow: none; }
  .contents summary { display: none; }
  .contents ol { padding: 0; }
  .topic { padding: 1.5rem 1.75rem; }
}

/* A narrow screen: a table row is a card, each value under its column's name. */
@media (max-width: 40rem) {
  .wordmark small { display: none; }
  .hero { padding-top: 2rem; }
  .topic { padding: 1rem; }
  .table { border: 0; overflow: visible; }
  table, tbody, tr, td { display: block; }
  thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  tr { margin-top: 0.6rem; border: 1px solid var(--rule); border-radius: var(--radius); }
  td { padding: 0.55rem 0.8rem; }
  td:first-child { min-width: 0; }
  tbody tr td:last-child { border-bottom: 0; }
  td::before { content: attr(data-label); display: block; margin-bottom: 0.1rem; color: var(--soft); font-size: 0.74rem; font-weight: 600; }
  td[data-label='']::before { content: none; }
}

@media print {
  .nav, .contents, .search, .copy { display: none; }
  .topic { break-inside: avoid; box-shadow: none; }
}
`.trim();

const SCRIPT = `
(() => {
  const contents = document.querySelector('.contents');
  const wide = window.matchMedia('(min-width: 64rem)');
  const fit = () => { contents.open = wide.matches; };
  fit();
  wide.addEventListener('change', fit);
  contents.addEventListener('click', event => {
    if (event.target.closest('a') && !wide.matches) contents.open = false;
  });

  if (navigator.clipboard) {
    for (const figure of document.querySelectorAll('.code')) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'copy';
      button.textContent = 'Copy';
      button.addEventListener('click', async () => {
        await navigator.clipboard.writeText(figure.querySelector('pre').textContent);
        button.textContent = 'Copied';
        setTimeout(() => (button.textContent = 'Copy'), 1500);
      });
      figure.classList.add('has-copy');
      figure.append(button);
    }
  }

  const sections = [...document.querySelectorAll('.doc-section')];
  const links = new Map(
    [...contents.querySelectorAll('ol > li > a')].map(link => [link.getAttribute('href').slice(1), link])
  );
  const mark = id => {
    for (const [name, link] of links) {
      const on = name === id;
      link.toggleAttribute('aria-current', on);
      link.parentElement.classList.toggle('is-open', on);
    }
  };
  if ('IntersectionObserver' in window) {
    const seen = new IntersectionObserver(
      entries => {
        for (const entry of entries) if (entry.isIntersecting) mark(entry.target.id);
      },
      {rootMargin: '-20% 0px -70% 0px'}
    );
    for (const section of sections) seen.observe(section);
  }
  mark(sections[0].id);

  const search = document.getElementById('search');
  const count = document.getElementById('search-count');
  const empty = document.getElementById('search-empty');
  document.getElementById('search-box').hidden = false;
  search.addEventListener('input', () => {
    const words = search.value.toLowerCase().split(/\\s+/).filter(Boolean);
    let shown = 0;
    for (const section of sections) {
      let any = false;
      for (const topic of section.querySelectorAll('.topic')) {
        const hay = topic.textContent.toLowerCase();
        const fits = words.every(word => hay.includes(word));
        topic.hidden = !fits;
        if (fits) { any = true; shown += 1; }
      }
      section.hidden = !any;
    }
    empty.hidden = shown > 0;
    count.textContent = words.length === 0 ? '' : shown === 1 ? '1 topic fits.' : shown + ' topics fit.';
  });
})();
`.trim();

const MARK = `<svg class="mark" viewBox="0 0 32 32" aria-hidden="true"><path d="M16 17c-2.3-3.7-4.6-5.5-7.4-5.5a5.5 5.5 0 0 0 0 11c2.8 0 5.1-1.8 7.4-5.5s4.6-5.5 7.4-5.5a5.5 5.5 0 0 1 0 11c-2.8 0-5.1-1.8-7.4-5.5z" stroke="currentColor" stroke-width="3" stroke-linecap="round" fill="none" /><path class="lamp" d="M25.5 3.5a3 3 0 1 0 0 6 3 3 0 1 0 0-6z" /></svg>`;

const ICON = `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='7' fill='${encodeURIComponent(THEME.light.accent)}'/%3E%3Cpath d='M16 17c-2.3-3.7-4.6-5.5-7.4-5.5a5.5 5.5 0 0 0 0 11c2.8 0 5.1-1.8 7.4-5.5s4.6-5.5 7.4-5.5a5.5 5.5 0 0 1 0 11c-2.8 0-5.1-1.8-7.4-5.5z' stroke='%23fff' stroke-width='3' stroke-linejoin='round' fill='none'/%3E%3Cpath d='M25.5 3.5a3 3 0 1 0 0 6 3 3 0 1 0 0-6z' fill='${encodeURIComponent(THEME.dark.proceed)}'/%3E%3C/svg%3E`;

/** Where GitHub Pages serves `site/`; the sitemap and the front page's canonical link name it too. */
export const SITE_URL = 'https://willcooley.github.io/lilcaddie/';

const DOCS_TITLE = 'Docs – LilCaddie, the control plane for coding agents';
const DOCS_DESCRIPTION =
  'The guide to lilcaddie, the control plane for coding agents: setup, how to use it, terminology, every command, how-to guides, custom loop examples and common questions.';

const SITE_PAGES: ReadonlyArray<readonly [href: string, name: string]> = [
  ['index.html#top', 'Overview'],
  ['index.html#features', 'What it adds'],
  ['index.html#rules', 'Rules'],
  ['index.html#setup', 'Setup'],
  ['index.html#use', 'Use'],
  ['index.html#agent', 'Connect an agent'],
  ['index.html#status', 'Status'],
];

export function renderSiteDocs(sections: readonly DocSection[]): string {
  const topics = sections.reduce(
    (total, section) => total + section.topics.length,
    0
  );
  return `<!doctype html>
<!--
  Written by packages/viewer/scripts/site_docs.mjs from packages/viewer/src/docs.
  Do not edit this file: change the guide there, then run
  pnpm --filter @lilcaddie/viewer docs:site
-->
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${DOCS_TITLE}</title>
<meta name="description" content="${DOCS_DESCRIPTION}" />
<!-- A canonical link names an address; the browser fetches nothing from it. -->
<!-- nosemgrep: html.security.audit.missing-integrity.missing-integrity -->
<link rel="canonical" href="${SITE_URL}docs.html" />
<meta property="og:type" content="website" />
<meta property="og:site_name" content="LilCaddie" />
<meta property="og:url" content="${SITE_URL}docs.html" />
<meta property="og:title" content="${DOCS_TITLE}" />
<meta property="og:description" content="${DOCS_DESCRIPTION}" />
<meta property="og:image" content="${SITE_URL}lilcaddie-mascot.png" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="color-scheme" content="light dark" />
<link rel="preload" href="fonts/overpass-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin />
<link rel="preload" href="fonts/overpass-latin-800-normal.woff2" as="font" type="font/woff2" crossorigin />
<!-- The icon is in the page itself: there is no file to check. -->
<!-- nosemgrep: html.security.audit.missing-integrity.missing-integrity -->
<link rel="icon" href="${ICON}" />
<style>
${FONT_FACES}
${themeStylesheet()}
${STYLES}
</style>
</head>
<body>
<header class="nav">
<div class="wrap nav-row">
<a class="wordmark" href="index.html">${MARK}LilCaddie <small>${escapeHtml(TAGLINE)}</small></a>
<nav aria-label="Site">
<ul class="nav-links">
${SITE_PAGES.map(([href, name]) => `<li><a href="${href}">${name}</a></li>`).join('\n')}
<li><a href="docs.html" aria-current="page">Docs</a></li>
</ul>
</nav>
</div>
</header>
<main>
<div class="hero">
<div class="wrap">
<p class="eyebrow">LilCaddie · ${escapeHtml(TAGLINE)}</p>
<h1>Documentation</h1>
<p>${inline(DOCS_LEAD)}</p>
<div id="search-box" hidden>
<label class="search">
<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="8" cy="8" r="5.25" /><path d="m12 12 4 4" /></svg>
<input id="search" type="search" placeholder="Search ${topics} topics" aria-label="Search the documentation" autocomplete="off" />
</label>
<p class="search-count" id="search-count" role="status"></p>
</div>
</div>
</div>
<div class="wrap layout">
<details class="contents" open>
<summary>Contents</summary>
<nav aria-label="Contents">
<ol>
${contents(sections)}
</ol>
</nav>
</details>
<div class="guide">
${sections.map(sectionHtml).join('\n')}
<p class="empty" id="search-empty" hidden>Nothing in the guide fits that. Try fewer words, or one command’s name.</p>
</div>
</div>
</main>
<footer>
<div class="wrap">
<p>lilcaddie is the control plane for coding agents, released under the MIT License: open source, and free to use, change, share and sell. Early; on npm as <code>lilcaddie</code>.</p>
</div>
</footer>
<script>
${SCRIPT}
</script>
</body>
</html>
`;
}
