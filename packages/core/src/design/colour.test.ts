import {describe, expect, it} from 'vitest';

import {contrast, parseColour, type Colour} from './colour.js';

function solid(text: string): Colour {
  const colour = parseColour(text);
  if (colour === null) throw new Error(`${text} was not read as a colour.`);
  return colour;
}

function bytes(text: string): readonly number[] {
  const {red, green, blue} = solid(text);
  return [red, green, blue].map(share => Math.round(share * 255));
}

describe('reading a colour', () => {
  it.each([
    ['#fff', [255, 255, 255]],
    ['#1A73E8', [26, 115, 232]],
    ['rgb(26, 115, 232)', [26, 115, 232]],
    ['rgb(26 115 232)', [26, 115, 232]],
    ['rgb(100% 0% 50%)', [255, 0, 128]],
    ['hsl(120, 100%, 25%)', [0, 128, 0]],
    ['hsl(-240deg 100 25)', [0, 128, 0]],
    ['oklch(0.62796 0.25768 29.234)', [255, 0, 0]],
    ['oklch(100% 0 0)', [255, 255, 255]],
  ])('reads %s', (text, expected) => {
    // Act
    const read = bytes(text);

    // Assert
    expect(read).toEqual(expected);
  });

  it.each([
    ['#0008', 136 / 255],
    ['#00000080', 128 / 255],
    ['rgba(0, 0, 0, 0.5)', 0.5],
    ['rgb(0 0 0 / 50%)', 0.5],
    ['oklch(0.5 0.1 200 / 0.25)', 0.25],
  ])('reads how solid %s is', (text, alpha) => {
    // Act
    const read = solid(text);

    // Assert
    expect(read.alpha).toBeCloseTo(alpha, 5);
  });

  it.each([
    'red',
    'transparent',
    '#12345',
    '#ggg',
    'rgb(256, 0, 0)',
    'rgb(-1 0 0)',
    'rgb(10% 20 30)',
    'rgb(1, 2)',
    'rgb(1 2 3 4)',
    'rgb(1, 2, 3 / 0.5)',
    'rgb(1 2 3 / 0.5 / 0.5)',
    'rgb(1 2 3 / 2)',
    'hsl(10, 20, 30)',
    'hsl(10% 20% 30%)',
    'oklch(0.5, 0.1, 20)',
    'oklch(0.5 -0.1 20)',
    'oklch(0.5 40 20)',
    'oklch(50 0.1 20)',
    'color-mix(in srgb, red, blue)',
    'lab(50% 40 59.5)',
    '#fff; color: red',
    '',
  ])('refuses "%s"', text => {
    // Act
    const read = parseColour(text);

    // Assert
    expect(read).toBeNull();
  });

  it('brings a colour no ordinary screen shows into range and says so', () => {
    // Act
    const read = solid('oklch(0.7 0.4 150)');

    // Assert
    expect(read.beyondScreen).toBe(true);
    expect(
      [read.red, read.green, read.blue].every(one => one >= 0 && one <= 1)
    ).toBe(true);
  });

  it('does not call pure red beyond a screen for a rounding in the conversion', () => {
    // Act
    const read = solid('oklch(0.62796 0.25768 29.234)');

    // Assert
    expect(read.beyondScreen).toBe(false);
  });
});

describe('contrast', () => {
  // Published values: WCAG's own extremes, and the two greys that stand either side of 4.5 on white.
  it.each([
    ['#000', '#fff', 21],
    ['#fff', '#fff', 1],
    ['#767676', '#fff', 4.54],
    ['#777777', '#fff', 4.47],
  ])('of %s on %s is %d', (text, ground, expected) => {
    // Act
    const ratio = contrast(solid(text), solid(ground));

    // Assert
    expect(Math.floor(ratio * 100) / 100).toBe(expected);
  });

  it('is the same whichever of the two is the text', () => {
    // Arrange
    const [one, other] = [solid('#1a73e8'), solid('#fef7e0')];

    // Act and assert
    expect(contrast(one, other)).toBe(contrast(other, one));
  });
});
