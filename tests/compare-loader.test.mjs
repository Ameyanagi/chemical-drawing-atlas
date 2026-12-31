import test from 'node:test';
import assert from 'node:assert/strict';
import { createFragmentLoader } from '../src/lib/compare-loader.ts';

function createDeferredHarness() {
  const requests = [];

  function fetchOne(slug, signal) {
    return new Promise((resolve, reject) => {
      const entry = {
        slug,
        signal,
        settled: false,
        aborted: false,
        resolve(value = { slug }) {
          if (entry.settled) return;
          entry.settled = true;
          signal.removeEventListener('abort', onAbort);
          resolve(value);
        },
        reject(error) {
          if (entry.settled) return;
          entry.settled = true;
          signal.removeEventListener('abort', onAbort);
          reject(error);
        },
      };

      const onAbort = () => {
        entry.aborted = true;
        entry.reject(new DOMException('The operation was aborted.', 'AbortError'));
      };

      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
      requests.push(entry);
    });
  }

  return { requests, fetchOne };
}

test('Changing selection mid-load never drops a previously pending tool', async () => {
  const harness = createDeferredHarness();
  const delivered = new Set();
  const loader = createFragmentLoader({
    fetchOne: harness.fetchOne,
    concurrency: 4,
    batchSize: 4,
    yieldFrame: () => Promise.resolve(),
  });

  // 1. User checks ACD/ChemSketch; its fragment fetch stays pending.
  const firstLoad = loader.load(['acd'], {
    onBatch: (batch) => batch.forEach((item) => delivered.add(item.slug)),
  });
  assert.equal(harness.requests.length, 1);
  assert.equal(harness.requests[0].slug, 'acd');

  // 2. Before ACD finishes, user also checks Alchymist.
  const secondLoad = loader.load(['acd', 'alchymist'], {
    onBatch: (batch) => batch.forEach((item) => delivered.add(item.slug)),
  });

  const firstResult = await firstLoad;
  assert.equal(firstResult.aborted, true);
  assert.equal(harness.requests[0].aborted, true);

  // Generation 2 must issue a fresh non-aborted request for ACD alongside Alchymist.
  const active = harness.requests.slice(1);
  assert.deepEqual(
    active.map((req) => req.slug).sort(),
    ['acd', 'alchymist'],
  );
  assert(active.every((req) => !req.signal.aborted));

  // Resolve out of order: Alchymist first, then ACD.
  active.find((req) => req.slug === 'alchymist').resolve();
  active.find((req) => req.slug === 'acd').resolve();

  const secondResult = await secondLoad;
  assert.deepEqual(secondResult, { aborted: false, loadedCount: 2, failed: [] });
  assert.deepEqual([...delivered].sort(), ['acd', 'alchymist']);
  assert.equal(loader.cache.has('acd'), true);
  assert.equal(loader.cache.has('alchymist'), true);
});

test('Repeating Show all mid-load completes every uncached tool without silent drops', async () => {
  const harness = createDeferredHarness();
  const slugs = Array.from({ length: 30 }, (_, i) => `tool-${i + 1}`);
  const delivered = new Set();
  const loader = createFragmentLoader({
    fetchOne: harness.fetchOne,
    concurrency: 4,
    batchSize: 6,
    yieldFrame: () => Promise.resolve(),
  });

  // Start first "Show all" and let 2 requests finish while 2 remain in flight.
  const firstLoad = loader.load(slugs, {
    onBatch: (batch) => batch.forEach((item) => delivered.add(item.slug)),
  });
  assert.equal(harness.requests.length, 4);
  harness.requests[0].resolve();
  harness.requests[1].resolve();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(loader.cache.size, 2);

  // Repeat "Show all" while generation 1 still has pending requests.
  const gen2StartIndex = harness.requests.length;
  const secondLoad = loader.load(slugs, {
    onBatch: (batch) => batch.forEach((item) => delivered.add(item.slug)),
  });
  const firstResult = await firstLoad;
  assert.equal(firstResult.aborted, true);

  // Drain all generation-2 requests deterministically as workers pull from the queue.
  while (true) {
    const pending = harness.requests.filter((req) => !req.settled);
    if (pending.length === 0) break;
    for (const req of pending) req.resolve();
    await new Promise((resolve) => setImmediate(resolve));
  }

  const secondResult = await secondLoad;
  assert.equal(secondResult.aborted, false);
  assert.deepEqual(secondResult.failed, []);
  assert.equal(secondResult.loadedCount, 30);
  assert.equal(loader.cache.size, 30);
  // The 2 already-cached tools were not refetched by generation 2; only the 28 uncached ones were fetched.
  assert.equal(harness.requests.slice(gen2StartIndex).length, 28);
  assert.equal(delivered.size, 30);
});

