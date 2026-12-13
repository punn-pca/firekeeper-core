import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const roots = ['public', 'src/assets/images'];
const sourceExtensions = new Set(['.jpg', '.jpeg', '.png']);
const generated = new Map();
let converted = 0;
let originalBytes = 0;
let webpBytes = 0;

async function walk(dir) {
  let entries;
  try { entries = await fs.readdir(dir, { withFileTypes: true }); }
  catch { return; }
  for (const entry of entries) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) { await walk(file); continue; }
    const ext = path.extname(entry.name).toLowerCase();
    if (!sourceExtensions.has(ext)) continue;
    const stat = await fs.stat(file);
    // Keep tiny UI icons and favicons in their existing format.
    if (stat.size < 30 * 1024) continue;
    const output = file.slice(0, -ext.length) + '.webp';
    try {
      await sharp(file, { failOn: 'none' })
        .rotate()
        .webp({ quality: 80, effort: 5, smartSubsample: true })
        .toFile(output);
      const outStat = await fs.stat(output);
      if (outStat.size < stat.size) {
        generated.set(path.basename(file), path.basename(output));
        converted++;
        originalBytes += stat.size;
        webpBytes += outStat.size;
      } else {
        await fs.unlink(output).catch(() => {});
      }
    } catch (error) {
      console.warn(`[images:webp] Skipped ${file}: ${error.message}`);
    }
  }
}

for (const root of roots) await walk(root);

// Rewrite only references to files that were successfully converted and are
// smaller. Keep source originals as fallbacks and for non-web build targets.
const textExtensions = new Set(['.ts', '.tsx', '.js', '.jsx', '.css', '.html', '.json', '.md']);
async function rewrite(dir) {
  let entries;
  try { entries = await fs.readdir(dir, { withFileTypes: true }); }
  catch { return; }
  for (const entry of entries) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) { await rewrite(file); continue; }
    if (!textExtensions.has(path.extname(file).toLowerCase())) continue;
    let content;
    try { content = await fs.readFile(file, 'utf8'); } catch { continue; }
    let next = content;
    for (const [original, webp] of generated) {
      const escaped = original.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      next = next.replace(new RegExp(escaped, 'g'), webp);
    }
    if (next !== content) await fs.writeFile(file, next);
  }
}
await rewrite('src');
await rewrite('index.html');

const saved = originalBytes - webpBytes;
console.log(`[images:webp] Converted ${converted} images; ${(originalBytes / 1024 / 1024).toFixed(2)} MB → ${(webpBytes / 1024 / 1024).toFixed(2)} MB (${(saved / 1024 / 1024).toFixed(2)} MB saved, ${originalBytes ? (saved / originalBytes * 100).toFixed(1) : 0}% smaller).`);
