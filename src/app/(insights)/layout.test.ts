import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { expect, test, vi } from 'vitest';
import { metadata } from './layout';

// Next's build turns these calls into fonts. Outside it there is nothing to call.
vi.mock('next/font/google', () => ({
  Bricolage_Grotesque: () => ({ variable: '' }),
  Hanken_Grotesk: () => ({ variable: '' }),
}));
vi.mock('next/font/local', () => ({ default: () => ({ variable: '' }) }));

/** The size of an image and every color in it. Reads the one kind our icons are: 8-bit RGBA. */
function readPng(png: Buffer) {
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  // Bit depth, color type, compression, filter and interlace.
  expect([...png.subarray(24, 29)]).toEqual([8, 6, 0, 0, 0]);

  const data: Buffer[] = [];
  for (let offset = 8; offset < png.length; ) {
    const length = png.readUInt32BE(offset);
    if (png.toString('latin1', offset + 4, offset + 8) === 'IDAT') {
      data.push(png.subarray(offset + 8, offset + 8 + length));
    }
    offset += length + 12;
  }

  // Each row starts with the filter that says which neighbors its bytes were stored against.
  const stored = inflateSync(Buffer.concat(data));
  const stride = width * 4;
  const pixels = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = stored[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const at = y * stride + x;
      const left = x >= 4 ? pixels[at - 4] : 0;
      const above = y > 0 ? pixels[at - stride] : 0;
      const corner = x >= 4 && y > 0 ? pixels[at - stride - 4] : 0;
      const nearest = [left, above, corner].reduce((best, value) => {
        const guess = left + above - corner;
        return Math.abs(guess - value) < Math.abs(guess - best) ? value : best;
      });
      const base = [0, left, above, (left + above) >> 1, nearest][filter];
      pixels[at] = stored[y * (stride + 1) + 1 + x] + base;
    }
  }

  const colors = new Set<string>();
  for (let at = 0; at < pixels.length; at += 4) {
    colors.add(pixels.toString('hex', at, at + 4));
  }
  return { width, height, colors };
}

test('a tab names its page and Kangentic Analytics', () => {
  expect(metadata.title).toEqual({
    template: '%s | Kangentic Analytics',
    default: 'Kangentic Analytics',
  });
});

test.each([
  ['favicon-32x32.png', 32],
  ['apple-touch-icon.png', 180],
])('%s is our mark, %i pixels square', (name, size) => {
  const { width, height, colors } = readPng(readFileSync(`public/${name}`));

  expect([width, height]).toEqual([size, size]);
  // The disc and the card, as Mark draws them.
  expect(colors).toContain('c0562fff');
  expect(colors).toContain('e8a33dff');
});

test('favicon.ico holds the same mark', () => {
  expect(
    readFileSync('public/favicon.ico').includes(readFileSync('public/favicon-32x32.png')),
  ).toBe(true);
});
