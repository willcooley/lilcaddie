import * as fs from 'node:fs';
import * as path from 'node:path';

const PIXELS = /[\d.]px/;
/** Where a class starts that sets a size of text, or a property that sets one. A colour or a shadow of text is no size. */
const SIZE_BY_CLASS =
  /(?<![\w-])text-\[(?!color:)|\[(?:font|font-size|--text-[\w-]+):/;
/** Where a style starts that sets a size of text, a named one, or the length that the named ones are multiples of. The space between letters is no size. */
const SIZE_BY_STYLE =
  /(?<![\w-])(?:font|font-size|--spacing|--text-(?:(?!--letter-spacing)[\w-])+)\s*:/g;

/** The components in a folder and in those below it, by their paths from there, without their tests. */
export function componentsIn(folder: string): string[] {
  return fs
    .readdirSync(folder, {recursive: true, encoding: 'utf8'})
    .map(file => file.replaceAll('\\', '/'))
    .filter(file => file.endsWith('.tsx') && !file.endsWith('.test.tsx'))
    .sort();
}

/** Each class in the text of a component that sets the size of text in pixels. */
export function pixelSizesIn(component: string): string[] {
  return component
    .split(/(?<=\])|\s/)
    .filter(piece => piece.endsWith(']'))
    .flatMap(piece => {
      const start = SIZE_BY_CLASS.exec(piece);
      if (start === null) return [];
      const value = piece.slice(start.index + start[0].length);
      return PIXELS.test(value) ? [piece.slice(start.index)] : [];
    });
}

/** Each class of these components that sets the size of text in pixels, with its file. */
export function classesInPixels(
  folder: string,
  components: readonly string[]
): string[] {
  return components.flatMap(file =>
    pixelSizesIn(fs.readFileSync(path.join(folder, file), 'utf8')).map(
      size => `${file}: ${size}`
    )
  );
}

function sizesInDeclaration(declaration: string): string[] {
  const sizes: string[] = [];
  let end = 0;
  for (const start of declaration.matchAll(SIZE_BY_STYLE)) {
    if (start.index < end) continue;
    const from = start.index + start[0].length;
    const pixels = PIXELS.exec(declaration.slice(from));
    if (pixels === null) break;
    end = from + pixels.index + pixels[0].length;
    sizes.push(declaration.slice(start.index, end));
  }
  return sizes;
}

/** Each place in a style sheet that sets the size of text in pixels. */
export function stylesInPixels(sheet: string): string[] {
  return sheet.split(/[;{}]/).flatMap(sizesInDeclaration);
}
