#!/usr/bin/env node
/**
 * Generates every app icon asset from assets/brand/steeny-mark.png.
 * Replace the source mark and run `npm run icons`, then commit the generated
 * PNGs so local and EAS cloud builds both use the same logo.
 */
const path = require('path');
const Jimp = require('jimp-compact');

const ASSETS = path.join(__dirname, '..', 'assets');
const SOURCE = path.join(ASSETS, 'brand', 'steeny-mark.png');
const BLACK = 0x000000ff;
const TRANSPARENT = 0x00000000;

/** Extracts the bright glyph as a clean white silhouette on transparent. */
function extractGlyph(mark) {
  const out = new Jimp(mark.bitmap.width, mark.bitmap.height, TRANSPARENT);
  mark.scan(0, 0, mark.bitmap.width, mark.bitmap.height, function (x, y) {
    const { r, g, b, a } = Jimp.intToRGBA(this.getPixelColor(x, y));
    const bright = (r + g + b) / 3 > 70;
    if (a > 100 && bright) {
      out.setPixelColor(0xffffffff, x, y);
    } else {
      // White RGB with zero alpha avoids dark fringes when resizing.
      out.setPixelColor(0xffffff00, x, y);
    }
  });
  return out;
}

async function main() {
  const mark = await Jimp.read(SOURCE);

  // Universal app icon (iOS / Android / Expo Go): 1024x1024, opaque black.
  const icon = new Jimp(1024, 1024, BLACK);
  icon.composite(mark.clone().resize(1024, 1024, Jimp.RESIZE_BICUBIC), 0, 0);
  await icon.writeAsync(path.join(ASSETS, 'icon.png'));

  // Android adaptive icon: foreground glyph fits inside the 66% safe zone.
  const foreground = new Jimp(512, 512, TRANSPARENT);
  foreground.composite(mark.clone().resize(512, 512, Jimp.RESIZE_BICUBIC), 0, 0);
  await foreground.writeAsync(path.join(ASSETS, 'android-icon-foreground.png'));

  await new Jimp(512, 512, BLACK).writeAsync(
    path.join(ASSETS, 'android-icon-background.png')
  );

  const monochrome = new Jimp(432, 432, TRANSPARENT);
  monochrome.composite(
    extractGlyph(mark).resize(432, 432, Jimp.RESIZE_BICUBIC),
    0,
    0
  );
  await monochrome.writeAsync(path.join(ASSETS, 'android-icon-monochrome.png'));

  // Splash image: contained on the black splash background at half width.
  const splash = new Jimp(1024, 1024, TRANSPARENT);
  splash.composite(mark.clone().resize(512, 512, Jimp.RESIZE_BICUBIC), 256, 256);
  await splash.writeAsync(path.join(ASSETS, 'splash-icon.png'));

  const favicon = new Jimp(48, 48, BLACK);
  favicon.composite(mark.clone().resize(48, 48, Jimp.RESIZE_BICUBIC), 0, 0);
  await favicon.writeAsync(path.join(ASSETS, 'favicon.png'));

  console.log('Icons generated from', path.relative(process.cwd(), SOURCE));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
