import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

const { features, groups } = JSON.parse(await fs.readFile('src/data/features.json', 'utf8'));
const ids = new Set(features.map((feature) => feature.id));
assert.equal(ids.size, features.length, 'Duplicate feature ids');
for (const { id, group } of features) {
  assert(groups.some((item) => item.id === group), `Unknown group ${group} for ${id}`);
}
const files = (await fs.readdir('src/content/tools')).filter((file) => file.endsWith('.json'));
const tools = await Promise.all(files.map(async (file) => JSON.parse(await fs.readFile(`src/content/tools/${file}`, 'utf8'))));

assert(files.length >= 66, 'A tool record was lost; removing a tool must be intentional.');
assert.equal(new Set(tools.map((tool) => tool.id)).size, tools.length, 'Duplicate tool ids');
const byRank = [...tools].sort((a, b) => a.rank - b.rank);
assert.equal(byRank[0].slug, 'chemdraw', 'ChemDraw is listed first');
assert.equal(byRank[1].slug, 'reshiki', 'ReShiki is listed second');

const checks = JSON.parse(await fs.readFile('scripts/evidence/feature-checks.json', 'utf8'));
for (const [toolId, rows] of Object.entries(checks)) {
  const tool = tools.find((item) => item.id === toolId);
  assert(tool && tool.tier !== 'related', `Unknown comparison tool ${toolId}`);
  for (const [id, check] of Object.entries(rows)) {
    assert(ids.has(id), `Unknown feature ${id} for ${toolId}`);
    assert(['docs', 'source', 'ui'].includes(check.evidence) && !check.shot,
      `Record tests and screenshots in the capture manifest for ${toolId} ${id}`);
    if (check.evidence === 'ui') assert(check.testedVersion, `Missing original run for ${toolId} ${id}`);
    assert(check.source && check.note, `Missing feature evidence for ${toolId} ${id}`);
    const result = tool.features[id];
    if (result?.evidence === 'tested' || result?.shot) continue;
    for (const [key, value] of Object.entries(check)) {
      assert.equal(result?.[key], value, `Stale feature check for ${toolId} ${id} ${key}`);
    }
  }
}

for (const tool of tools) {
  assert(tool.license.source, `License source missing: ${tool.name}`);
  const images = new Set();
  for (const [id, value] of Object.entries(tool.features)) {
    assert(ids.has(id), `Unknown feature ${id}: ${tool.name}`);
    if (value.shot) {
      assert(!images.has(value.shot.image), `Two features share a screenshot path: ${tool.name} ${id}`);
      images.add(value.shot.image);
    }
    if (value.testedVersion) assert(['tested', 'ui'].includes(value.evidence), `Stale test version: ${tool.name} ${id}`);
    if (value.status !== 'unknown' && ['docs', 'source'].includes(value.evidence)) {
      assert(value.source, `A documented claim needs a source: ${tool.name} ${id}`);
    }
    if (value.evidence === 'none') assert.equal(value.status, 'unknown', `Claim without evidence: ${tool.name} ${id}`);
  }
  if (tool.id === 'p01') {
    for (const capture of tool.hands?.captures ?? []) {
      assert(!capture.image || !/window/.test(capture.image), 'ChemDraw UI screenshots must not be published');
    }
  }
}
console.log(`Content checks passed: ${tools.length} tools, ${features.length} features.`);
