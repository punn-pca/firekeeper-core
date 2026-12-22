import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';

const publicImages = path.resolve('public/images');
const sourceExtensions = new Set(['.jpg', '.jpeg', '.png']);
const outputRoot = 'assets/optimized-images';

async function collectOptimizedImages(dir = publicImages, assets = []) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await collectOptimizedImages(file, assets);
      continue;
    }
    if (!entry.isFile() || !sourceExtensions.has(path.extname(entry.name).toLowerCase())) continue;
    const { size } = await fs.stat(file);
    if (size < 30 * 1024) continue;
    const relative = path.relative(publicImages, file).split(path.sep).join('/');
    try {
      const bytes = await sharp(file).rotate().webp({ quality: 80, effort: 5, smartSubsample: true }).toBuffer();
      if (bytes.length < size) {
        const cacheKey = createHash('sha256').update(bytes).digest('hex').slice(0, 12);
        assets.push({ from: '/images/' + relative, to: outputRoot + '/' + relative + '.' + cacheKey + '.webp', bytes });
      }
    } catch (error) {
      console.warn(`[images:webp] Skipped ${relative}: ${error.message}`);
    }
  }
  return assets;
}

/**
 * Emit WebP derivatives without changing source files, public originals, or share assets.
 * @returns {import('vite').Plugin}
 */
export function optimizedPublicImagesPlugin() {
  const optimized = new Map();
  return {
    name: 'firekeeper-optimized-public-images',
    apply: 'build',
    enforce: 'pre',
    async buildStart() {
      for (const { from, to, bytes } of await collectOptimizedImages()) {
        optimized.set(from, '/' + to);
        this.emitFile({ type: 'asset', fileName: to, source: bytes });
      }
      console.log(`[images:webp] Emitted ${optimized.size} public image derivatives into build output.`);
    },
    transform(code, id) {
      const modulePath = id.replaceAll('\\', '/');
      if (!/\.[cm]?[jt]sx?$/.test(modulePath) || !modulePath.includes('/src/') || modulePath.includes('/node_modules/')) return;
      const next = code.replace(/(['"`])(\/images\/[^'"`\s?#]+)\1/g, (original, quote, image) => {
        const optimizedImage = optimized.get(image);
        return optimizedImage ? quote + optimizedImage + quote : original;
      });
      if (next !== code) return { code: next, map: null };
    },
  };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const root = path.resolve('dist/optimized-images-preview');
  const assets = await collectOptimizedImages();
  for (const { to, bytes } of assets) {
    const destination = path.join(root, to);
    await fs.mkdir(path.dirname(destination), { recursive: true });
    await fs.writeFile(destination, bytes);
  }
  console.log(`[images:webp] Wrote ${assets.length} standalone derivatives to dist/optimized-images-preview.`);
}
