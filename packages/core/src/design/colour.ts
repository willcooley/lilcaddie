/** A colour as red, green and blue in sRGB, each from 0 to 1, and how solid it is. */
export interface Colour {
  readonly red: number;
  readonly green: number;
  readonly blue: number;
  readonly alpha: number;
  /** An ordinary screen cannot show it: the parts above are the nearest it can. */
  readonly beyondScreen: boolean;
}

export const COLOUR_FORMS = '#RRGGBB, rgb(), hsl() or oklch()';

const NUMBER = String.raw`[+-]?(?:\d+(?:\.\d+)?|\.\d+)`;
const HEX = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const CALL = /^(rgba?|hsla?|oklch)\(([^()]*)\)$/i;
const PART = new RegExp(`^(${NUMBER})(%|deg)?$`, 'i');

const FULL_CHANNEL = 255;
const FULL_PERCENT = 100;
const FULL_TURN = 360;
/** What 100% of oklch's chroma stands for in CSS. */
const FULL_CHROMA = 0.4;
/** Past every colour an eye can see: more is a slip of the point. */
const MOST_CHROMA = 1;
/** Rounding in a conversion is not a colour the screen cannot show. */
const ROUNDING = 1e-4;

interface Part {
  readonly value: number;
  readonly unit: '' | '%' | 'deg';
}

function partOf(text: string): Part | null {
  const match = PART.exec(text);
  if (match === null) return null;
  const unit = (match[2] ?? '').toLowerCase();
  return {
    value: Number(match[1]),
    unit: unit === '%' || unit === 'deg' ? unit : '',
  };
}

function within(value: number, most: number): boolean {
  return value >= 0 && value <= most;
}

/** The three parts of a colour function and its alpha, in either of CSS's ways: all commas, or spaces and a slash. */
function argumentsOf(text: string): {
  readonly parts: readonly [Part, Part, Part];
  readonly alpha: number;
} | null {
  const [colour = '', solid, ...more] = text
    .split('/')
    .map(side => side.trim());
  const commas = colour.includes(',');
  if (more.length > 0 || (commas && solid !== undefined)) return null;
  const words = commas
    ? colour.split(',').map(word => word.trim())
    : colour.split(/\s+/);
  if (words.length !== 3 && !(commas && words.length === 4)) return null;
  const [first, second, third, fourth] = [
    ...words,
    ...(solid === undefined ? [] : [solid]),
  ].map(partOf);
  if (first == null || second == null || third == null) return null;
  if (fourth === null) return null;
  const alpha = fourth === undefined ? 1 : shareOf(fourth, 1);
  return alpha === null ? null : {parts: [first, second, third], alpha};
}

/** A number up to `most`, or a percentage of it, as a share from 0 to 1. Null outside that range. */
function shareOf(part: Part, most: number): number | null {
  if (part.unit === 'deg') return null;
  const share = part.value / (part.unit === '%' ? FULL_PERCENT : most);
  return within(share, 1) ? share : null;
}

/** A percentage; CSS's newer way without commas lets the sign go. */
function percentOf(part: Part, commas: boolean): number | null {
  return part.unit === '%' || !commas ? shareOf(part, FULL_PERCENT) : null;
}

function degreesOf(part: Part): number | null {
  if (part.unit === '%') return null;
  return ((part.value % FULL_TURN) + FULL_TURN) % FULL_TURN;
}

function fromHex(text: string): Colour {
  const digits = text.slice(1);
  const pairs =
    (digits.length <= 4 ? digits.replace(/./g, '$&$&') : digits).match(/../g) ??
    [];
  const [red = 0, green = 0, blue = 0, alpha = 1] = pairs.map(
    pair => Number.parseInt(pair, 16) / FULL_CHANNEL
  );
  return {red, green, blue, alpha, beyondScreen: false};
}

function fromHsl(
  hue: number,
  saturation: number,
  lightness: number,
  alpha: number
): Colour {
  const reach = saturation * Math.min(lightness, 1 - lightness);
  const channel = (offset: number): number => {
    const place = (offset + hue / 30) % 12;
    return lightness - reach * Math.max(-1, Math.min(place - 3, 9 - place, 1));
  };
  return {
    red: channel(0),
    green: channel(8),
    blue: channel(4),
    alpha,
    beyondScreen: false,
  };
}

function encoded(linear: number): number {
  return linear <= 0.0031308
    ? linear * 12.92
    : 1.055 * linear ** (1 / 2.4) - 0.055;
}

/** The conversion Björn Ottosson published with Oklab, and CSS Color 4 uses. */
function fromOklch(
  lightness: number,
  chroma: number,
  hue: number,
  alpha: number
): Colour {
  const angle = (hue * Math.PI) / (FULL_TURN / 2);
  const a = chroma * Math.cos(angle);
  const b = chroma * Math.sin(angle);
  const long = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const medium = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const short = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const linear = [
    4.0767416621 * long - 3.3077115913 * medium + 0.2309699292 * short,
    -1.2684380046 * long + 2.6097574011 * medium - 0.3413193965 * short,
    -0.0041960863 * long - 0.7034186147 * medium + 1.707614701 * short,
  ];
  const [red = 0, green = 0, blue = 0] = linear.map(value =>
    encoded(Math.min(1, Math.max(0, value)))
  );
  return {
    red,
    green,
    blue,
    alpha,
    beyondScreen: linear.some(
      value => value < -ROUNDING || value > 1 + ROUNDING
    ),
  };
}

/** Reads a colour in one of the forms a theme may use; null for anything else, a part out of its range included. */
export function parseColour(text: string): Colour | null {
  if (HEX.test(text)) return fromHex(text);
  const call = CALL.exec(text);
  if (call === null) return null;
  const read = argumentsOf(call[2] ?? '');
  if (read === null) return null;
  const {
    parts: [first, second, third],
    alpha,
  } = read;
  const commas = (call[2] ?? '').includes(',');
  const form = (call[1] ?? '').toLowerCase();
  if (form.startsWith('rgb')) {
    // CSS takes numbers or percentages, and not a mixture with commas; one unit for all three is always right.
    if (first.unit !== second.unit || second.unit !== third.unit) return null;
    const [red, green, blue] = [first, second, third].map(part =>
      shareOf(part, FULL_CHANNEL)
    );
    if (red == null || green == null || blue == null) return null;
    return {red, green, blue, alpha, beyondScreen: false};
  }
  if (form.startsWith('hsl')) {
    const hue = degreesOf(first);
    const saturation = percentOf(second, commas);
    const lightness = percentOf(third, commas);
    if (hue === null || saturation === null || lightness === null) return null;
    return fromHsl(hue, saturation, lightness, alpha);
  }
  if (commas) return null;
  const lightness = shareOf(first, 1);
  const hue = degreesOf(third);
  if (lightness === null || hue === null || second.unit === 'deg') return null;
  const chroma =
    second.unit === '%'
      ? (second.value / FULL_PERCENT) * FULL_CHROMA
      : second.value;
  if (!within(chroma, MOST_CHROMA)) return null;
  return fromOklch(lightness, chroma, hue, alpha);
}

function luminance(colour: Colour): number {
  const [red = 0, green = 0, blue = 0] = [
    colour.red,
    colour.green,
    colour.blue,
  ].map(share =>
    share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4
  );
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** The contrast ratio of two solid colours, from 1 to 21, as WCAG 2.2 defines it. */
export function contrast(one: Colour, other: Colour): number {
  const [lighter = 0, darker = 0] = [luminance(one), luminance(other)].sort(
    (a, b) => b - a
  );
  return (lighter + 0.05) / (darker + 0.05);
}