test('Unexpected fetch errors and external AbortErrors on the active generation report as failures', async () => {
  const delivered = [];
  const loader = createFragmentLoader({
    concurrency: 3,
    batchSize: 3,
    yieldFrame: () => Promise.resolve(),
    async fetchOne(slug) {
      if (slug === 'http-fail') throw new Error('HTTP 500');
      if (slug === 'external-abort') throw new DOMException('Network reset', 'AbortError');
      return { slug };
    },
  });

  const result = await loader.load(['http-fail', 'external-abort', 'ok-tool'], {
    onBatch: (batch) => delivered.push(...batch.map((item) => item.slug)),
  });

  assert.equal(result.aborted, false);
  assert.deepEqual(delivered, ['ok-tool']);
  assert.deepEqual(result.failed.sort(), ['external-abort', 'http-fail']);
});

function createFrameQueue() {
  const waiters = [];
  const yieldFrame = () => new Promise((resolve) => { waiters.push(resolve); });
  async function nextFrame() {
    const batch = waiters.splice(0);
    for (const resolve of batch) resolve();
    await Promise.resolve();
    await Promise.resolve();
  }
  return { yieldFrame, nextFrame, pendingFrames: () => waiters.length };
}

test('Completed fragments flush on the next frame without waiting for a slow sibling', async () => {
  const harness = createDeferredHarness();
  const frames = createFrameQueue();
  const batches = [];
  const loader = createFragmentLoader({
    fetchOne: harness.fetchOne,
    concurrency: 12,
    batchSize: 12,
    yieldFrame: frames.yieldFrame,
  });

  const loadPromise = loader.load(['fast-tool', 'slow-tool'], {
    onBatch: (batch, progress) => batches.push({ slugs: batch.map((item) => item.slug), progress }),
  });

  assert.equal(harness.requests.length, 2);

  // Resolve only the fast sibling while keeping the slow sibling open.
  harness.requests.find((req) => req.slug === 'fast-tool').resolve();
  await Promise.resolve();
  await Promise.resolve();

  assert.equal(loader.cache.has('fast-tool'), true);
  assert.equal(batches.length, 0, 'Waits for the scheduled frame before flushing');
  assert.equal(frames.pendingFrames(), 1);

  // Advance one frame while slow-tool is still pending: fast-tool must reach onBatch now.
  await frames.nextFrame();
  assert.deepEqual(batches, [{ slugs: ['fast-tool'], progress: { loaded: 1, total: 2 } }]);
  assert.equal(harness.requests.find((req) => req.slug === 'slow-tool').settled, false);

  // Now resolve the slow sibling and advance the frame to deliver it.
  harness.requests.find((req) => req.slug === 'slow-tool').resolve();
  await Promise.resolve();
  await Promise.resolve();
  await frames.nextFrame();
  const result = await loadPromise;
  assert.deepEqual(result, { aborted: false, loadedCount: 2, failed: [] });
  assert.deepEqual(batches, [
    { slugs: ['fast-tool'], progress: { loaded: 1, total: 2 } },
    { slugs: ['slow-tool'], progress: { loaded: 2, total: 2 } },
  ]);
});

