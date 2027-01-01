import {describe, expect, it} from 'vitest';

import {checkDesign} from './check.js';
import {THEME_HEADER, themeCss, type DesignFormat} from './css.js';

const ONE_LOOK = `---
colors:
  primary: "#1a4b8c"
  surface: "#FFFFFF"
  on-surface: "#1c1b1f"
  link: "{colors.primary}"
typography:
  body-md:
    fontFamily: '"Source Sans 3", sans-serif'
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.50
    letterSpacing: -0.01em
    fontFeature: '"ss01" 1'
    fontVariation: '"wght" 420'
rounded:
  card:
    lg: 12px
spacing:
  gutter: 24px
  columns: 12
motion:
  enter:
    duration: 150ms
    delay: 20ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
---
`;

const TWO_LOOKS = `---
colors:
  brand: "{colors.light.primary}"
  always: "#888888"
  dark:
    primary: "#a8c7fa"
    surface: "#1c1b1f"
    on-surface: "#e6e1e5"
  light:
    primary: "#1a4b8c"
    surface: "#ffffff"
    on-surface: "#1c1b1f"
typography:
  body-md:
    fontSize: 16px
---
`;

function built(text: string, format: DesignFormat): string {
  const {design, problems} = checkDesign(text, format);
  if (design === null || problems.length > 0) {
    throw new Error(problems.map(one => one.message).join('\n'));
  }
  return themeCss(design, format);
}

describe('the CSS of a theme', () => {
  it('has every value as the file writes it, under a name of its own', () => {
    // Act
    const css = built(ONE_LOOK, 'css');

    // Assert
    expect(css).toBe(`${THEME_HEADER}

:root {
  --color-primary: #1a4b8c;
  --color-surface: #FFFFFF;
  --color-on-surface: #1c1b1f;
  --color-link: #1a4b8c;
  --font-body-md: "Source Sans 3", sans-serif;
  --text-body-md: 16px;
  --text-body-md--font-weight: 400;
  --text-body-md--line-height: 1.50;
  --text-body-md--letter-spacing: -0.01em;
  --font-body-md--font-feature-settings: "ss01" 1;
  --font-body-md--font-variation-settings: "wght" 420;
  --transition-duration-enter: 150ms;
  --transition-delay-enter: 20ms;
  --ease-enter: cubic-bezier(0.2, 0, 0, 1);
  --radius-card-lg: 12px;
  --spacing-gutter: 24px;
  --spacing-columns: 12;
}
`);
  });

  it('gives the dark colours to a dark system and to a page that asks, and only those that differ', () => {
    // Act
    const css = built(TWO_LOOKS, 'css');

    // Assert
    expect(css).toBe(`${THEME_HEADER}

:root {
  color-scheme: light;
  --color-brand: #1a4b8c;
  --color-always: #888888;
  --color-primary: #1a4b8c;
  --color-surface: #ffffff;
  --color-on-surface: #1c1b1f;
  --text-body-md: 16px;
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
    color-scheme: dark;
    --color-brand: #a8c7fa;
    --color-primary: #a8c7fa;
    --color-surface: #1c1b1f;
    --color-on-surface: #e6e1e5;
  }
}

:root[data-theme="dark"] {
  color-scheme: dark;
  --color-brand: #a8c7fa;
  --color-primary: #a8c7fa;
  --color-surface: #1c1b1f;
  --color-on-surface: #e6e1e5;
}
`);
  });

  it('puts the values in Tailwind’s theme, and a count beside it', () => {
    // Act
    const css = built(ONE_LOOK, 'tailwind');

    // Assert
    expect(css).toContain('@theme static {\n  --color-primary: #1a4b8c;');
    expect(css).toContain(':root {\n  --spacing-columns: 12;\n}');
    expect(css.match(/--spacing-columns/g)).toHaveLength(1);
  });

  it('keeps Tailwind’s widths beside a spacing of the same name', () => {
    // Act
    const css = built(ONE_LOOK.replace('gutter: 24px', 'sm: 8px'), 'tailwind');

    // Assert
    expect(css).toContain('--spacing-sm: 8px;');
    expect(css).toContain('--max-width-sm: var(--container-sm);');
  });

  it('is the same whichever line ends the file has', () => {
    // Act and assert
    expect(built(TWO_LOOKS.replaceAll('\n', '\r\n'), 'css')).toBe(
      built(TWO_LOOKS, 'css')
    );
  });
});

describe('names', () => {
  it.each([
    [
      'a colour shared by both looks and one in them',
      TWO_LOOKS.replace('always:', 'primary:'),
      'colors.light.primary',
    ],
    [
      'a style and a part of another',
      ONE_LOOK.replace(
        'rounded:',
        '  body-md--line-height:\n    fontSize: 12px\nrounded:'
      ),
      'typography.body-md--line-height.fontSize',
    ],
  ])('refuses %s that are one in CSS', (_, text, about) => {
    // Act
    const {problems} = checkDesign(text);

    // Assert
    expect(problems.map(one => [one.rule, one.about])).toEqual([
      ['design/twice', about],
    ]);
  });

  it.each([
    ['a spacing', ONE_LOOK.replace('gutter:', 'full:'), 'spacing.full'],
    ['a colour', ONE_LOOK.replace('link:', 'base:'), 'colors.base'],
    ['a corner', ONE_LOOK.replace('card:', 't:'), 'rounded.t.lg'],
    ['an easing', ONE_LOOK.replace('enter:', 'linear:'), 'motion.linear'],
    ['a style', ONE_LOOK.replace('body-md:', 'bold:'), 'typography.bold'],
    [
      'a colour with the name of a style',
      ONE_LOOK.replace('link:', 'body-md:'),
      'colors.body-md',
    ],
    [
      'a name with two dashes',
      ONE_LOOK.replace('gutter:', 'big--gutter:'),
      'spacing.big--gutter',
    ],
  ])(
    'refuses %s Tailwind has another use for, and only for Tailwind',
    (_, text, about) => {
      // Act
      const forTailwind = checkDesign(text, 'tailwind').problems;

      // Assert
      expect(forTailwind.map(one => [one.rule, one.about])).toEqual([
        ['design/tailwind', about],
      ]);
      expect(forTailwind[0]?.line).toBeGreaterThan(1);
      expect(checkDesign(text, 'css').pass).toBe(true);
    }
  );
});
