// Renders public/social-card.png, the 1200×630 link preview image, from vector sources in this repo:
// the site's brand hexagon and colors, Atkinson Hyperlegible Next from node_modules, and Reshiki's paclitaxel
// drawing (public/evidence/reshiki/complex.svg), placed whole and unaltered.
// Run with `node scripts/social-card.mjs [output.png]`. It uses sharp, which Astro already installs; nothing new.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const output = process.argv[2] ?? join(root, 'public/social-card.png');

// librsvg finds fonts through fontconfig, so point it at the site's own font files before sharp loads.
const fontDir = join(root, 'node_modules/@fontsource-variable/atkinson-hyperlegible-next/files');
const scratch = mkdtempSync(join(tmpdir(), 'social-card-'));
writeFileSync(join(scratch, 'fonts.conf'), `<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "fonts.dtd">
<fontconfig><dir>${fontDir}</dir><cachedir>${join(scratch, 'cache')}</cachedir></fontconfig>`);
process.env.FONTCONFIG_FILE = join(scratch, 'fonts.conf');
const { default: sharp } = await import('sharp');

// Site colors, from src/styles/global.css (light theme).
const page = '#f7f7f2';
const ink = '#17181c';
const muted = '#555962';
const line = '#dfe1d9';
const accent = '#b5472b';
const accentTint = '#efd7d0'; // accent at 22% over white

const W = 1200;
const H = 630;
const font = `font-family="Atkinson Hyperlegible Next"`;
const hexagon = 'M16 3l11 6.5v13L16 29 5 22.5v-13z'; // the brand mark in Layout.astro and favicon.svg

// The drawing keeps its own viewBox and white background; only its placement is set here.
const drawingSource = readFileSync(join(root, 'public/evidence/reshiki/complex.svg'), 'utf8');
const [, , vbW, vbH] = drawingSource.match(/viewBox="([^"]+)"/)[1].split(/\s+/).map(Number);
const drawingW = 616;
const drawingH = Math.round((drawingW * vbH) / vbW);
const pad = 26;
const cardW = drawingW + pad * 2;
const cardH = drawingH + pad * 2;
const cardX = W - 58 - cardW;
const cardY = Math.round((H - cardH) / 2) - 4;
const drawing = drawingSource.replace(/^<svg\b/, `<svg x="${cardX + pad}" y="${cardY + pad}" width="${drawingW}" height="${drawingH}"`);

const left = 76;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="${page}"/>

  <g transform="translate(${left} 58)">
    <path d="${hexagon}" transform="scale(1.5)" fill="none" stroke="${accent}" stroke-width="3" stroke-linejoin="round"/>
    <text x="64" y="33" ${font} font-size="27" font-weight="700" fill="${accent}">atlas.reshiki.com</text>
  </g>

  <g ${font} font-weight="800" font-size="82" fill="${ink}" letter-spacing="-1.5">
    <text x="${left - 4}" y="210">Chemical</text>
    <text x="${left - 4}" y="298">Drawing</text>
    <text x="${left - 4}" y="386">Atlas</text>
  </g>
  <rect x="${left}" y="420" width="64" height="7" rx="3.5" fill="${accent}"/>
  <g ${font} font-weight="500" font-size="31" fill="${muted}">
    <text x="${left}" y="478">Chemical drawing tools,</text>
    <text x="${left}" y="518">compared with ChemDraw</text>
  </g>

  <rect x="${cardX + 14}" y="${cardY + 14}" width="${cardW}" height="${cardH}" rx="16" fill="${accentTint}"/>
  <rect x="${cardX + 0.5}" y="${cardY + 0.5}" width="${cardW - 1}" height="${cardH - 1}" rx="16" fill="#ffffff" stroke="${line}"/>
  ${drawing}
</svg>`;

if (process.env.SOCIAL_CARD_SVG) writeFileSync(process.env.SOCIAL_CARD_SVG, svg);
await sharp(Buffer.from(svg)).png({ compressionLevel: 9, palette: true, colours: 128 }).toFile(output);
rmSync(scratch, { recursive: true, force: true });
console.log(`Wrote ${output}`);
