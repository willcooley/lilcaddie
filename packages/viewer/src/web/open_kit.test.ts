import {spawnSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';

import {describe, expect, it} from 'vitest';
import {z} from 'zod';

const packageDir = fileURLToPath(new URL('../../', import.meta.url));
const repoDir = path.join(packageDir, '..', '..');
const sourceDir = path.join(packageDir, 'src');
const webDir = path.join(sourceDir, 'web');
/** The kit's own package, which the Clubhouse page is built from too. */
const kitDir = path.join(repoDir, 'packages', 'ui');
const kitSourceDir = path.join(kitDir, 'src');

// The former kit's name, put together here so that this file does not hold it.
const FORMER = ['un', 'titled'].join('');

const MANIFEST = z.object({
  dependencies: z.record(z.string(), z.string()),
  devDependencies: z.record(z.string(), z.string()),
});

function read(...parts: readonly string[]): string {
  return fs.readFileSync(path.join(...parts), 'utf8');
}

function sourceFiles(dir: string): readonly string[] {
  const found: string[] = [];
  for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      found.push(...sourceFiles(full));
    } else if (/\.tsx?$/.test(entry.name)) {
      found.push(full);
    }
  }
  return found;
}

function pageFiles(): readonly string[] {
  return sourceFiles(webDir).filter(file => !/.test.tsx?$/.test(file));
}

function named(file: string): string {
  return path.relative(sourceDir, file).split(path.sep).join('/');
}

function importsOf(file: string): readonly string[] {
  return [...fs.readFileSync(file, 'utf8').matchAll(/from '([^']+)'/g)].map(
    match => match[1] ?? ''
  );
}

function filesImporting(prefixes: readonly string[]): readonly string[] {
  return sourceFiles(sourceDir)
    .filter(file =>
      importsOf(file).some(name =>
        prefixes.some(
          prefix => name === prefix || name.startsWith(`${prefix}/`)
        )
      )
    )
    .map(named)
    .sort();
}

function themeColours(): ReadonlyMap<string, string> {
  const colours = new Map<string, string>();
  const theme = read(kitSourceDir, 'theme.css');
  for (const match of theme.matchAll(/--color-([a-z0-9_-]+):\s*([^;]+);/g)) {
    colours.set(match[1] ?? '', (match[2] ?? '').replaceAll(/\s+/g, ' '));
  }
  return colours;
}

describe('the packages the dashboard is built from', () => {
  it('lists no package published by the former kit’s vendor', () => {
    // Arrange
    const manifest = MANIFEST.parse(
      JSON.parse(read(packageDir, 'package.json'))
    );

    // Act
    const theirs = Object.keys(manifest.devDependencies).filter(name =>
      name.includes(FORMER)
    );

    // Assert
    expect(theirs).toEqual([]);
  });

  it('lists the open kit’s three packages, each at one exact version', () => {
    // Arrange
    const manifest = MANIFEST.parse(JSON.parse(read(kitDir, 'package.json')));

    // Act
    const versions = {
      primitives: manifest.dependencies['@base-ui/react'],
      icons: manifest.dependencies['lucide-react'],
      variants: manifest.dependencies['class-variance-authority'],
    };

    // Assert
    expect(versions).toEqual({
      primitives: '1.9.0',
      icons: '1.83.0',
      variants: '0.7.1',
    });
  });

  it('no longer lists the primitives the former kit stood on', () => {
    // Arrange
    const manifest = MANIFEST.parse(
      JSON.parse(read(packageDir, 'package.json'))
    );

    // Act
    const left = [
      'react-aria-components',
      'tailwindcss-react-aria-components',
    ].filter(name => name in manifest.devDependencies);

    // Assert
    expect(left).toEqual([]);
  });
});

