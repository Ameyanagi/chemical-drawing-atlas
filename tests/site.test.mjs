import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';

const root = path.resolve('dist');
const { tools, features } = JSON.parse(await fs.readFile(path.join(root, 'data/tools.json'), 'utf8'));

async function walk(dir) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const nested = await Promise.all(entries.map((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  }));
  return nested.flat();
}

test('Every tool has a page that cites its sources', async () => {
  for (const tool of tools) {
    const page = await fs.readFile(path.join(root, 'tools', tool.slug, 'index.html'), 'utf8');
    assert(page.includes(tool.name.replaceAll('&', '&amp;')), tool.name);
    for (const feature of features) {
      const source = tool.features[feature.id]?.source;
      if (source?.startsWith('http')) assert(page.includes(source.replaceAll('&', '&amp;')) || page.includes(source), `${tool.name}: ${source}`);
    }
  }
});

let baseCache;
async function siteBase() {
  if (!baseCache) {
    baseCache = (async () => {
      const home = await fs.readFile(path.join(root, 'index.html'), 'utf8');
      const canonical = new URL(home.match(/rel="canonical" href="([^"]+)"/)?.[1] ?? '');
      return canonical.pathname.endsWith('/') ? canonical.pathname : `${canonical.pathname}/`;
    })();
  }
  return baseCache;
}

test('Shared links expose a large image in the static Open Graph and X card tags', async () => {
  const png = await fs.readFile(path.join(root, 'social-card.png'));
  assert(png.length < 5_000_000, 'Keep the preview image below 5 MB');
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(png.readUInt32BE(8), 13);
  assert.equal(png.toString('ascii', 12, 16), 'IHDR');
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
  assert(png.includes('IDAT'), 'Missing preview PNG image data');
  assert.equal(png.subarray(-12).toString('hex'), '0000000049454e44ae426082', 'Missing PNG end chunk');
  const version = createHash('sha256').update(png).digest('hex').slice(0, 10);
  const image = `${await siteBase()}social-card.png?v=${version}`;
  for (const page of (await walk(root)).filter((name) => name.endsWith('.html'))) {
    const html = await fs.readFile(page, 'utf8');
    const head = html.match(/<head>(.*?)<\/head>/s)?.[1]
      .replace(/<!--.*?-->|<(script|noscript|style|template)\b[^>]*>.*?<\/\1>/gs, '');
    assert(head, `${page} lacks a static head`);
    const canonical = head.match(/rel="canonical" href="([^"]+)"/)?.[1];
    assert(canonical, `${page} lacks a canonical URL`);
    const tags = {};
    for (const [, og, twitter, value] of head.matchAll(/<meta (?:property="(og:[^"]+)"|name="(twitter:[^"]+)") content="([^"]*)"/g)) {
      const key = og ?? twitter;
      assert(!Object.hasOwn(tags, key), `${page} repeats ${key}`);
      tags[key] = value;
    }
    assert.equal(tags['og:title'], head.match(/<title>(.*?)<\/title>/s)?.[1], page);
    assert.equal(tags['og:description'], head.match(/name="description" content="([^"]*)"/)?.[1], page);
    assert.equal(tags['og:url'], canonical, page);
    assert.equal(tags['og:image'], new URL(image, canonical).href, page);
    assert.equal(tags['og:image:type'], 'image/png', page);
    assert.equal(tags['og:image:width'], '1200', page);
    assert.equal(tags['og:image:height'], '630', page);
    assert.equal(tags['twitter:card'], 'summary_large_image', page);
    for (const key of ['title', 'description', 'image', 'image:alt']) {
      assert(tags[`og:${key}`]?.trim(), `${page} lacks og:${key}`);
      assert.equal(tags[`twitter:${key}`], tags[`og:${key}`], page);
    }
  }
});

let compareCache;
async function loadCompareOutput() {
  if (!compareCache) {
    compareCache = (async () => {
      const base = await siteBase();
      const compare = await fs.readFile(path.join(root, 'compare/index.html'), 'utf8');
      const fragmentBase = compare.match(/data-fragment-base="([^"]+)"/)?.[1];
      assert(fragmentBase, 'Comparison table lacks data-fragment-base');
      assert(fragmentBase.startsWith(base), `Fragment base escapes project base: ${fragmentBase}`);
      const relDir = fragmentBase.slice(base.length);
      const hashes = new Map();
      for (const match of compare.matchAll(/<input\b[^>]*type="checkbox"[^>]*value="([^"]+)"[^>]*data-hash="([0-9a-f]{10})"/g)) {
        hashes.set(match[1], match[2]);
      }
      const compared = tools.filter((item) => item.tier !== 'related');
      assert.deepEqual([...hashes.keys()].sort(), compared.map((item) => item.slug).sort(), 'Every compared tool has a fragment hash');
      const fragments = new Map();
      for (const tool of compared) {
        const hash = hashes.get(tool.slug);
        const file = path.join(root, relDir, `${tool.slug}.${hash}.json`);
        const raw = await fs.readFile(file, 'utf8');
        assert.equal(createHash('sha256').update(raw).digest('hex').slice(0, 10), hash, `Fragment hash mismatch: ${tool.slug}`);
        const data = JSON.parse(raw);
        const html = [data.header, ...data.cells].join('\n');
        fragments.set(tool.slug, { hash, file, raw, data, html });
      }
      const starting = new Set([...compare.matchAll(/thead[\s\S]*?<\/thead>/g)][0][0].matchAll(/data-tool="([^"]+)"/g).map((m) => m[1]));
      return { base, fragmentBase, compare, fragments, starting };
    })();
  }
  return compareCache;
}

