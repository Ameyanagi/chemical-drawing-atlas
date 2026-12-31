export interface FragmentLoadProgress {
  loaded: number;
  total: number;
}

export interface FragmentLoadCallbacks<T> {
  onBatch: (fragments: T[], progress: FragmentLoadProgress) => void;
  onProgress?: (progress: FragmentLoadProgress) => void;
}

export interface FragmentLoadResult {
  aborted: boolean;
  loadedCount: number;
  failed: string[];
}

export interface FragmentLoaderOptions<T> {
  cache?: Map<string, T>;
  fetchOne: (slug: string, signal: AbortSignal) => Promise<T>;
  concurrency?: number;
  batchSize?: number;
  yieldFrame?: () => Promise<void>;
}

const defaultYieldFrame = () =>
  typeof requestAnimationFrame === 'function'
    ? new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    : Promise.resolve();

/**
 * Coordinates on-demand column fragment loading and frame-paced delivery with
 * strict generation isolation. Every batch (whether cached, already resolved,
 * or freshly fetched) flows through a single per-frame drain loop so cumulative
 * insertions never exceed `batchSize` per animation frame while still flushing
 * fast completions on the next frame even if slower siblings remain pending.
 */
export function createFragmentLoader<T>(options: FragmentLoaderOptions<T>) {
  const cache = options.cache ?? new Map<string, T>();
  const concurrency = Math.max(1, options.concurrency ?? 12);
  const batchSize = Math.max(1, options.batchSize ?? 12);
  const yieldFrame = options.yieldFrame ?? defaultYieldFrame;

  let generation = 0;
  let activeController: AbortController | null = null;

  function abort() {
    generation++;
    activeController?.abort();
    activeController = null;
  }

  async function load(slugs: string[], callbacks: FragmentLoadCallbacks<T>): Promise<FragmentLoadResult> {
    const myGen = ++generation;
    activeController?.abort();
    const controller = new AbortController();
    activeController = controller;

    const queue: string[] = [];
    const seen = new Set<string>();
    for (const slug of slugs) {
      if (seen.has(slug)) continue;
      seen.add(slug);
      queue.push(slug);
    }

    if (queue.length === 0) {
      if (activeController === controller) activeController = null;
      return { aborted: false, loadedCount: 0, failed: [] };
    }

    const total = queue.length;
    const pending: T[] = [];
    const toFetch: string[] = [];

    for (const slug of queue) {
      const cached = cache.get(slug);
      if (cached !== undefined) pending.push(cached);
      else toFetch.push(slug);
    }

    let nextIndex = 0;
    let delivered = 0;
    let completed = pending.length;
    const failed: string[] = [];
    let workersDone = toFetch.length === 0;
    let wakeDrain: (() => void) | null = null;

    const notifyDrain = () => {
      if (!wakeDrain) return;
      const wake = wakeDrain;
      wakeDrain = null;
      wake();
    };

    const abortPromise = new Promise<void>((resolve) => {
      if (controller.signal.aborted) resolve();
      else controller.signal.addEventListener('abort', () => {
        notifyDrain();
        resolve();
      }, { once: true });
    });

    const waitFrame = () => Promise.race([yieldFrame(), abortPromise]);

    const drainLoop = async () => {
      while (myGen === generation && !controller.signal.aborted) {
        if (pending.length === 0) {
          if (workersDone) return;
          await new Promise<void>((resolve) => {
            wakeDrain = resolve;
          });
          continue;
        }
        await waitFrame();
        if (myGen !== generation || controller.signal.aborted) return;
        if (pending.length === 0) continue;
        const batch = pending.splice(0, batchSize);
        delivered += batch.length;
        callbacks.onBatch(batch, { loaded: delivered, total });
      }
    };

    const worker = async () => {
      while (nextIndex < toFetch.length && myGen === generation && !controller.signal.aborted) {
        const slug = toFetch[nextIndex++];
        try {
          const cached = cache.get(slug);
          const frag = cached ?? (await options.fetchOne(slug, controller.signal));
          if (!cached) cache.set(slug, frag);
          if (myGen !== generation || controller.signal.aborted) return;
          completed++;
          pending.push(frag);
          if (total <= batchSize) {
            callbacks.onProgress?.({ loaded: completed, total });
          }
          notifyDrain();
        } catch {
          if (myGen !== generation || controller.signal.aborted) return;
          failed.push(slug);
        }
      }
    };

    const drainPromise = drainLoop();
    if (toFetch.length > 0) {
      const poolSize = Math.min(concurrency, toFetch.length);
      await Promise.all(Array.from({ length: poolSize }, () => worker()));
      workersDone = true;
      notifyDrain();
    }
    await drainPromise;

    if (myGen !== generation || controller.signal.aborted) {
      return { aborted: true, loadedCount: delivered, failed: [] };
    }

    if (activeController === controller) {
      activeController = null;
    }

    return { aborted: false, loadedCount: delivered, failed };
  }

  return {
    cache,
    load,
    abort,
    isCurrent: () => activeController !== null,
  };
}