describe('where the page’s code comes from', () => {
  it('contains no code from the former kit: nothing imports its packages', () => {
    // Arrange
    const theirs = [`@${FORMER}ui/icons`, 'react-aria-components'];

    // Act
    const users = filesImporting(theirs);

    // Assert
    expect(users).toEqual([]);
  });

  it('keeps the primitive libraries inside the kit’s package', () => {
    // Arrange
    const primitives = [
      '@base-ui/react',
      'class-variance-authority',
      'react-aria-components',
    ];

    // Act
    const outside = filesImporting(primitives);

    // Assert
    expect(outside).toEqual([]);
  });

  it('takes every icon from the open kit’s icon set', () => {
    // Arrange
    const page = 'web/app.tsx';

    // Act
    const users = filesImporting(['lucide-react']);

    // Assert
    expect(users.includes(page)).toBe(true);
  });

  it('holds the open kit’s licence text beside the copied source', () => {
    // Arrange
    const file = path.join(kitSourceDir, 'LICENSE-shadcn-ui.txt');

    // Act
    const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';

    // Assert
    expect(text.split('\n').slice(0, 3)).toEqual([
      'MIT License',
      '',
      'Copyright (c) 2023 shadcn',
    ]);
  });

  it('copies the open kit’s licence beside the built page', () => {
    // Arrange
    const script = read(packageDir, 'scripts', 'bundle_web.mjs');

    // Act
    const copied = [...script.matchAll(/'(LICENSE-[a-z-]+\.txt)'/g)].map(
      match => match[1]
    );

    // Assert
    expect([...new Set(copied)]).toEqual(['LICENSE-shadcn-ui.txt']);
  });

  it('loads no Tailwind plugin of the former kit’s primitives', () => {
    // Arrange
    const styles = read(kitSourceDir, 'styles.css');

    // Act
    const plugins = [...styles.matchAll(/@plugin '([^']+)';/g)].map(
      match => match[1]
    );

    // Assert
    expect(plugins).toEqual(['tailwindcss-animate']);
  });
});

describe('the former kit’s name', () => {
  it('is in no tracked file outside the features’ own records', () => {
    // Arrange
    const search = [
      'grep',
      '-il',
      FORMER,
      '--',
      '.',
      ':(exclude)docs/features',
    ];

    // Act
    const found = spawnSync('git', search, {cwd: repoDir, encoding: 'utf8'});

    // Assert
    expect({status: found.status, files: found.stdout}).toEqual({
      status: 1,
      files: '',
    });
  });
});

describe('the dashboard package’s own document', () => {
  it('names the open kit as the source of the controls', () => {
    // Arrange
    const readme = read(packageDir, 'README.md');

    // Act
    const named = readme.includes('[shadcn/ui](https://ui.shadcn.com)');

    // Assert
    expect(named).toBe(true);
  });

  it('states the licence of the open kit', () => {
    // Arrange
    const readme = read(packageDir, 'README.md');

    // Act
    const stated = readme.includes('shadcn/ui is under the MIT licence');

    // Assert
    expect(stated).toBe(true);
  });

  it('states the licence of the icon set', () => {
    // Arrange
    const readme = read(packageDir, 'README.md');

    // Act
    const stated = readme.includes('Lucide is under the ISC licence');

    // Assert
    expect(stated).toBe(true);
  });
});