test('Each mark leads to its proof, and each screenshot to the manual', async () => {
  const decode = (text) => text.replaceAll('&#38;', '&').replaceAll('&amp;', '&');
  const read = async (...parts) => decode(await fs.readFile(path.join(root, ...parts), 'utf8'));
  const { compare: rawCompare, fragments, starting } = await loadCompareOutput();
  const compare = decode(rawCompare);
  assert(compare.includes('data-zoom='), 'Comparison table has nothing to enlarge');
  for (const label of ['Runs on', 'Price', 'License', 'Relies on', 'GitHub', 'Renderer', 'Main language', 'Other languages', 'Interface framework', 'Third-party licenses', 'Name to structure', 'Structure to name', 'Download size', 'Installed size', 'Memory at idle', 'Memory with paclitaxel']) assert(compare.includes(`>${label}</th>`), `Table lacks ${label}`);
  const compared = tools.filter((item) => item.tier !== 'related');
  const partial = compared.flatMap((tool) => Object.values(tool.features)).filter((value) => value.status === 'partial');
  assert(partial.every((value) => value.note), 'A partly mark has no reason');
  const allFragmentsHtml = [...fragments.values()].map((entry) => decode(entry.html)).join('\n');
  assert.equal(allFragmentsHtml.split('class="mark-reason"').length - 1, partial.length, 'Every partly mark shows its reason');
  const startingPartial = compared.filter((tool) => starting.has(tool.slug)).flatMap((tool) => Object.values(tool.features)).filter((value) => value.status === 'partial');
  assert.equal(compare.split('class="mark-reason"').length - 1, startingPartial.length, 'Every starting partly mark shows its reason inline');
  const handsOnShots = compared.flatMap((tool) => Object.values(tool.features)).filter((value) => value.shot && ['tested', 'ui'].includes(value.evidence));
  assert.equal(allFragmentsHtml.split('class="mark-thumb"').length - 1, handsOnShots.length, 'Every hands-on screenshot sits in the table fragments');
  const startingShots = compared.filter((tool) => starting.has(tool.slug)).flatMap((tool) => Object.values(tool.features)).filter((value) => value.shot && ['tested', 'ui'].includes(value.evidence));
  assert.equal(compare.split('class="mark-thumb"').length - 1, startingShots.length, 'Every starting hands-on screenshot sits inline');
  for (const tool of compared) {
    const columnHtml = decode(fragments.get(tool.slug).html);
    for (const [id, value] of Object.entries(tool.features)) {
      const source = value.source?.startsWith('http') ? value.source : null;
      const handsOn = value.shot && ['tested', 'ui'].includes(value.evidence);
      if (handsOn) assert(columnHtml.includes(`shots/${tool.slug}/${id}/`), `${tool.name} ${id}: no screenshot link`);
      else if (source && value.status !== 'unknown') assert(columnHtml.includes(source), `${tool.name} ${id}: no manual link`);
      if (!value.shot) continue;
      const shot = await read('shots', tool.slug, id, 'index.html');
      if (source) assert(shot.includes(source), `${tool.name} ${id}: screenshot lacks manual link`);
    }
  }
});

test('Internal links and assets resolve under the project base path', async () => {
  const base = await siteBase();
  for (const file of (await walk(root)).filter((name) => name.endsWith('.html'))) {
    const html = await fs.readFile(file, 'utf8');
    assert.equal((html.match(/<h1(?:\s|>)/g) ?? []).length, 1, `Expected one h1: ${file}`);
    for (const [, link] of html.matchAll(/(?:href|src)="([^"#]+)"/g)) {
      if (!link.startsWith('/') || link.startsWith('//')) continue;
      const pathname = decodeURIComponent(new URL(link, 'https://local.test').pathname);
      assert(pathname.startsWith(base), `Link escapes project base: ${link} in ${file}`);
      const target = path.join(root, pathname.slice(base.length));
      const stat = await fs.stat(target).catch(() => null);
      assert(stat, `Missing internal target: ${link} in ${file}`);
      if (stat.isDirectory()) await fs.access(path.join(target, 'index.html'));
    }
  }
});

test('Main canvas screenshots are in the table, and ChemDraw has none', async () => {
  const { compare, fragments, starting } = await loadCompareOutput();
  const withCanvas = tools.filter((tool) => tool.tier !== 'related' && tool.hands?.canvas);
  assert(withCanvas.length > 0);
  for (const tool of withCanvas) {
    const expected = `alt="${tool.name.replaceAll('&', '&#38;')} main canvas`;
    assert(fragments.get(tool.slug).html.includes(expected), `${tool.name} fragment`);
    if (starting.has(tool.slug)) assert(compare.includes(expected), `${tool.name} inline`);
  }
  assert.equal(tools.find((tool) => tool.slug === 'chemdraw').hands.canvas, null);
  for (const file of ['canvas.webp', 'canvas-light.webp', 'canvas-dark.webp']) await assert.rejects(fs.access(path.join(root, 'evidence/chemdraw', file)));
});

test('Every SVG specimen scales in the gallery and enlarged view', async () => {
  for (const tool of tools) {
    for (const { image } of tool.hands?.captures ?? []) {
      if (!image?.endsWith('.svg')) continue;
      const svg = await fs.readFile(path.join(root, image), 'utf8');
      const tag = svg.match(/<svg\b[^>]*>/)?.[0] ?? '';
      const box = tag.match(/\bviewBox="([^"]+)"/)?.[1].trim().split(/[\s,]+/).map(Number);
      assert(box?.length === 4 && box.every(Number.isFinite) && box[2] > 0 && box[3] > 0, image);
      assert.doesNotMatch(tag, /\s(?:width|height)\s*=/, image);
    }
  }
});

test('Related tools keep drawings outside the feature comparison', () => {
  const related = tools.filter((tool) => tool.tier === 'related');
  assert(related.some((tool) => tool.hands?.captures.some((capture) => capture.image)));
  for (const tool of related) assert.deepEqual(tool.features, {}, tool.name);
});

