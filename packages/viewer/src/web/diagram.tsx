import {THEME, type Palette} from '@lilcaddie/shared/theme';
import {useEffect, useRef, useState, type ReactElement} from 'react';

export const MAX_DIAGRAM_CHARS = 20_000;
const DIAGRAM_MARGIN = 8;

let drawn = 0;

/** The colours a diagram is drawn in, taken from the page's own palette. */
export function diagramColours(palette: Palette): Record<string, string> {
  return {
    background: palette.panel,
    primaryColor: palette.paper,
    primaryTextColor: palette.ink,
    primaryBorderColor: palette.soft,
    secondaryColor: palette.panel,
    secondaryTextColor: palette.ink,
    secondaryBorderColor: palette.rule,
    tertiaryColor: palette.panel,
    tertiaryTextColor: palette.ink,
    tertiaryBorderColor: palette.rule,
    lineColor: palette.soft,
    textColor: palette.ink,
    mainBkg: palette.paper,
    nodeBorder: palette.soft,
    clusterBkg: palette.panel,
    clusterBorder: palette.rule,
    edgeLabelBackground: palette.panel,
    titleColor: palette.ink,
    actorBkg: palette.paper,
    actorBorder: palette.soft,
    actorTextColor: palette.ink,
    actorLineColor: palette.rule,
    signalColor: palette.soft,
    signalTextColor: palette.ink,
    labelBoxBkgColor: palette.paper,
    labelBoxBorderColor: palette.soft,
    labelTextColor: palette.ink,
    loopTextColor: palette.ink,
    noteBkgColor: palette.paper,
    noteBorderColor: palette.rule,
    noteTextColor: palette.ink,
    activationBkgColor: palette.panel,
    activationBorderColor: palette.soft,
  };
}

function shownTheme(): 'light' | 'dark' {
  return document.documentElement.getAttribute('data-theme') === 'light'
    ? 'light'
    : 'dark';
}

type Drawing =
  | {readonly state: 'drawing'}
  | {readonly state: 'drawn'}
  | {readonly state: 'refused'; readonly problem: string};

/** One Mermaid diagram, drawn in the page; its text is shown when it cannot be. */
export function Diagram({code}: {readonly code: string}): ReactElement {
  const frame = useRef<HTMLDivElement>(null);
  const [theme, setTheme] = useState(shownTheme);
  const [drawing, setDrawing] = useState<Drawing>({state: 'drawing'});

  useEffect(() => {
    const watcher = new MutationObserver(() => {
      setTheme(shownTheme());
    });
    watcher.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    return () => {
      watcher.disconnect();
    };
  }, []);

  useEffect(() => {
    let current = true;
    const refuse = (problem: string): void => {
      if (current) setDrawing({state: 'refused', problem});
    };
    if (code.length > MAX_DIAGRAM_CHARS) {
      refuse('It is too long to draw here.');
      return;
    }
    setDrawing({state: 'drawing'});
    drawn += 1;
    const id = `diagram-${drawn}`;
    import('./diagram_drawing.js')
      .then(async ({drawDiagram}) => {
        const svg = await drawDiagram(id, code, diagramColours(THEME[theme]));
        if (!current || frame.current === null) return;
        frame.current.replaceChildren(
          ...new DOMParser().parseFromString(svg, 'image/svg+xml').childNodes
        );
        const picture = frame.current.querySelector('svg');
        if (picture !== null) {
          // Mermaid measures off the page, where it can come out wrong: the
          // picture is framed again around what was drawn.
          const drawnBox = picture.getBBox();
          picture.setAttribute(
            'viewBox',
            [
              drawnBox.x - DIAGRAM_MARGIN,
              drawnBox.y - DIAGRAM_MARGIN,
              drawnBox.width + 2 * DIAGRAM_MARGIN,
              drawnBox.height + 2 * DIAGRAM_MARGIN,
            ].join(' ')
          );
          picture.style.maxWidth = `${drawnBox.width + 2 * DIAGRAM_MARGIN}px`;
        }
        setDrawing({state: 'drawn'});
      })
      .catch((error: unknown) => {
        document.getElementById(`d${id}`)?.remove();
        refuse(error instanceof Error ? error.message : String(error));
      });
    return () => {
      current = false;
    };
  }, [code, theme]);

  return (
    <figure className="flex min-w-0 flex-col gap-2">
      <div
        ref={frame}
        role="img"
        aria-label="A diagram. Its text is below it."
        tabIndex={0}
        className={
          drawing.state === 'refused'
            ? 'hidden'
            : 'overflow-x-auto rounded-lg bg-card p-3 ring-1 ring-border [&>svg]:mx-auto [&>svg]:h-auto [&>svg]:max-w-full'
        }
      />
      {drawing.state === 'refused' && (
        <p className="text-sm break-words text-muted-foreground">
          This diagram could not be drawn, so it is shown as written.{' '}
          {drawing.problem.split('\n')[0]}
        </p>
      )}
      <details
        className="text-sm text-muted-foreground"
        open={drawing.state === 'refused'}
      >
        <summary className="cursor-pointer py-1 font-semibold">
          The diagram as written
        </summary>
        <pre
          tabIndex={0}
          className="mt-1 overflow-x-auto rounded-lg bg-background p-3 font-mono text-[13px] leading-6 whitespace-pre text-foreground"
        >
          <code>{code}</code>
        </pre>
      </details>
    </figure>
  );
}
