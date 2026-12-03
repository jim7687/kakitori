import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const file = (path: string): Buffer => readFileSync(new URL(`../../${path}`, import.meta.url));

/** Width, height and whether the picture has an alpha channel, from the header of a PNG. */
function png(path: string): { width: number; height: number; alpha: boolean } {
  const data = file(path);
  expect(data.subarray(1, 4).toString('latin1'), path).toBe('PNG');
  // IHDR: width and height at 16 and 20; colour type at 25 (4 and 6 have alpha).
  return { width: data.readUInt32BE(16), height: data.readUInt32BE(20), alpha: [4, 6].includes(data[25]!) };
}

describe('the icons of the app', () => {
  const manifest = JSON.parse(file('public/manifest.webmanifest').toString('utf8')) as {
    icons: { src: string; sizes: string; purpose: string }[];
  };

  test('each icon the manifest names has the size it is said to have, and no see-through parts', () => {
    expect(manifest.icons.map((icon) => icon.purpose).sort()).toEqual(['any', 'any', 'maskable']);
    for (const icon of manifest.icons) {
      const [width, height] = icon.sizes.split('x').map(Number);
      // A launcher puts its own colour behind a see-through icon; ours brings its white with it.
      expect(png(`public/${icon.src}`), icon.src).toEqual({ width, height, alpha: false });
    }
  });

  test('the Home Screen icon for iOS is 180 pixels and opaque (iOS paints see-through parts black)', () => {
    expect(png('public/apple-touch-icon.png')).toEqual({ width: 180, height: 180, alpha: false });
  });

  test('the tab icon is the mark alone, and its vector form is the drawing every icon is made from', () => {
    expect(png('public/favicon.png')).toEqual({ width: 96, height: 96, alpha: true });
    // tools/build-icons.mjs copies the drawing; if this fails, the drawing changed and the tool was not run.
    expect(file('public/favicon.svg').equals(file('src/assets/img/mark.svg'))).toBe(true);
    const page = file('index.html').toString('utf8');
    expect(page).toContain('href="./favicon.svg"');
    expect(page).toContain('href="./apple-touch-icon.png"');
  });

  test('the drawing is a drawing: shapes, with no picture inside it', () => {
    const drawing = file('src/assets/img/mark.svg').toString('utf8');
    expect(drawing).toMatch(/^<svg [^>]*viewBox="0 0 20480 20480"/);
    expect(drawing).not.toMatch(/<image|data:image|href=/);
    expect(drawing.match(/<circle /g)).toHaveLength(2);
    expect(drawing.match(/<path /g)).toHaveLength(1);
  });
});