test('The homepage links to every profile and only compared tools appear in the picker', async () => {
  const home = await fs.readFile(path.join(root, 'index.html'), 'utf8');
  const compare = await fs.readFile(path.join(root, 'compare/index.html'), 'utf8');
  const linked = new Set(Array.from(home.matchAll(/href="[^"]*\/tools\/([^/"]+)\/"/g), (match) => match[1]));
  const picker = Array.from(compare.matchAll(/<input type="checkbox" value="([^"]+)"/g), (match) => match[1]);
  assert.deepEqual(picker.sort(), tools.filter((tool) => tool.tier !== 'related').map((tool) => tool.slug).sort());
  const watchlist = JSON.parse(await fs.readFile('src/data/watchlist.json', 'utf8'));
  const pending = new Set(watchlist.map((item) => item.url));
  for (const tool of tools) {
    assert(linked.has(tool.slug), tool.name);
    assert(!pending.has(tool.website) && !pending.has(tool.repo), tool.name);
    if (tool.tier !== 'related') continue;
    const page = await fs.readFile(path.join(root, 'tools', tool.slug, 'index.html'), 'utf8');
    assert(page.includes('kept out of the feature comparison'), tool.name);
    assert(!page.includes(`0 of ${features.length} checklist features`), tool.name);
  }
});

test('The December editor survey links all 43 results to their published profiles', async () => {
  const survey = await fs.readFile('evidence/editor-survey-2026-12-31.csv', 'utf8');
  const entries = Array.from(survey.matchAll(/,(p\d+),([a-z]+),https:\/\/atlas\.reshiki\.com\/tools\/([a-z0-9-]+)\/\r?$/gm));
  assert.equal(new Set(entries.map(([, id]) => id)).size, 43);
  for (const [, id, tier, slug] of entries) {
    const tool = tools.find((entry) => entry.id === id);
    assert.equal(tool?.slug, slug, id);
    assert.equal(tool.tier, tier, slug);
    if (tier !== 'related') assert(Object.keys(tool.features).length > 0, slug);
  }
});

test('Survey drawings retain format failures and stereo warnings alongside identity checks', () => {
  const bySlug = new Map(tools.map((tool) => [tool.slug, tool]));
  const studio = bySlug.get('chemstudio-workbench');
  assert.equal(studio.features['mol-v3000'].status, 'partial');
  assert.match(studio.hands.captures.find((item) => item.fixture === 'simple').note, /V2000/);
  for (const capture of studio.hands.captures.filter((item) => item.fixture !== 'simple')) {
    assert.equal(capture.structure, 'stereo');
    assert.match(capture.note, /mixture \(AND\)/);
  }
  const preset = bySlug.get('skeletal-studio').hands.captures.find((capture) => capture.fixture === 'simple');
  assert(preset.image && preset.result === 'failed' && preset.structure === null);
  const hexa = bySlug.get('hexadraw');
  assert.equal(hexa.features['svg-export'].status, 'partial');
  for (const capture of hexa.hands.captures.filter((item) => item.fixture !== 'threed')) {
    assert.match(capture.image, /\.png$/);
  }
  const tsdraw = bySlug.get('tsdraw');
  assert.equal(tsdraw.hands.testedVersion, '0.34');
  assert.deepEqual(tsdraw.hands.captures.map((item) => item.structure), ['match', 'match', null]);
  for (const slug of ['bime', 'chemica', 'chemeditor-quangtran']) {
    const query = bySlug.get(slug).features.smarts;
    assert.equal(query.status, 'partial', slug);
    assert.equal(query.evidence, 'tested', slug);
  }
  const chemica = bySlug.get('chemica');
  assert.equal(chemica.hands.testedVersion, '0.11.2');
  assert.deepEqual(chemica.hands.captures.map((capture) => capture.structure), ['match', 'match', 'match']);
});

test('An AND group can differ from the reference while the supplied 3D coordinates match', () => {
  for (const slug of ['ketcher', 'chemedit', 'chemeditor-chemrise', 'molbrett']) {
    const tool = tools.find((item) => item.slug === slug);
    const model = tool.hands.captures.find((item) => item.fixture === 'threed');
    assert.equal(model.input, 'sdf', slug);
    assert.equal(model.structure, 'stereo', slug);
    assert.equal(model.coordinateCheck, 'match', slug);
    assert.match(model.note, /chiral flag 0.*mixture \(AND\)/, slug);
  }
});

test('3D coordinate results trace back to the audited export for the same run', async () => {
  const checks = JSON.parse(await fs.readFile('evidence/coordinate-checks.json', 'utf8'));
  const { threed } = JSON.parse(await fs.readFile('evidence/fixtures/index.json', 'utf8'));
  const audited = tools.filter((tool) => tool.hands?.captures.some((item) => item.coordinateCheck));
  assert.deepEqual(audited.map((tool) => tool.id).sort(), Object.keys(checks).sort());
  for (const tool of audited) {
    const check = checks[tool.id];
    const checked = tool.hands.captures.filter((capture) => capture.coordinateCheck);
    assert.equal(checked.length, 1, tool.name);
    assert.equal(checked[0].fixture, 'threed', tool.name);
    assert.equal(check.testedOn, tool.hands.testedOn, tool.name);
    let version = check.testedVersion?.trim().replace(/^(\S+) \(\1\)$/, '$1') || null;
    if (/^[0-9a-f]{40}$/.test(version)) version = `commit ${version.slice(0, 7)}`;
    if (version?.length > 28) version = version.slice(0, 27) + '…';
    assert.equal(tool.hands.testedVersion, version, tool.name);
    assert(Object.keys(check.sha256).length > 0, tool.name);
    for (const digest of Object.values(check.sha256)) assert.match(digest, /^[0-9a-f]{64}$/, tool.name);
    const result = check.inchiKey === threed.inchiKey ? 'match'
      : check.inchiKey.slice(0, 14) === threed.inchiKey.slice(0, 14) ? 'stereo' : 'mismatch';
    assert.equal(checked[0].coordinateCheck, result, tool.name);
  }
});

test('Profiles, gallery and zoom distinguish linked records from 3D coordinates', async () => {
  const gallery = await fs.readFile(path.join(root, 'drawings/index.html'), 'utf8');
  for (const [slug, check, label] of [
    ['reshiki', undefined, 'exported molecular record matched, 3D coordinates not checked'],
    ['bondsmith', 'stereo', 'exported molecular record matched, 3D coordinates gave different stereochemistry'],
    ['chemica', 'match', 'molecular identity matched in the record and from 3D coordinates'],
    ['ketcher', 'match', 'stereochemistry changed in export, molecular identity matched from 3D coordinates'],
  ]) {
    const tool = tools.find((item) => item.slug === slug);
    const model = tool.hands.captures.find((capture) => capture.fixture === 'threed');
    assert.equal(model.structure, slug === 'ketcher' ? 'stereo' : 'match', slug);
    assert.equal(model.coordinateCheck, check, slug);
    const page = await fs.readFile(path.join(root, 'tools', slug, 'index.html'), 'utf8');
    assert(page.toLowerCase().includes(label.toLowerCase()), slug);
    const tile = gallery.split('<a ').find((link) => link.split('</a>')[0].includes(model.image));
    assert(tile?.includes(`>${label}</p>`), slug);
    assert(tile.match(/data-zoom-caption="([^"]+)"/)?.[1].includes(label), slug);
  }
});

test('The comparison table starts with the chosen tools', async () => {
  const { compare, starting } = await loadCompareOutput();
  const expected = ['chemdraft', 'chemdraw', 'ketcher', 'marvin-js', 'moldraw', 'octet-draw', 'reshiki'];
  const checked = [...compare.matchAll(/<input type="checkbox" value="([^"]+)" checked/g)].map((match) => match[1]).sort();
  assert.deepEqual(checked, expected);
  assert.deepEqual([...starting].sort(), expected, 'Only the starting 7 columns render inline on initial load');
});

test('The comparison distinguishes checked releases, earlier runs and unavailable repositories', async () => {
  const { compare, fragments } = await loadCompareOutput();
  const allColumns = [compare, ...[...fragments.values()].map((entry) => entry.html)].join('\n');
  const repositories = JSON.parse(await fs.readFile('evidence/repositories.json', 'utf8'));
  const published = Object.fromEntries(tools.filter((tool) => tool.github).map((tool) => [tool.id, tool.github]));
  assert.deepEqual(published, repositories);
  assert.match(compare, />Version<\/th>/);
  assert.match(compare, /Drawn with 26\.1\.0\.6801 on 31 Dec 2026/);
  assert.match(allColumns, /Could not test 1\.1\.0 on 5 Nov 2026/);
  assert.match(allColumns, /last counted on 6 Nov 2026, repository unavailable on 31 Dec 2026/);
  assert.match(allColumns, /measured with 1\.1\.0, drawing tested 5 Nov 2026/);
  assert.match(allColumns, /measured with the hosted 3\.18\.0 demo on 31 Dec 2026/);
  const ketcher = tools.find((tool) => tool.slug === 'ketcher');
  assert.equal(ketcher.hands.testedVersion, '3.21.0');
  for (const slug of ['chemdraw', 'chemdraft', 'reshiki', 'ketcher', 'moldraw']) {
    const { hands } = tools.find((tool) => tool.slug === slug);
    assert.equal(hands.memory.runs, 3, slug);
    assert.equal(hands.measuredVersion, undefined, slug);
  }
  const marvin = tools.find((tool) => tool.slug === 'marvin-js');
  assert.equal(marvin.hands.ran, false);
  assert.equal(marvin.hands.testedOn, '2026-12-31');
  assert.equal(marvin.perf, null);
  const reshiki = tools.find((tool) => tool.slug === 'reshiki');
  assert.equal(reshiki.github.checkedOn, reshiki.version.checkedOn);
  assert(compare.includes(`${reshiki.github.stars} stars`));
});

test('Tool suggestions leave optional notes empty', async () => {
  const page = await fs.readFile(path.join(root, 'add/index.html'), 'utf8');
  assert.match(page, /name="template" value="add-tool.yml"/);
  assert.doesNotMatch(page, /name="notes"/);
  const template = await fs.readFile('.github/ISSUE_TEMPLATE/add-tool.yml', 'utf8');
  const notes = template.split('id: notes')[1];
  assert.match(notes, /placeholder:/);
  assert.doesNotMatch(notes, /^\s*value:/m);
});

test('Ported code is never listed as a linked library', () => {
  const reshiki = tools.find((tool) => tool.slug === 'reshiki').builtOn;
  assert.deepEqual(reshiki.libraries, ['COSMolKit', 'nazuchem', 'axtb']);
  assert(!reshiki.libraries.includes('RDKit'));
  assert(reshiki.ported.includes('RDKit'));
});

test('The table states what each tool relies on, without categories', async () => {
  const { compare, fragments } = await loadCompareOutput();
  const home = await fs.readFile(path.join(root, 'index.html'), 'utf8');
  assert(home.includes('Relies on Ketcher') && home.includes('Ported from RDKit, OPSIN'));
  const combined = [compare, ...[...fragments.values()].map((entry) => entry.html)].join('\n');
  assert(!combined.includes('class="relies"'), 'The table header stays clean; the Relies on row carries this');
  for (const label of ['Wraps Ketcher', 'Fork of', 'own editor']) assert(!combined.includes(label), label);
  assert(!combined.includes('Library not established'), 'Unchecked cells must not read as findings');
  assert.equal(tools.find((tool) => tool.slug === 'chemdraw').builtOn.libraries, null, 'RDKit is bundled in ChemDraw, but its role is undocumented');
});

test('ChemDraw is labelled as ACS style wherever defaults are claimed', async () => {
  for (const page of ['index.html', 'drawings/index.html', 'how-we-test/index.html']) {
    assert((await fs.readFile(path.join(root, page), 'utf8')).includes('ACS Document 1996'), page);
  }
});

test('OPSIN is never credited with generating names, because it only reads them', () => {
  for (const tool of tools) {
    const library = tool.features['structure-to-name']?.engine?.library ?? '';
    assert(!/^\s*OPSIN/i.test(library), `${tool.name}: ${library}`);
  }
});

test('Every published release entry matches the dated source audit', async () => {
  const audit = JSON.parse(await fs.readFile('evidence/versions.json', 'utf8'));
  assert.deepEqual(Object.keys(audit.tools).sort(), tools.map((tool) => tool.id).sort());
  for (const tool of tools) {
    const entry = audit.tools[tool.id];
    assert.deepEqual(tool.version, { ...entry, checkedOn: audit.checkedOn }, tool.name);
    assert.match(entry.source, /^https?:\/\//, tool.name);
  }
  const historical = tools.find((tool) => tool.slug === 'symyx-draw');
  assert.equal(historical.version.current, false);
  assert.equal(historical.hands, null);
});

test('ReShiki drawings and feature pictures all come from the current release', async () => {
  const reshiki = tools.find((tool) => tool.slug === 'reshiki');
  assert.equal(reshiki.version.name, 'v0.19.0');
  assert.equal(reshiki.hands.testedVersion, '0.19.0');
  assert.equal(reshiki.drawingStyle, 'JACS Publication');
  assert.deepEqual(reshiki.hands.captures.map(({ fixture, result, structure }) => [fixture, result, structure]), [
    ['simple', 'ok', 'match'], ['complex', 'ok', 'match'], ['threed', 'ok', 'match'],
  ]);
  const shots = Object.values(reshiki.features).filter((value) => value.shot);
  assert(shots.length >= 71);
  assert(shots.every(({ shot, testedVersion }) => !shot.fromRun && !testedVersion));
  assert(!reshiki.hands.canvasFromRun && reshiki.hands.canvasLight && reshiki.hands.canvasDark);
  const page = await fs.readFile(path.join(root, 'tools/reshiki/index.html'), 'utf8');
  assert(!page.includes('reshiki-promo-poster'));
  for (const { shot } of shots) {
    const hash = createHash('sha256').update(await fs.readFile(path.join(root, shot.image))).digest('hex');
    assert(page.includes(`${shot.image}?v=${hash.slice(0, 10)}`), shot.image);
  }
});

test('Benchmark notes identify the five December measurements separately from the older Mac', async () => {
  for (const slug of ['compare', 'under-the-hood', 'how-we-test']) {
    const html = await fs.readFile(path.join(root, slug, 'index.html'), 'utf8');
    const note = html.match(/Memory and startup for [^<>]+/)?.[0] ?? '';
    assert.match(note, /31 Dec 2026.*Apple M1.*16 GB.*Apple M4.*32 GB/, slug);
    for (const name of ['ChemDraw Prime', 'ReShiki', 'ChemDraft', 'MolDraw', 'Ketcher']) {
      assert(note.split('Apple M1')[0].includes(name), slug + ' lacks ' + name);
    }
    assert(note.split('Apple M1')[1].includes('Octet Draw'), slug);
  }
});

test('The ReShiki comparison reflects the 0.19.0 checks and separates documented support from tests', async () => {
  const { features: results } = tools.find((tool) => tool.slug === 'reshiki');
  for (const id of ['image-to-structure', 'ai-assistant', 'office-ole']) {
    assert.equal(results[id].status, 'yes', id);
    assert.equal(results[id].evidence, 'docs', id);
  }
  assert.equal(results.plugins.status, 'no');
  assert.equal(results.plugins.evidence, 'docs');
  assert.equal(results.smarts.status, 'no');
  assert.equal(results.smarts.evidence, 'source');
  assert(Object.values(results).filter((r) => r.status === 'yes' && r.evidence === 'tested').length >= 75);
  for (const [id, result] of Object.entries(results)) {
    assert.equal(result.testedVersion, undefined, id);
    assert.doesNotMatch(result.note ?? '', /nightly/, id);
  }
  assert.match(results.office.note, /Word for Mac/);
  assert.match(results.plugins.source, /v0\.19\.0\/docs\/feature-status\.md/);
  assert.match(results.smarts.source, /v0\.19\.0\/crates\/io\//);
  assert.match(results['reaction-balance'].note, /MCP/);
  assert.match(results.hydrogens.note, /3D Studio/);
  const compare = await fs.readFile(path.join(root, 'compare/index.html'), 'utf8');
  const rows = compare.split('<tr data-row>').slice(1);
  assert.equal(rows.length, features.length);
  for (const row of rows) {
    const id = row.match(/href="[^"]*\/features\/([^/]+)\//)?.[1];
    assert.equal(row.match(/data-tool="reshiki" data-value="(\w+)"/)?.[1], results[id]?.status ?? 'unknown', id);
  }
});

test('The extra checks have evidence pages and agree with every comparison column', async () => {
  const ids = [
    'aromaticity', 'hydrogens', 'atom-numbering', 'enhanced-stereo', 'reaction-cleanup', 'reaction-balance',
    'reaction-smiles', 'isotope-pattern', 'enumeration', 'geometry-optimization', 'smarts', 'mol-v3000',
    'multi-sdf', 'editable-images', 'transparent-png',
  ];
  const { compare, fragments, starting } = await loadCompareOutput();
  const rows = compare.split('<tr data-row>').slice(1).map((row) => row.split('</tr>')[0]);
  const compared = tools.filter((tool) => tool.tier !== 'related');
  for (const id of ids) {
    const feature = features.find((item) => item.id === id);
    const page = await fs.readFile(path.join(root, 'features', id, 'index.html'), 'utf8');
    assert(page.includes(feature.name), id);
    assert(compared.filter((tool) => tool.features[id]?.status === 'yes').length >= 2, id);
    const row = rows.find((item) => item.includes(`/features/${id}/`));
    assert(row, `Missing row for ${id}`);
    const inlineMarks = new Map(Array.from(row.matchAll(/data-tool="([^"]+)" data-value="(\w+)"/g), ([, slug, status]) => [slug, status]));
    for (const tool of compared) {
      const expected = tool.features[id]?.status ?? 'unknown';
      assert.equal(fragments.get(tool.slug).data.values[id], expected, `${id} fragment for ${tool.name}`);
      if (starting.has(tool.slug)) assert.equal(inlineMarks.get(tool.slug), expected, `${id} inline for ${tool.name}`);
    }
  }
});

test('The four suggested editors keep their own versions, evidence and structure checks', () => {
  const bySlug = (slug) => tools.find((tool) => tool.slug === slug);
  for (const [slug, version] of [['bondsmith', 'v1.3.3'], ['formchem', 'v0.19.1'], ['chem-illustrator', 'v0.1.402'], ['lone-pair', null]]) {
    const tool = bySlug(slug);
    assert.equal(tool.version.name, version, slug);
    assert.equal(tool.hands.testedVersion?.replace(/^v/, '') ?? null, version?.replace(/^v/, '') ?? null, slug);
    assert.deepEqual(tool.hands.captures.map(({ structure }) => structure), ['match', 'match', 'match'], slug);
    assert(tool.hands.captures.every(({ image, result }) => image && result === 'ok'), slug);
  }
  const lonePair = bySlug('lone-pair');
  assert.equal(lonePair.github, null, 'The MCP connector is separate from the editor');
  assert.match(lonePair.features['mcp-agents'].source, /github\.com\/saadnaseem\/lonepair\.app\//);
  assert.equal(lonePair.features['editable-images'].evidence, 'tested');
  assert.equal(lonePair.features['geometry-optimization'].status, 'partial');
  assert.equal(bySlug('formchem').features['geometry-optimization'].evidence, 'tested');
  const chemweave = bySlug('chem-illustrator');
  assert.equal(chemweave.features['reaction-balance'].evidence, 'tested');
  assert.equal(chemweave.features['atom-numbering'].status, 'partial');
  assert.match(chemweave.hands.measuredVersion, /^5 Nov 2026,/);
  assert.match(chemweave.features['stereo-perception'].testedVersion, /^0\.1\.388 on 31 Dec 2026,/);
  assert.equal(bySlug('bondsmith').features['clipboard-chemdraw'].status, 'partial');
});

test('Reaction and file checks distinguish direct results, loss of query meaning and earlier screenshots', () => {
  const bySlug = (slug) => tools.find((tool) => tool.slug === slug).features;
  const chemDraw = bySlug('chemdraw');
  const ketcher = bySlug('ketcher');
  for (const results of [chemDraw, ketcher]) {
    for (const id of ['aromaticity', 'reaction-smiles']) {
      assert.equal(results[id].status, 'yes', id);
      assert.equal(results[id].evidence, 'tested', id);
      assert.equal(results[id].testedVersion, undefined, id);
    }
  }
  assert.equal(chemDraw['reaction-cleanup'].evidence, 'tested');
  assert.equal(ketcher.smarts.status, 'partial');
  assert.equal(ketcher.smarts.evidence, 'tested');
  assert.match(ketcher.smarts.note, /\[#6;x4\]/);
  const molTouch = bySlug('moltouch');
  assert.equal(molTouch['transparent-png'].evidence, 'tested');
  assert.match(molTouch['mol-sdf'].shot.fromRun, /5 Nov 2026/);
  const octet = bySlug('octet-draw')['transparent-png'];
  assert.equal(octet.evidence, 'ui');
  assert.match(octet.testedVersion, /1\.1\.0 on 5 Nov 2026/);
  assert.match(octet.source, /\/shots\/octet-draw\/png-export\/$/);
  assert.match(bySlug('reactio-draw')['reaction-smiles'].note, /reactants>>products/);
  const cubic = bySlug('ai-chemical-drawing');
  assert.match(cubic['reaction-smiles'].note, /reactants>agents>products/);
  assert.equal(cubic.aromaticity.evidence, 'docs');
  assert.match(cubic.aromaticity.note, /Aromatize and Dearomatize/);
});

test('The issue submissions and the two OpenDraw projects keep distinct, checked runs', () => {
  const bySlug = (slug) => tools.find((tool) => tool.slug === slug);
  for (const [slug, version] of [['bondcraft', '0.2.9'], ['athanor', '0.3.84']]) {
    const { hands } = bySlug(slug);
    assert.equal(hands.testedVersion, version);
    assert.deepEqual(hands.captures.map((capture) => capture.structure), ['match', 'match', 'match']);
    assert(hands.captures.every((capture) => capture.result === 'ok' && capture.image));
  }
  const bondcraft = bySlug('bondcraft');
  assert(Object.values(bondcraft.features).every((feature) => !feature.shot?.fromRun));
  for (const id of ['reaction-data', 'perspective', 'clipboard-chemdraw']) {
    assert.equal(bondcraft.features[id].evidence, 'tested');
    assert(bondcraft.features[id].shot && !bondcraft.features[id].shot.fromRun, id);
  }
  assert.equal(bondcraft.features['nmr-prediction'].status, 'no');
  const win = bySlug('opendraw-nanamiwww');
  assert.notEqual(win.repo, bySlug('opendraw-dev').repo);
  assert.equal(win.hands.testedVersion, '1.0.43');
  assert.match(win.hands.platform, /Windows/);
  assert.deepEqual(win.hands.captures.map((capture) => capture.structure), ['match', 'match', null]);
  const model = win.hands.captures.find((capture) => capture.fixture === 'threed');
  assert.equal(model.result, 'unsupported');
  assert.equal(model.image, null);
  assert.match(model.note, /flat drawing/);
});

test('Drawings without pictures still show their recorded chemistry and limitations', async () => {
  const gallery = await fs.readFile(path.join(root, 'drawings/index.html'), 'utf8');
  const xdraw = tools.find((tool) => tool.slug === 'xdrawchem');
  const model = xdraw.hands.captures.find((capture) => capture.fixture === 'threed');
  assert(!model.image && model.structure === 'mismatch');
  for (const page of [gallery, await fs.readFile(path.join(root, 'tools/xdrawchem/index.html'), 'utf8')]) {
    const start = page.indexOf(model.note);
    assert(start >= 0 && /structure changed in export/i.test(page.slice(start, start + 1200)));
  }
  for (const slug of ['radsketch', 'sketchscape']) {
    const { hands } = tools.find((tool) => tool.slug === slug);
    assert(hands.canvasDark && !hands.canvasFromRun?.dark);
    assert(gallery.includes(hands.canvasDark));
  }
  const windowsRun = tools.find((tool) => tool.slug === 'molglidex');
  assert.match(windowsRun.hands.measuredVersion, /macOS/);
  assert.match(windowsRun.hands.platform, /Windows/);
  assert.match(windowsRun.features['keyboard-drawing'].testedVersion, /macOS/);
});

test('Editable CDXML round trips are attributed to the three current test runs', () => {
  for (const slug of ['chemdraw', 'reshiki', 'bondcraft']) {
    const tool = tools.find((tool) => tool.slug === slug);
    const transfer = tool.features['clipboard-chemdraw'];
    assert.equal(transfer.evidence, 'tested', slug);
    assert.equal(transfer.testedVersion ?? tool.hands.testedVersion, tool.hands.testedVersion, slug);
    assert.match(transfer.note, /CDXML Text/, slug);
    assert.match(transfer.note, /InChIKey/, slug);
  }
});

test('ChemDraw API marks match the edition we tested, and embedding is its own section', async () => {
  const features = tools.find((tool) => tool.slug === 'chemdraw').features;
  assert.equal(features['python-api'].status, 'partial');
  assert.equal(features.cli.status, 'no');
  const compare = await fs.readFile(path.join(root, 'compare/index.html'), 'utf8');
  assert(compare.includes('APIs and automation') && compare.includes('Embedding and extension'));
});

test('Every page offers the GitHub link and the theme toggle', async () => {
  for (const page of ['index.html', 'compare/index.html', 'tools/reshiki/index.html']) {
    const html = await fs.readFile(path.join(root, page), 'utf8');
    assert(html.includes('id="theme-toggle"') && html.includes('aria-label="Source on GitHub"'), page);
  }
});

test('Every GitHub project shows a link and a dated star count', async () => {
  const { compare, fragments, starting } = await loadCompareOutput();
  const withRepo = tools.filter((tool) => tool.tier !== 'related' && tool.github);
  assert(withRepo.length > 40);
  for (const tool of withRepo) {
    assert(fragments.get(tool.slug).html.includes(tool.github.url), `${tool.name} fragment`);
    if (starting.has(tool.slug)) assert(compare.includes(tool.github.url), `${tool.name} inline`);
    assert(/^\d{4}-\d{2}-\d{2}$/.test(tool.github.checkedOn), tool.name);
  }
  assert(/[\d,]+ stars<\/a> on \d+ \w+ \d{4}/.test(compare), 'The count is the bold link, and the date is plain text');
});

test('Every page shows the bias notice at the top of its content, not in the header', async () => {
  for (const file of (await walk(root)).filter((name) => name.endsWith('.html'))) {
    const html = await fs.readFile(file, 'utf8');
    const notice = html.indexOf('This website is biased toward ReShiki');
    assert(notice > html.indexOf('</header>') && notice < html.indexOf('<h1'), file);
    assert(html.includes('href="https://reshiki.com/"'), file);
  }
});

test('The comparison table can show everything, and filter it', async () => {
  const compare = await fs.readFile(path.join(root, 'compare/index.html'), 'utf8');
  for (const id of ['data-action="all"', 'id="filter-bar"', 'data-filter="name"', 'data-features', 'data-has=', 'First commit', 'MIT or Apache-2.0', 'Desktop app', 'Web app', 'Windows Office OLE']) assert(compare.includes(id), id);
  for (const removed of ['Tested by us', 'Relies on Ketcher<']) assert(!compare.includes(removed), removed);
});

test('Comparison fragments are content-hashed, resolve under base path, match SSR, and keep initial HTML lean', async () => {
  const { base, compare, fragments, starting } = await loadCompareOutput();
  const rowCount = (compare.match(/data-row-id="/g) ?? []).length;
  assert(rowCount > features.length, 'Comparison table includes overview, drawings, facts and feature rows');
  assert(Buffer.byteLength(compare) < 1_000_000, `compare/index.html should stay lean (<1 MB), got ${Buffer.byteLength(compare)} bytes`);

  const inlineTools = new Set(Array.from(compare.matchAll(/<td\b[^>]*data-tool="([^"]+)"/g), (m) => m[1]));
  assert.deepEqual([...inlineTools].sort(), [...starting].sort(), 'Only starting 7 columns exist in initial table DOM');
  const inlineTdCount = (compare.match(/<td\b[^>]*data-tool="/g) ?? []).length;
  assert.equal(inlineTdCount, starting.size * rowCount, 'No hidden non-starting cells in initial HTML');

  const checkedAssets = new Set();
  for (const [slug, { data, html }] of fragments) {
    assert.equal(data.slug, slug);
    assert.equal(data.cells.length, rowCount, `${slug} fragment row count matches table`);
    assert.equal(Object.keys(data.values).length, features.length, `${slug} fragment has every feature value`);
    for (const [, link] of html.matchAll(/(?:href|src)="([^"#]+)"/g)) {
      if (!link.startsWith('/') || link.startsWith('//')) continue;
      if (checkedAssets.has(link)) continue;
      checkedAssets.add(link);
      const parsed = new URL(link, 'https://local.test');
      const pathname = decodeURIComponent(parsed.pathname);
      assert(pathname.startsWith(base), `Fragment link escapes project base: ${link} in ${slug}`);
      const relPath = pathname.slice(base.length);
      const target = path.join(root, relPath);
      const stat = await fs.stat(target).catch(() => null);
      assert(stat, `Missing fragment internal target: ${link} in ${slug}`);
      if (stat.isDirectory()) await fs.access(path.join(target, 'index.html'));
      if (relPath.startsWith('evidence/')) {
        const v = parsed.searchParams.get('v');
        assert.match(v ?? '', /^[0-9a-f]{10}$/, `Unhashed evidence image in fragment ${slug}: ${link}`);
        assert.equal(v, createHash('sha256').update(await fs.readFile(target)).digest('hex').slice(0, 10), relPath);
      }
    }
    if (starting.has(slug)) {
      assert(compare.includes(data.header), `SSR header matches fragment for ${slug}`);
      assert(compare.includes(data.cells[0]), `SSR GitHub cell matches fragment for ${slug}`);
    }
  }
});

test('Every GitHub project shows its first commit date', () => {
  for (const tool of tools.filter((item) => item.github)) assert(/^\d{4}-\d{2}-\d{2}$/.test(tool.github.firstCommit), tool.name);
});

test('Features locked behind a plan are labelled with that plan', async () => {
  const of = (slug) => tools.find((tool) => tool.slug === slug).features;
  assert.equal(of('chemdraw')['color-highlight'].plan, 'ChemDraw Professional');
  assert.equal(of('chemdraw')['name-to-structure'].plan, 'ChemDraw Professional');
  assert.equal(of('moldraw')['nmr-prediction'].planLevel, 'account');
  assert.equal(of('moldraw')['ai-assistant'].planLevel, 'paid');
  assert.equal(of('moldraw')['svg-export'].planLevel, 'account', 'Our hands-on test hit an account prompt');
  const compare = await fs.readFile(path.join(root, 'compare/index.html'), 'utf8');
  assert(compare.includes('class="plan-tag plan-paid"') && compare.includes('data-free='));
});

test('Measurement pages warn that performance varies', async () => {
  for (const page of ['compare', 'under-the-hood', 'how-we-test']) {
    const html = await fs.readFile(path.join(root, page, 'index.html'), 'utf8');
    assert(html.includes('They are not guaranteed values'), page);
  }
});

test('Official demos name where they come from', async () => {
  const shown = tools.filter((tool) => tool.video);
  assert(shown.length > 30);
  for (const tool of shown) {
    const page = await fs.readFile(path.join(root, 'tools', tool.slug, 'index.html'), 'utf8');
    assert(page.includes('Official demo') && page.includes(tool.video.linkedFrom.replaceAll('&', '&amp;')), tool.name);
  }
  const reshiki = await fs.readFile(path.join(root, 'tools/reshiki/index.html'), 'utf8');
  assert(reshiki.includes('reshiki-promo.mp4'));
});

test('Mark tooltips end the note with one full stop', async () => {
  for (const tool of tools) {
    const page = await fs.readFile(path.join(root, 'tools', tool.slug, 'index.html'), 'utf8');
    assert.doesNotMatch(page, /(\.\.|[^.!?]) Opens the (cited page|screenshot)/, tool.name);
  }
});

test('Evidence images carry their content hash, so a replaced image is not read from a cache', async () => {
  const base = await siteBase();
  const escapedBase = base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const html = await fs.readFile(path.join(root, 'drawings/index.html'), 'utf8');
  const hashed = new RegExp(`(?:src|data-zoom)="${escapedBase}(evidence/[^"?]+)\\?v=([0-9a-f]{10})"`, 'g');
  const unhashed = new RegExp(`(?:src|data-zoom)="${escapedBase}evidence/[^"?]+"`);
  const allEvidence = [...html.matchAll(/(?:src|data-zoom)="[^"]*evidence\/[^"]*"/g)];
  const links = [...html.matchAll(hashed)];
  assert(links.length > 100, `${links.length} hashed images`);
  assert.equal(links.length, allEvidence.length, 'Every evidence image URL uses the project base and carries a 10-hex content hash');
  assert.doesNotMatch(html, unhashed);
  const digests = new Map();
  for (const [, file, version] of links) {
    let expected = digests.get(file);
    if (!expected) {
      expected = createHash('sha256').update(await fs.readFile(path.join(root, file))).digest('hex').slice(0, 10);
      digests.set(file, expected);
    }
    assert.equal(version, expected, file);
  }
});

test('Listing order is ChemDraw, then ReShiki', () => {
  assert.deepEqual(tools.slice(0, 2).map((tool) => tool.slug), ['chemdraw', 'reshiki']);
});

test('Octet Draw sits directly above ChemDraft, and the page says that is a choice', async () => {
  const slugs = tools.map((tool) => tool.slug);
  assert.equal(slugs.indexOf('octet-draw'), slugs.indexOf('chemdraft') - 1);
  const page = await fs.readFile(path.join(root, 'how-we-test/index.html'), 'utf8');
  assert(page.includes('Octet Draw sits directly above ChemDraft'));
});

test('An access check that never reached an editor shows one dated note with its full reason, not empty drawing cards', async () => {
  const decode = (html) => html.replaceAll('&#39;', "'").replaceAll('&quot;', '"').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&#38;', '&').replaceAll('&amp;', '&');
  const accessOnly = tools.filter(({ hands }) => hands && !hands.ran && hands.accessNote
    && !hands.canvas && !hands.canvasLight && !hands.canvasDark
    && !hands.captures.some((capture) => capture.image || capture.structure));
  for (const tool of accessOnly) {
    const page = decode(await fs.readFile(path.join(root, 'tools', tool.slug, 'index.html'), 'utf8'));
    assert(page.includes('>Access checked</h2>'), tool.slug);
    assert(page.includes(tool.hands.accessNote), `${tool.slug}: access note`);
    if (tool.hands.failure) assert(page.includes(tool.hands.failure), `${tool.slug}: full reason`);
    assert(!page.includes('>Default drawings</h2>') && !page.includes('>Main canvas</h2>'), `${tool.slug}: empty drawing cards`);
  }
  // Attempts without an access label keep the earlier wording.
  for (const tool of tools.filter(({ hands }) => hands && !hands.ran && !hands.accessNote && hands.route === 'hosted' && !/sign|log.?in|account|regist|purchase/i.test(hands.failure ?? ''))) {
    const page = await fs.readFile(path.join(root, 'tools', tool.slug, 'index.html'), 'utf8');
    assert(!page.includes('>Access checked</h2>'), tool.slug);
  }
});

test('Gallery tiles keep their real size, so section links land, and the counts keep tools and pictures apart', async () => {
  const html = await fs.readFile(path.join(root, 'drawings/index.html'), 'utf8');
  // Skipped rendering with a guessed tile height made long jumps such as #threed land among the paclitaxel tiles.
  let instantJumps = false;
  let sectionMargin = false;
  for (const [, sheet] of html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)) {
    const css = await fs.readFile(path.join(root, sheet.split('?')[0].slice(sheet.indexOf('_astro/'))), 'utf8');
    assert.doesNotMatch(css, /content-visibility:\s*auto/, sheet);
    // A smooth history restore would run after, and undo, the landing when Back brings back different filters.
    instantJumps ||= /:has\(\.gallery-bar\)\s*\{[^}]*scroll-behavior:\s*auto/.test(css);
    // The gap below the sticky bar is a margin on the sections, not root padding, so focusing a bar control never scrolls.
    assert.doesNotMatch(css, /:has\(\.gallery-bar\)\s*\{[^}]*scroll-padding-top:\s*calc/, sheet);
    sectionMargin ||= /\[data-gallery-section\][^{]*\{[^}]*scroll-margin-top:\s*calc/.test(css);
  }
  assert(instantJumps, 'The gallery scrolls instantly');
  assert(sectionMargin, 'Sections keep their headings clear of the sticky bar');
  assert(html.includes('id="gallery-images"'), 'Images only filter');
  const sections = [...html.matchAll(/<section[^>]*\bid="([^"]+)"[^>]*data-gallery-section[^>]*>([\s\S]*?)<\/section>/g)];
  assert.deepEqual(sections.map(([, id]) => id), ['canvas', 'simple', 'complex', 'threed']);
  for (const [, id, body] of sections) {
    const tiles = body.split('<div class="tile').length - 1;
    const pictures = body.split('<img').length - 1;
    const tally = body.match(/data-section-tally>(\d+) tools, (\d+) with a (?:picture|screenshot)\.</);
    assert.deepEqual([Number(tally?.[1]), Number(tally?.[2])], [tiles, pictures], id);
    const link = html.match(new RegExp(`data-section-link="${id}">[^<]*<span class="count" data-section-count>(\\d+)<`));
    assert.equal(Number(link?.[1]), tiles, `${id}: the section link counts tools`);
  }
});
