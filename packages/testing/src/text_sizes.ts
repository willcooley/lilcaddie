import * as fs from 'node:fs';
import * as path from 'node:path';

/** A size of text in a class, or a property that sets one. A colour or a shadow of text is no size. */
const IN_PIXELS_BY_CLASS =
  /(?:(?<![\w-])text-\[(?!color:)|\[(?:font|font-size|--text-[\w-]+):)[^\]\s]*?[\d.]+px[^\]\s]*\]/g;
/** A size of text, a named one, or the length that the named ones are multiples of. The space between letters is no size. */
const IN_PIXELS_BY_STYLE =
  /(?<![\w-])(?:font|font-size|--spacing|--text-(?:(?!--letter-spacing)[\w-])+)\s*:[^;{}]*?[\d.]+px/g;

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
  return [...component.matchAll(IN_PIXELS_BY_CLASS)].map(([size]) => size);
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

/** Each place in a style sheet that sets the size of text in pixels. */
export function stylesInPixels(sheet: string): string[] {
  return [...sheet.matchAll(IN_PIXELS_BY_STYLE)].map(([size]) => size);
}