test('Cancelling before a scheduled frame flush suppresses stale onBatch delivery and respects batchSize', async () => {
  const harness = createDeferredHarness();
  const frames = createFrameQueue();
  const staleBatches = [];
  const batchSizes = [];
  const loader = createFragmentLoader({
    fetchOne: harness.fetchOne,
    concurrency: 6,
    batchSize: 3,
    yieldFrame: frames.yieldFrame,
  });

  // Generation 1: resolve 1 tool, scheduling a frame flush, then supersede before the frame runs.
  const firstLoad = loader.load(['tool-a', 'tool-b'], {
    onBatch: (batch) => staleBatches.push(batch),
  });
  harness.requests.find((req) => req.slug === 'tool-a').resolve();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(frames.pendingFrames(), 1);

  // Generation 2 supersedes generation 1 before the frame fires.
  const secondLoad = loader.load(['tool-c', 'tool-d', 'tool-e', 'tool-f', 'tool-g'], {
    onBatch: (batch) => batchSizes.push(batch.length),
  });
  assert.equal((await firstLoad).aborted, true);

  // Fire the queued frame from generation 1: stale onBatch must not run.
  await frames.nextFrame();
  assert.equal(staleBatches.length, 0);

  // Resolve all 5 generation-2 tools at once; every onBatch call must stay bounded by batchSize (3).
  for (const req of harness.requests.filter((r) => !r.settled)) req.resolve();
  await Promise.resolve();
  await Promise.resolve();
  while (frames.pendingFrames() > 0) await frames.nextFrame();

  const secondResult = await secondLoad;
  assert.deepEqual(secondResult, { aborted: false, loadedCount: 5, failed: [] });
  assert(batchSizes.every((size) => size <= 3), `Expected batches <= 3, got ${batchSizes}`);
  assert.equal(batchSizes.reduce((a, b) => a + b, 0), 5);
});

test('Cumulative insertions per frame stay bounded at batchSize for 150 immediately resolved requests', async () => {
  const frames = createFrameQueue();
  const slugs = Array.from({ length: 150 }, (_, i) => `fast-${i + 1}`);
  const delivered = [];
  let deliveredInCurrentFrame = 0;
  const perFrameTotals = [];

  const loader = createFragmentLoader({
    concurrency: 12,
    batchSize: 12,
    yieldFrame: frames.yieldFrame,
    fetchOne: (slug) => Promise.resolve({ slug }),
  });

  const loadPromise = loader.load(slugs, {
    onBatch: (batch) => {
      deliveredInCurrentFrame += batch.length;
      delivered.push(...batch.map((item) => item.slug));
    },
  });

  // Drain microtasks before the first simulated animation frame: zero synchronous insertions.
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(deliveredInCurrentFrame, 0, 'No columns delivered synchronously before first animation frame');

  while (frames.pendingFrames() > 0) {
    deliveredInCurrentFrame = 0;
    await frames.nextFrame();
    perFrameTotals.push(deliveredInCurrentFrame);
    assert(deliveredInCurrentFrame <= 12, `Frame delivered ${deliveredInCurrentFrame} columns, exceeding cap 12`);
  }

  const result = await loadPromise;
  assert.deepEqual(result, { aborted: false, loadedCount: 150, failed: [] });
  assert.equal(delivered.length, 150);
  assert.equal(perFrameTotals.length, Math.ceil(150 / 12));
  assert(perFrameTotals.every((count) => count > 0 && count <= 12));
});

test('Cached and mixed cached+fresh selections obey the same cumulative per-frame insertion cap', async () => {
  const frames = createFrameQueue();
  const cache = new Map();
  const cachedSlugs = Array.from({ length: 40 }, (_, i) => `cached-${i + 1}`);
  for (const slug of cachedSlugs) cache.set(slug, { slug });
  const freshSlugs = Array.from({ length: 20 }, (_, i) => `fresh-${i + 1}`);
  const fetched = [];
  const delivered = new Set();
  const perFrameTotals = [];
  let deliveredInCurrentFrame = 0;

  const loader = createFragmentLoader({
    cache,
    concurrency: 12,
    batchSize: 12,
    yieldFrame: frames.yieldFrame,
    fetchOne: async (slug) => {
      fetched.push(slug);
      return { slug };
    },
  });

  const loadPromise = loader.load([...cachedSlugs, ...freshSlugs], {
    onBatch: (batch) => {
      deliveredInCurrentFrame += batch.length;
      batch.forEach((item) => delivered.add(item.slug));
    },
  });

  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(deliveredInCurrentFrame, 0, 'Cached+fresh columns must wait for frame pacing');

  while (frames.pendingFrames() > 0) {
    deliveredInCurrentFrame = 0;
    await frames.nextFrame();
    perFrameTotals.push(deliveredInCurrentFrame);
    assert(deliveredInCurrentFrame <= 12, `Mixed frame delivered ${deliveredInCurrentFrame} > 12`);
  }

  const result = await loadPromise;
  assert.deepEqual(result, { aborted: false, loadedCount: 60, failed: [] });
  assert.deepEqual(fetched.sort(), [...freshSlugs].sort(), 'Cached columns are never refetched');
  assert.equal(delivered.size, 60);
  assert.equal(perFrameTotals.length, Math.ceil(60 / 12));
});