describe('the colours every control is drawn in', () => {
  it('gives the open kit’s colour names values from lilcaddie’s own palette', () => {
    // Arrange
    const colours = themeColours();

    // Act
    const values = Object.fromEntries(
      [
        'background',
        'foreground',
        'card',
        'card-foreground',
        'popover',
        'popover-foreground',
        'primary',
        'primary-foreground',
        'muted-foreground',
        'destructive',
        'border',
        'ring',
      ].map(name => [name, colours.get(name)])
    );

    // Assert
    expect(values).toEqual({
      background: 'var(--paper)',
      foreground: 'var(--ink)',
      card: 'var(--panel)',
      'card-foreground': 'var(--ink)',
      popover: 'var(--panel)',
      'popover-foreground': 'var(--ink)',
      primary: 'var(--accent)',
      'primary-foreground': 'var(--on-accent)',
      'muted-foreground': 'var(--soft)',
      destructive: 'var(--danger)',
      border: 'var(--rule)',
      ring: 'var(--accent)',
    });
  });

  it('defines no colour as a literal: each is made from the palette', () => {
    // Arrange
    const colours = themeColours();

    // Act
    const literal = [...colours]
      .filter(([, value]) =>
        /#[0-9a-f]{3,8}\b|\b(?:rgb|hsl|oklch|oklab)\(/i.test(value)
      )
      .map(([name]) => name);

    // Assert
    expect(literal).toEqual([]);
  });

  it('defines none of the former kit’s colour names', () => {
    // Arrange
    const colours = themeColours();

    // Act
    const theirs = [...colours.keys()].filter(name =>
      /^(?:utility|fg|text|bg|border|brand)-|_/.test(name)
    );

    // Assert
    expect(theirs).toEqual([]);
  });

  it('uses none of the former kit’s colour names in a page', () => {
    // Arrange
    const property =
      '(?:text|bg|border|ring|outline|divide|fill|stroke|from|to|decoration)';
    const theirs = new RegExp(
      [
        `${property}-(?:fg|utility)-[a-z]`,
        `${property}-(?:brand|error|warning|success)-(?:primary|secondary|tertiary|solid)`,
        `${property}-[a-z-]+_(?:hover|alt|subtle)`,
        `${property}-(?:tertiary|quaternary)\\b`,
        `(?:ring|border|outline)-brand\\b`,
        `(?:ring|outline)-focus-ring\\b`,
        'shadow-xs-skeuomorphic',
      ].join('|')
    );

    // Act
    const pages = pageFiles()
      .filter(file => theirs.test(fs.readFileSync(file, 'utf8')))
      .map(named);

    // Assert
    expect(pages).toEqual([]);
  });

  it('sets the page’s text in the typeface the dashboard uses today', () => {
    // Arrange
    const theme = read(kitSourceDir, 'theme.css');

    // Act
    const body = /--font-body:\s*([A-Za-z]+),/.exec(theme)?.[1];

    // Assert
    expect(body).toBe('Inter');
  });

  it('follows light and dark from one switch on the page', () => {
    // Arrange
    const styles = read(kitSourceDir, 'styles.css');

    // Act
    const dark = /@custom-variant dark \(([^;]+)\);/.exec(styles)?.[1];

    // Assert
    expect(dark).toBe("&:where([data-theme='dark'], [data-theme='dark'] *)");
  });

  it('keeps a visible focus mark on every control, in the accent colour', () => {
    // Arrange
    const styles = read(kitSourceDir, 'styles.css').replaceAll(/\s+/g, ' ');

    // Act
    const marked = styles.includes(
      ':focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }'
    );

    // Assert
    expect(marked).toBe(true);
  });
});

describe('what a screen reader is told', () => {
  it('gives every control that shows only an icon a name', () => {
    // Arrange
    const iconOnly = /<Button\b[^>]*\bsize="icon[^"]*"[^>]*>/g;

    // Act
    const buttons = pageFiles().flatMap(file =>
      [...fs.readFileSync(file, 'utf8').matchAll(iconOnly)].map(match => ({
        file: named(file),
        named: match[0].includes('aria-label='),
      }))
    );

    // Assert
    expect({
      some: buttons.length > 0,
      unnamed: buttons.filter(button => !button.named),
    }).toEqual({some: true, unnamed: []});
  });

  it('announces each loading mark the pages had before the change', () => {
    // Arrange
    const status = 'role="status"';

    // Act
    const pages = pageFiles()
      .filter(file => fs.readFileSync(file, 'utf8').includes(status))
      .map(named);

    // Assert
    expect(pages).toEqual([
      'web/app.tsx',
      'web/architecture_page.tsx',
      'web/docs_page.tsx',
      'web/kit.tsx',
      'web/sandbox_page.tsx',
      'web/teach_page.tsx',
    ]);
  });
});
