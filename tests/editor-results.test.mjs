import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const { tools } = JSON.parse(await readFile('dist/data/tools.json', 'utf8'));
const bySlug = new Map(tools.map((tool) => [tool.slug, tool]));
const capture = (slug, fixture) => bySlug.get(slug).hands.captures.find((item) => item.fixture === fixture);

test('Follow-up feature citations lead to the matching editor and its actual drawings', async () => {
  const file = 'evidence/EDITOR-TESTS-2026-12-31.md';
  const source = `https://github.com/Ameyanagi/chemical-drawing-atlas/blob/main/${file}#`;
  const report = await readFile(file, 'utf8');
  const sections = new Map([...report.matchAll(/^## (p\d+)\n\n(.+)$/gm)].map(([, id, line]) => [id, line]));
  assert.equal(sections.size, 16);
  for (const tool of tools) {
    const citations = [...tool.references, ...Object.values(tool.features).map((f) => f.source)];
    for (const url of citations.filter((url) => url?.startsWith(source))) {
      assert.equal(url, source + tool.id, tool.name);
      assert(sections.get(tool.id)?.includes(`https://atlas.reshiki.com/tools/${tool.slug}/`), tool.name);
    }
  }
  for (const id of sections.keys()) {
    const tool = tools.find((item) => item.id === id);
    assert(tool.references.includes(source + id), id);
    assert(tool.hands.ran && tool.hands.captures.some((item) => item.image), id);
  }
});

test('Access checks have a reason and no invented run, tested version or image', () => {
  for (const { slug, hands } of tools) {
    if (!hands?.accessNote) continue;
    assert.equal(hands.ran, false, slug);
    assert(hands.failure && hands.testedOn && hands.platform, slug);
    assert.equal(hands.testedVersion, null, slug);
    assert.deepEqual(hands.captures, [], slug);
    assert(!hands.canvas && !hands.canvasLight && !hands.canvasDark, slug);
  }
});

test('A visual result, a molecular record and saved coordinates can disagree', () => {
  const crowded = capture('chemdraw-rs', 'simple');
  assert(crowded.image && crowded.result === 'failed' && crowded.structure === 'match');
  const wedges = capture('moiety', 'complex');
  assert(wedges.image && wedges.result === 'ok' && wedges.structure === 'stereo');
  for (const slug of ['kekule-sketch', 'chemol']) {
    const model = capture(slug, 'threed');
    assert(model.image && model.result === 'failed', slug);
    assert.equal(model.coordinateCheck, 'stereo', slug);
  }
  for (const slug of ['molforma', 'molecular-constructor']) {
    for (const fixture of ['simple', 'complex']) assert(!capture(slug, fixture).image, slug);
    const model = capture(slug, 'threed');
    assert(model.image && model.coordinateCheck === 'match', slug);
  }
  assert.equal(capture('molecular-constructor', 'threed').input, 'SDF via MC');
});

test('Ketcher Desktop records CDXML and SMARTS exchange independently', () => {
  const { cdxml, smarts } = bySlug.get('ketcher-desktop').features;
  assert.equal(cdxml.evidence, 'tested');
  assert.equal(cdxml.status, 'yes');
  assert.equal(smarts.evidence, 'tested');
  assert.equal(smarts.status, 'partial');
  assert(smarts.shot.image && smarts.shot.caption.includes('[#6;x4]'));
});

test('Feature marks reflect tested exchange failures and unconfirmed rotation', () => {
  for (const slug of ['kekule-sketch', 'chemdraw-rs']) {
    const tool = bySlug.get(slug);
    for (const key of ['mol-sdf', 'smiles']) {
      assert.equal(tool.features[key].evidence, 'tested', slug);
      assert.equal(tool.features[key].status, 'partial', slug);
    }
  }
  const failed = bySlug.get('chemdraw-rs').features['model-3d'];
  assert.equal(failed.status, 'no');
  assert.equal(failed.evidence, 'tested');
  const view = bySlug.get('ketcher-in-rust').features['model-3d'];
  assert.equal(view.status, 'partial');
  assert.equal(view.evidence, 'tested');
  for (const slug of ['ketcher-in-rust', 'molecular-constructor']) {
    const model = capture(slug, 'threed');
    assert.equal(model.coordinateCheck, 'match');
    assert.match(model.note, /rotation/i);
  }
});

test('WA Chem separates the tested guest workspace from the native purchase', () => {
  const tool = bySlug.get('wa-chem');
  assert.equal(tool.license.kind, 'freemium');
  assert(tool.plans.some((plan) => plan.level === 'free' && plan.name === 'Self-hosted web editor'));
  assert(tool.plans.some((plan) => plan.level === 'paid'));
  for (const key of ['mol-sdf', 'multi-sdf', 'cdxml', 'formula-mass', 'stereo-bonds', 'chains', 'reaction-arrows']) {
    const mark = tool.features[key];
    assert.equal(mark.evidence, 'tested', key);
    assert.equal(mark.planLevel, 'free', key);
    assert.equal(mark.plan, 'Self-hosted web editor', key);
  }
  assert.match(tool.features['multi-sdf'].note, /Import SDF as new asset/);
  assert.equal(tool.features['image-to-structure'].evidence, 'docs');
  assert.equal(tool.features['png-export'].status, 'partial');
});
