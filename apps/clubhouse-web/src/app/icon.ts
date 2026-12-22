import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';

type Shape =
  | {readonly kind: 'path'; readonly d: string}
  | {
      readonly kind: 'circle';
      readonly cx: number;
      readonly cy: number;
      readonly r: number;
    }
  | {
      readonly kind: 'rect';
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
      readonly rx: number;
    };

// Shapes copied from lucide 1.83.0, under the licence in LICENSE-lucide.txt; a comment gives lucide’s name where it differs.
const ICONS = {
  // folder-kanban
  projects: [
    {
      kind: 'path',
      d: 'M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z',
    },
    {kind: 'path', d: 'M8 10v4'},
    {kind: 'path', d: 'M12 10v2'},
    {kind: 'path', d: 'M16 10v6'},
  ],
  // square-kanban
  board: [
    {kind: 'rect', x: 3, y: 3, width: 18, height: 18, rx: 2},
    {kind: 'path', d: 'M8 7v7'},
    {kind: 'path', d: 'M12 7v4'},
    {kind: 'path', d: 'M16 7v9'},
  ],
  // bell
  needsYou: [
    {kind: 'path', d: 'M10.268 21a2 2 0 0 0 3.464 0'},
    {
      kind: 'path',
      d: 'M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326',
    },
  ],
  search: [
    {kind: 'path', d: 'm21 21-4.34-4.34'},
    {kind: 'circle', cx: 11, cy: 11, r: 8},
  ],
  // bot
  agent: [
    {kind: 'path', d: 'M12 8V4H8'},
    {kind: 'rect', x: 4, y: 8, width: 16, height: 12, rx: 2},
    {kind: 'path', d: 'M2 14h2'},
    {kind: 'path', d: 'M20 14h2'},
    {kind: 'path', d: 'M15 13v2'},
    {kind: 'path', d: 'M9 13v2'},
  ],
  // circle-check
  accepted: [
    {kind: 'circle', cx: 12, cy: 12, r: 10},
    {kind: 'path', d: 'm16 9-5.5 5.5L8 12'},
  ],
  // ticket
  tickets: [
    {
      kind: 'path',
      d: 'M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z',
    },
    {kind: 'path', d: 'M13 5v2'},
    {kind: 'path', d: 'M13 17v2'},
    {kind: 'path', d: 'M13 11v2'},
  ],
  // git-branch
  repositories: [
    {kind: 'path', d: 'M15 6a9 9 0 0 0-9 9V3'},
    {kind: 'circle', cx: 18, cy: 6, r: 3},
    {kind: 'circle', cx: 6, cy: 18, r: 3},
  ],
  // rows-3
  runs: [
    {kind: 'rect', x: 3, y: 3, width: 18, height: 18, rx: 2},
    {kind: 'path', d: 'M21 9H3'},
    {kind: 'path', d: 'M21 15H3'},
  ],
  // users
  people: [
    {kind: 'path', d: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2'},
    {kind: 'path', d: 'M16 3.128a4 4 0 0 1 0 7.744'},
    {kind: 'path', d: 'M22 21v-2a4 4 0 0 0-3-3.87'},
    {kind: 'circle', cx: 9, cy: 7, r: 4},
  ],
  // menu
  pages: [
    {kind: 'path', d: 'M4 5h16'},
    {kind: 'path', d: 'M4 12h16'},
    {kind: 'path', d: 'M4 19h16'},
  ],
  // circle-user
  account: [
    {kind: 'circle', cx: 12, cy: 12, r: 10},
    {kind: 'circle', cx: 12, cy: 10, r: 3},
    {kind: 'path', d: 'M7 20.662V19a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v1.662'},
  ],
  // plus
  add: [
    {kind: 'path', d: 'M5 12h14'},
    {kind: 'path', d: 'M12 5v14'},
  ],
  // ellipsis
  more: [
    {kind: 'circle', cx: 12, cy: 12, r: 1},
    {kind: 'circle', cx: 19, cy: 12, r: 1},
    {kind: 'circle', cx: 5, cy: 12, r: 1},
  ],
  sun: [
    {kind: 'circle', cx: 12, cy: 12, r: 4},
    {kind: 'path', d: 'M12 2v2'},
    {kind: 'path', d: 'M12 20v2'},
    {kind: 'path', d: 'm4.93 4.93 1.41 1.41'},
    {kind: 'path', d: 'm17.66 17.66 1.41 1.41'},
    {kind: 'path', d: 'M2 12h2'},
    {kind: 'path', d: 'M20 12h2'},
    {kind: 'path', d: 'm6.34 17.66-1.41 1.41'},
    {kind: 'path', d: 'm19.07 4.93-1.41 1.41'},
  ],
  moon: [
    {
      kind: 'path',
      d: 'M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401',
    },
  ],
} as const satisfies Readonly<Record<string, readonly Shape[]>>;

export type IconName = keyof typeof ICONS;

@Component({
  selector: 'clubhouse-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: inline-block;
      flex: none;
      width: 1rem;
      height: 1rem;
    }

    svg {
      display: block;
      width: 100%;
      height: 100%;
    }
  `,
  template: `<svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    @for (shape of shapes(); track $index) {
      @switch (shape.kind) {
        @case ('path') {
          <svg:path [attr.d]="shape.d" />
        }
        @case ('circle') {
          <svg:circle
            [attr.cx]="shape.cx"
            [attr.cy]="shape.cy"
            [attr.r]="shape.r"
          />
        }
        @case ('rect') {
          <svg:rect
            [attr.x]="shape.x"
            [attr.y]="shape.y"
            [attr.width]="shape.width"
            [attr.height]="shape.height"
            [attr.rx]="shape.rx"
          />
        }
      }
    }
  </svg>`,
})
export class Icon {
  readonly name = input.required<IconName>();
  protected readonly shapes = computed<readonly Shape[]>(
    () => ICONS[this.name()]
  );
}
