// Looks inside an image file, so a gate can tell a real screenshot from a
// file that merely has an image's name. Reads PNG fully (size, and whether
// every pixel is the same colour) and JPEG, GIF and WebP by their headers.
// No package: PNG is a zlib stream, and Node has zlib.
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as zlib from 'node:zlib';

/** Files larger than this are refused, not read into memory. */
const MAX_IMAGE_BYTES = 64 * 1024 * 1024;
/** Images with more pixels than this are measured but not decoded. */
const MAX_DECODED_PIXELS = 40_000_000;

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
/** Samples per pixel for each PNG colour type. */
const PNG_CHANNELS = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4};

function paeth(left, up, upLeft) {
  const estimate = left + up - upLeft;
  const dLeft = Math.abs(estimate - left);
  const dUp = Math.abs(estimate - up);
  const dUpLeft = Math.abs(estimate - upLeft);
  if (dLeft <= dUp && dLeft <= dUpLeft) return left;
  return dUp <= dUpLeft ? up : upLeft;
}

/**
 * Whether every pixel of a decoded PNG is the same. Undoes the per-row
 * filters, then compares each pixel with the first.
 */
function pngIsBlank(data, width, height, bytesPerPixel) {
  const stride = width * bytesPerPixel;
  if (data.length < (stride + 1) * height) return null;
  let previous = Buffer.alloc(stride);
  let first = null;
  for (let row = 0; row < height; row++) {
    const start = row * (stride + 1);
    const filter = data[start];
    const line = Buffer.from(data.subarray(start + 1, start + 1 + stride));
    for (let i = 0; i < stride; i++) {
      const left = i >= bytesPerPixel ? line[i - bytesPerPixel] : 0;
      const up = previous[i];
      const upLeft = i >= bytesPerPixel ? previous[i - bytesPerPixel] : 0;
      let add = 0;
      if (filter === 1) add = left;
      else if (filter === 2) add = up;
      else if (filter === 3) add = (left + up) >> 1;
      else if (filter === 4) add = paeth(left, up, upLeft);
      else if (filter !== 0) return null;
      line[i] = (line[i] + add) & 255;
    }
    first ??= line.subarray(0, bytesPerPixel);
    for (let i = 0; i < stride; i++) {
      if (line[i] !== first[i % bytesPerPixel]) return false;
    }
    previous = line;
  }
  return true;
}

function readPng(bytes) {
  let offset = PNG_SIGNATURE.length;
  let header = null;
  const data = [];
  while (offset + 8 <= bytes.length) {
    const length = bytes.readUInt32BE(offset);
    const type = bytes.toString('latin1', offset + 4, offset + 8);
    const body = bytes.subarray(offset + 8, offset + 8 + length);
    if (body.length < length) return null;
    if (type === 'IHDR' && length >= 13) {
      header = {
        width: body.readUInt32BE(0),
        height: body.readUInt32BE(4),
        depth: body[8],
        colour: body[9],
        interlace: body[12],
      };
    } else if (type === 'IDAT') {
      data.push(body);
    } else if (type === 'IEND') {
      break;
    }
    offset += 12 + length;
  }
  if (header === null || data.length === 0) return null;
  const {width, height} = header;
  const channels = PNG_CHANNELS[header.colour];
  // Blankness is only judged for the layouts browsers and tools write:
  // 8 bits per sample, not interlaced. Others are measured and accepted.
  let blank = null;
  if (
    header.depth === 8 &&
    header.interlace === 0 &&
    channels !== undefined &&
    width * height <= MAX_DECODED_PIXELS
  ) {
    try {
      blank = pngIsBlank(
        // Never inflate more than the image's own size says it holds.
        zlib.inflateSync(Buffer.concat(data), {
          maxOutputLength: (width * channels + 1) * height,
        }),
        width,
        height,
        channels
      );
    } catch {
      return null;
    }
  }
  return {type: 'png', width, height, blank};
}

function readJpeg(bytes) {
  let offset = 2;
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    const marker = bytes[offset + 1];
    const length = bytes.readUInt16BE(offset + 2);
    // SOF0..SOF15 hold the size, except DHT, JPG and DAC which share the range.
    if (
      marker >= 0xc0 &&
      marker <= 0xcf &&
      ![0xc4, 0xc8, 0xcc].includes(marker)
    ) {
      return {
        type: 'jpeg',
        height: bytes.readUInt16BE(offset + 5),
        width: bytes.readUInt16BE(offset + 7),
        blank: null,
      };
    }
    offset += 2 + length;
  }
  return null;
}

function readOther(bytes) {
  const magic = bytes.toString('latin1', 0, 12);
  if (magic.startsWith('GIF87a') || magic.startsWith('GIF89a')) {
    return {
      type: 'gif',
      width: bytes.readUInt16LE(6),
      height: bytes.readUInt16LE(8),
      blank: null,
    };
  }
  if (magic.startsWith('RIFF') && magic.slice(8, 12) === 'WEBP') {
    return {type: 'webp', width: null, height: null, blank: null};
  }
  return null;
}

/**
 * What an image file really holds.
 *
 * `blank` is true when every pixel is the same colour, false when not, and
 * null when that could not be judged for this kind of file.
 *
 * @returns {{ok: true, type: string, width: number | null,
 *     height: number | null, blank: boolean | null, sha256: string}
 *     | {ok: false, reason: string}}
 */
export function inspectImage(file) {
  const size = fs.statSync(file).size;
  if (size === 0) return {ok: false, reason: 'is empty'};
  if (size > MAX_IMAGE_BYTES) return {ok: false, reason: 'is too large'};
  const bytes = fs.readFileSync(file);
  let image = null;
  if (bytes.subarray(0, 8).equals(PNG_SIGNATURE)) image = readPng(bytes);
  else if (bytes[0] === 0xff && bytes[1] === 0xd8) image = readJpeg(bytes);
  else if (bytes.length >= 12) image = readOther(bytes);
  if (image === null) {
    return {ok: false, reason: 'is not a readable PNG, JPEG, GIF or WebP'};
  }
  return {
    ok: true,
    ...image,
    sha256: crypto.createHash('sha256').update(bytes).digest('hex'),
  };
}
