import { createFragmentLoader } from './compare-loader';
import { isFiltering, matches, wireFilterBar } from './filters';

interface CompareColumnFragment {
  slug: string;
  name: string;
  header: string;
  cells: string[];
  values: Record<string, string>;
}

interface ToolMeta {
  slug: string;
  name: string;
  searchName: string;
  rank: number;
  hash: string;
  starting: boolean;
  tested: boolean;
  input: HTMLInputElement;
  item: HTMLElement;
}

interface DataRowRef {
  tr: HTMLTableRowElement;
  cellClass: string;
  featureId?: string;
}

interface FeatureBodyRef {
  id: string;
  tbody: HTMLTableSectionElement;
  rows: (DataRowRef & { featureId: string })[];
}

const FETCH_CONCURRENCY = 12;
const INSERT_BATCH_SIZE = 12;
const TRAY_COLLAPSE_LIMIT = 14;
const TRAY_COLLAPSED_COUNT = 12;

const normalizeSearch = (value: string) => value.normalize('NFKC').trim().toLowerCase();

export function initComparePage() {
  const matrix = document.querySelector<HTMLTableElement>('#matrix');
  const bar = document.querySelector<HTMLElement>('#filter-bar');
  const wrap = document.querySelector<HTMLElement>('#matrix-wrap');
  const shell = document.querySelector<HTMLElement>('#matrix-shell');
  const picker = document.querySelector<HTMLElement>('#tool-picker');
  const pickerMenu = document.querySelector<HTMLDetailsElement>('#tool-picker-menu');
  const pickerSearch = document.querySelector<HTMLInputElement>('#picker-search');
  const pickerEmpty = document.querySelector<HTMLElement>('#picker-empty');
  const pickerCount = document.querySelector<HTMLElement>('#picker-count');
  const pickerMatchInfo = document.querySelector<HTMLElement>('#picker-match-info');
  const differences = document.querySelector<HTMLInputElement>('#differences');
  const diffStatus = document.querySelector<HTMLElement>('#diff-status');
  const toolCount = document.querySelector<HTMLElement>('#tool-count');
  const tray = document.querySelector<HTMLElement>('#compare-tray');
  const trayList = document.querySelector<HTMLElement>('#compare-tray-list');
  const statusEl = document.querySelector<HTMLElement>('#compare-status');
  const errorEl = document.querySelector<HTMLElement>('#compare-error');
  const errorText = document.querySelector<HTMLElement>('#compare-error-text');
  const retryBtn = document.querySelector<HTMLButtonElement>('#compare-retry');
  const emptySelection = document.querySelector<HTMLElement>('#compare-empty');
  const emptySelectionText = document.querySelector<HTMLElement>('#compare-empty-text');
  const filterEmpty = document.querySelector<HTMLElement>('#filter-empty');
  const scrollLeftBtn = document.querySelector<HTMLButtonElement>('#scroll-left');
  const scrollRightBtn = document.querySelector<HTMLButtonElement>('#scroll-right');
  const scrollRange = document.querySelector<HTMLElement>('#scroll-range');
  const toolbar = document.querySelector<HTMLElement>('#compare-nav');
  const sectionNav = document.querySelector<HTMLElement>('#section-nav');

  if (!matrix || !wrap || !picker) return;

  const fragmentBase = matrix.dataset.fragmentBase ?? '/data/compare/';
  const headerRow = matrix.querySelector<HTMLTableRowElement>('thead tr');
  if (!headerRow) return;

  const dataRows: DataRowRef[] = [...matrix.querySelectorAll<HTMLTableCellElement>('tbody th[data-row-id]')].map((th) => ({
    tr: th.parentElement as HTMLTableRowElement,
    cellClass: th.dataset.cellClass ?? '',
    featureId: th.dataset.featureId || undefined,
  }));
  const featureRows = dataRows.filter((row): row is DataRowRef & { featureId: string } => Boolean(row.featureId));
  const featureBodies: FeatureBodyRef[] = [...matrix.querySelectorAll<HTMLTableSectionElement>('tbody[data-feature-group]')].map(
    (tbody) => {
      const ids = new Set(
        [...tbody.querySelectorAll<HTMLTableCellElement>('th[data-feature-id]')].map((th) => th.dataset.featureId),
      );
      return {
        id: tbody.dataset.sectionId ?? '',
        tbody,
        rows: featureRows.filter((row) => ids.has(row.featureId)),
      };
    },
  );
  const colgroupHeaders = [...matrix.querySelectorAll<HTMLTableCellElement>('th[scope="colgroup"]')];
  const sectionBodies = [...matrix.querySelectorAll<HTMLTableSectionElement>('tbody[data-section-id]')];
  const sectionButtons = new Map<string, HTMLButtonElement>(
    [...(sectionNav?.querySelectorAll<HTMLButtonElement>('[data-jump-section]') ?? [])].map((btn) => [
      btn.dataset.jumpSection ?? '',
      btn,
    ]),
  );

  // Build catalog from picker checkboxes.
  const toolInputs = [...picker.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')];
  const toolsBySlug = new Map<string, ToolMeta>();
  const allToolsByRank: ToolMeta[] = [];

  for (const input of toolInputs) {
    const item = input.closest<HTMLElement>('[data-picker-item]') ?? input.parentElement!;
    const name = input.dataset.label ?? item.textContent?.trim() ?? input.value;
    const meta: ToolMeta = {
      slug: input.value,
      name,
      searchName: normalizeSearch(input.dataset.name ?? name),
      rank: Number(input.dataset.rank ?? 0),
      hash: input.dataset.hash ?? '',
      starting: input.dataset.start === 'yes',
      tested: input.dataset.tested === 'yes',
      input,
      item,
    };
    toolsBySlug.set(meta.slug, meta);
    allToolsByRank.push(meta);
  }
  allToolsByRank.sort((a, b) => a.rank - b.rank);

  const fragmentCache = new Map<string, CompareColumnFragment>();
  const renderedOrder: string[] = [];
  const renderedSet = new Set<string>();

  // Snapshot any SSR columns currently in the table so toggling them off and back on needs 0 fetches.
  const initialHeaders = [...headerRow.querySelectorAll<HTMLTableCellElement>('th[data-tool]')];
  for (let colIndex = 0; colIndex < initialHeaders.length; colIndex++) {
    const th = initialHeaders[colIndex];
    const slug = th.dataset.tool;
    if (!slug) continue;
    const meta = toolsBySlug.get(slug);
    renderedOrder.push(slug);
    renderedSet.add(slug);
    const cells: string[] = [];
    const values: Record<string, string> = {};
    for (const row of dataRows) {
      const td = row.tr.children[colIndex + 1] as HTMLTableCellElement | undefined;
      cells.push(td?.innerHTML ?? '');
      if (row.featureId && td?.dataset.value) {
        values[row.featureId] = td.dataset.value;
      }
    }
    fragmentCache.set(slug, {
      slug,
      name: meta?.name ?? slug,
      header: th.innerHTML,
      cells,
      values,
    });
  }

  let pickerTab: 'all' | 'selected' | 'tested' = 'all';
  let trayExpanded = false;
  let scrollRaf = 0;
  let lastUnknownUrlMessage = '';
  let lastActiveSectionId = '';
  let pinnedSectionJump: { id: string; targetTop: number; settled: boolean; expiresAt: number } | null = null;

  const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function chosenSlugs(): string[] {
    return allToolsByRank.filter((meta) => meta.input.checked).map((meta) => meta.slug);
  }

  function updateColspans() {
    const span = Math.max(1, renderedOrder.length) + 1;
    for (const th of colgroupHeaders) {
      th.colSpan = span;
    }
  }

  function removeColumns(slugs: string[]) {
    if (slugs.length === 0) return;
    const toRemove = new Set(slugs);
    const indices: number[] = [];
    for (let i = 0; i < renderedOrder.length; i++) {
      if (toRemove.has(renderedOrder[i])) indices.push(i);
    }
    for (let i = indices.length - 1; i >= 0; i--) {
      const colIdx = indices[i];
      const slug = renderedOrder[colIdx];
      headerRow!.children[colIdx + 1]?.remove();
      for (const row of dataRows) {
        row.tr.children[colIdx + 1]?.remove();
      }
      renderedOrder.splice(colIdx, 1);
      renderedSet.delete(slug);
    }
  }

  function insertFragments(fragments: CompareColumnFragment[]) {
    if (fragments.length === 0) return;
    const sorted = [...fragments]
      .filter((frag) => !renderedSet.has(frag.slug) && toolsBySlug.has(frag.slug))
      .sort((a, b) => (toolsBySlug.get(a.slug)?.rank ?? 0) - (toolsBySlug.get(b.slug)?.rank ?? 0));

    for (const frag of sorted) {
      const rank = toolsBySlug.get(frag.slug)!.rank;
      let pos = renderedOrder.length;
      for (let i = 0; i < renderedOrder.length; i++) {
        if ((toolsBySlug.get(renderedOrder[i])?.rank ?? 0) > rank) {
          pos = i;
          break;
        }
      }
      const domIdx = pos + 1;

      const th = document.createElement('th');
      th.scope = 'col';
      th.className = 'min-w-40 align-top';
      th.dataset.tool = frag.slug;
      th.innerHTML = frag.header;
      headerRow!.insertBefore(th, headerRow!.children[domIdx] ?? null);

      for (let r = 0; r < dataRows.length; r++) {
        const row = dataRows[r];
        const td = document.createElement('td');
        if (row.cellClass) td.className = row.cellClass;
        td.dataset.tool = frag.slug;
        if (row.featureId) {
          td.dataset.value = frag.values[row.featureId] ?? 'unknown';
        }
        td.innerHTML = frag.cells[r] ?? '';
        row.tr.insertBefore(td, row.tr.children[domIdx] ?? null);
      }

      renderedOrder.splice(pos, 0, frag.slug);
      renderedSet.add(frag.slug);
    }
  }

  function applyDifferences() {
    const onlyDiff = Boolean(differences?.checked);
    if (!onlyDiff) {
      for (const row of featureRows) row.tr.hidden = false;
      for (const body of featureBodies) {
        body.tbody.hidden = false;
        const btn = sectionButtons.get(body.id);
        if (btn) {
          btn.disabled = false;
          btn.removeAttribute('aria-disabled');
        }
      }
      if (diffStatus) {
        diffStatus.hidden = true;
        diffStatus.textContent = '';
      }
      return;
    }

    if (renderedOrder.length <= 1) {
      for (const row of featureRows) row.tr.hidden = true;
      for (const body of featureBodies) {
        body.tbody.hidden = true;
        const btn = sectionButtons.get(body.id);
        if (btn) {
          btn.disabled = true;
          btn.setAttribute('aria-disabled', 'true');
        }
      }
      if (diffStatus) {
        diffStatus.hidden = false;
        diffStatus.textContent =
          renderedOrder.length === 0
            ? 'Select tools to compare differences.'
            : 'Select at least 2 tools to see rows that differ.';
      }
      return;
    }

    let shownCount = 0;
    for (const body of featureBodies) {
      let bodyShown = 0;
      for (const row of body.rows) {
        let first: string | undefined;
        let differs = false;
        for (const slug of renderedOrder) {
          const val = fragmentCache.get(slug)?.values[row.featureId] ?? 'unknown';
          if (first === undefined) first = val;
          else if (val !== first) {
            differs = true;
            break;
          }
        }
        row.tr.hidden = !differs;
        if (differs) {
          bodyShown++;
          shownCount++;
        }
      }
      body.tbody.hidden = bodyShown === 0;
      const btn = sectionButtons.get(body.id);
      if (btn) {
        btn.disabled = bodyShown === 0;
        if (bodyShown === 0) btn.setAttribute('aria-disabled', 'true');
        else btn.removeAttribute('aria-disabled');
      }
    }

    if (diffStatus) {
      diffStatus.hidden = false;
      diffStatus.textContent =
        shownCount === 0
          ? `All ${featureRows.length} feature rows match across these ${renderedOrder.length} tools.`
          : `Showing ${shownCount} of ${featureRows.length} feature rows that differ`;
    }
  }

  function syncTrayLoadingStates() {
    if (!trayList) return;
    for (const chip of trayList.querySelectorAll<HTMLElement>('[data-chip-slug]')) {
      const slug = chip.dataset.chipSlug;
      if (slug) chip.classList.toggle('compare-chip-loading', !renderedSet.has(slug));
    }
  }

  function renderTray(chosen: string[], preferredFocusSelector?: string | null) {
    if (!tray || !trayList) return;
    const active = document.activeElement instanceof HTMLElement && trayList.contains(document.activeElement)
      ? document.activeElement
      : null;
    let restoreSelector = preferredFocusSelector ?? null;
    if (!restoreSelector && active) {
      if (active.dataset.jumpTool) restoreSelector = `[data-jump-tool="${active.dataset.jumpTool}"]`;
      else if (active.dataset.removeTool) restoreSelector = `[data-remove-tool="${active.dataset.removeTool}"]`;
      else if (active.dataset.trayToggle) restoreSelector = '[data-tray-toggle]';
    }

    tray.hidden = chosen.length === 0;
    if (chosen.length === 0) {
      trayList.replaceChildren();
      return;
    }
    const shouldCollapse = !trayExpanded && chosen.length > TRAY_COLLAPSE_LIMIT;
    const shown = shouldCollapse ? chosen.slice(0, TRAY_COLLAPSED_COUNT) : chosen;
    const nodes: Node[] = [];

    for (const slug of shown) {
      const meta = toolsBySlug.get(slug);
      if (!meta) continue;
      const chip = document.createElement('span');
      chip.className = 'compare-chip';
      chip.dataset.chipSlug = slug;
      if (slug === 'chemdraw' || slug === 'reshiki') chip.classList.add('compare-chip-pinned');
      if (!renderedSet.has(slug)) chip.classList.add('compare-chip-loading');

      const jump = document.createElement('button');
      jump.type = 'button';
      jump.className = 'compare-chip-jump';
      jump.dataset.jumpTool = slug;
      jump.textContent = meta.name;
      jump.title = `Scroll to ${meta.name}`;

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'compare-chip-remove';
      remove.dataset.removeTool = slug;
      remove.setAttribute('aria-label', `Remove ${meta.name} from comparison`);
      remove.title = `Remove ${meta.name}`;
      remove.textContent = '×';

      chip.append(jump, remove);
      nodes.push(chip);
    }

    if (shouldCollapse) {
      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'compare-chip-more';
      more.dataset.trayToggle = 'expand';
      more.textContent = `+${chosen.length - TRAY_COLLAPSED_COUNT} more`;
      nodes.push(more);
    } else if (trayExpanded && chosen.length > TRAY_COLLAPSE_LIMIT) {
      const less = document.createElement('button');
      less.type = 'button';
      less.className = 'compare-chip-more';
      less.dataset.trayToggle = 'collapse';
      less.textContent = 'Show fewer';
      nodes.push(less);
    }

    trayList.replaceChildren(...nodes);

    if (restoreSelector) {
      const target = trayList.querySelector<HTMLElement>(restoreSelector);
      if (target) target.focus({ preventScroll: true });
    }
  }

  function updatePickerCounts() {
    const selectedTotal = allToolsByRank.reduce((sum, meta) => sum + (meta.input.checked ? 1 : 0), 0);
    if (toolCount) toolCount.textContent = String(selectedTotal);
    if (pickerCount) {
      pickerCount.textContent = String(selectedTotal);
      pickerCount.hidden = selectedTotal === 0;
    }
    const selectedTabBadge = pickerMenu?.querySelector<HTMLElement>('[data-picker-tab-count="selected"]');
    if (selectedTabBadge) selectedTabBadge.textContent = String(selectedTotal);
  }

  function filterPickerList() {
    const query = normalizeSearch(pickerSearch?.value ?? '');
    let visible = 0;
    for (const meta of allToolsByRank) {
      const matchesTab =
        pickerTab === 'all' || (pickerTab === 'selected' ? meta.input.checked : meta.tested);
      const matchesQuery = !query || meta.searchName.includes(query) || meta.slug.includes(query);
      const show = matchesTab && matchesQuery;
      meta.item.hidden = !show;
      if (show) visible++;
    }
    if (pickerEmpty) {
      pickerEmpty.hidden = visible > 0;
      pickerEmpty.textContent =
        pickerTab === 'selected' && !query
          ? 'No tools are selected.'
          : query
            ? `No tools match “${pickerSearch?.value.trim()}”.`
            : 'No tools in this view.';
    }
    if (pickerMatchInfo) {
      pickerMatchInfo.textContent = `${visible} shown`;
    }
  }

  function refreshSelectedPicker(changedInput?: HTMLInputElement | null) {
    if (pickerTab !== 'selected') return;
    let nextFocus: HTMLElement | null = null;
    if (changedInput && !changedInput.checked && document.activeElement === changedInput) {
      const visibleInputs = toolInputs.filter((input) => !toolsBySlug.get(input.value)?.item.hidden);
      const idx = visibleInputs.indexOf(changedInput);
      if (idx >= 0) {
        nextFocus = visibleInputs[idx + 1] ?? visibleInputs[idx - 1] ?? pickerSearch ?? null;
      }
    }
    filterPickerList();
    if (nextFocus) nextFocus.focus({ preventScroll: true });
  }

  function updatePickerPopAlignment() {
    if (!pickerMenu || !pickerMenu.open || !bar) return;
    const barRect = bar.getBoundingClientRect();
    const summaryRect = (pickerMenu.querySelector('summary') ?? pickerMenu).getBoundingClientRect();
    // Right-aligning a 352px popover under Pick tools clips left when Pick tools wraps onto a new row.
    const needsBarAnchor = window.innerWidth < 768 || summaryRect.right - barRect.left < 368;
    if (needsBarAnchor) pickerMenu.dataset.popAnchor = 'bar';
    else delete pickerMenu.dataset.popAnchor;
  }

  function fitPickerPopover(allowScroll: boolean, immediateScroll = false) {
    if (!pickerMenu || !pickerMenu.open) return;
    const pop = pickerMenu.querySelector<HTMLElement>('.compare-picker-pop');
    if (!pop) return;
    const summary = pickerMenu.querySelector<HTMLElement>('summary') ?? pickerMenu;
    const vv = window.visualViewport;
    const viewportHeight = vv?.height ?? window.innerHeight;
    const viewportTop = vv?.offsetTop ?? 0;
    const viewportBottom = viewportTop + viewportHeight;
    const margin = 12;
    const headHeight = pop.querySelector<HTMLElement>('.compare-picker-head')?.getBoundingClientRect().height ?? 128;
    const summaryRect = summary.getBoundingClientRect();
    const popRect = pop.getBoundingClientRect();
    const triggerGap = Math.max(0, popRect.top - summaryRect.top);
    const availableBelow = viewportBottom - popRect.top - margin;
    const maxViewportPop = Math.max(110, viewportHeight - margin * 2);
    const maxBelowTrigger = Math.max(110, viewportHeight - triggerGap - margin * 2);
    const idealMax = Math.min(464, Math.max(Math.round(viewportHeight * 0.72), Math.min(280, maxBelowTrigger)));

    let finalMaxHeight = idealMax;
    if (availableBelow < idealMax) {
      // Reserve room for controls + several rows (~180px of list) while never pushing the trigger above the viewport.
      const desiredHeight = Math.min(idealMax, maxBelowTrigger);
      const minComfortable = Math.min(desiredHeight, Math.max(headHeight + 180, 280));
      let scrollByY = 0;

      if (allowScroll && availableBelow < desiredHeight) {
        const targetHeight = availableBelow < minComfortable ? desiredHeight : Math.min(desiredHeight, availableBelow);
        const neededDelta = Math.max(0, targetHeight - availableBelow);
        const maxScrollUp = Math.max(0, summaryRect.top - viewportTop - margin);
        const maxScrollDown = Math.max(0, document.documentElement.scrollHeight - viewportHeight - window.scrollY);
        scrollByY = Math.min(neededDelta, maxScrollUp, maxScrollDown);
        if (scrollByY > 4) {
          window.scrollBy({
            top: scrollByY,
            behavior: immediateScroll || prefersReducedMotion() ? 'auto' : 'smooth',
          });
        }
      }

      const effectiveAvailable = Math.max(110, Math.min(maxViewportPop, Math.floor(availableBelow + scrollByY)));
      finalMaxHeight = Math.min(idealMax, effectiveAvailable);
    }

    pop.style.setProperty('--picker-max-height', `${finalMaxHeight}px`);
    // If fewer than ~3 option rows fit below the sticky head (e.g., ~180px landscape keyboard viewport),
    // let the entire popover scroll so options remain reachable while keeping search at the top.
    if (finalMaxHeight - headHeight < 120) pickerMenu.dataset.popScroll = 'all';
    else delete pickerMenu.dataset.popScroll;
  }

  function setActiveSection(activeId: string, revealPill = false) {
    for (const [id, btn] of sectionButtons) {
      const isCurrent = id === activeId && !btn.disabled;
      btn.classList.toggle('is-active', isCurrent);
      if (isCurrent) btn.setAttribute('aria-current', 'true');
      else btn.removeAttribute('aria-current');
    }
    if (sectionNav && activeId && (revealPill || activeId !== lastActiveSectionId)) {
      const activeBtn = sectionButtons.get(activeId);
      if (activeBtn && !activeBtn.disabled && sectionNav.scrollWidth > sectionNav.clientWidth + 2) {
        const navLeft = sectionNav.scrollLeft;
        const navRight = navLeft + sectionNav.clientWidth;
        const btnLeft = activeBtn.offsetLeft;
        const btnRight = btnLeft + activeBtn.offsetWidth;
        if (btnLeft < navLeft + 8 || btnRight > navRight - 8) {
          const targetLeft = Math.max(0, btnLeft - 16);
          sectionNav.scrollTo({
            left: targetLeft,
            behavior: prefersReducedMotion() ? 'auto' : 'smooth',
          });
        }
      }
    }
    lastActiveSectionId = activeId;
  }

  function updateScrollUI() {
    if (!wrap || !shell) return;
    if (toolbar) {
      shell.style.setProperty('--compare-toolbar-height', `${toolbar.offsetHeight}px`);
    }
    const maxScrollLeft = Math.max(0, wrap.scrollWidth - wrap.clientWidth);
    const hasOverflow = maxScrollLeft > 4;
    const atStart = wrap.scrollLeft <= 2;
    const atEnd = wrap.scrollLeft >= maxScrollLeft - 2;

    shell.dataset.scrolledLeft = String(hasOverflow && !atStart);
    shell.dataset.scrolledRight = String(hasOverflow && !atEnd);
    shell.dataset.hasOverflow = String(hasOverflow);

    if (scrollLeftBtn) {
      scrollLeftBtn.disabled = !hasOverflow || atStart;
    }
    if (scrollRightBtn) {
      scrollRightBtn.disabled = !hasOverflow || atEnd;
    }

    if (scrollRange) {
      const total = renderedOrder.length;
      if (total === 0) {
        scrollRange.textContent = '0 columns';
      } else if (!hasOverflow) {
        scrollRange.textContent = `${total} ${total === 1 ? 'column' : 'columns'}`;
      } else {
        const wrapRect = wrap.getBoundingClientRect();
        const stickyRight = getStickyHeader().getBoundingClientRect().right;
        const viewportRight = wrapRect.right;
        let firstVisible = 0;
        let lastVisible = 0;
        let bestIdx = 0;
        let bestOverlap = 0;
        for (let i = 0; i < total; i++) {
          const th = headerRow!.children[i + 1];
          if (!th) continue;
          const rect = th.getBoundingClientRect();
          const overlap = Math.min(rect.right, viewportRight) - Math.max(rect.left, stickyRight);
          if (overlap > bestOverlap) {
            bestOverlap = overlap;
            bestIdx = i + 1;
          }
          const minReadable = Math.min(rect.width * 0.5, 64);
          if (overlap >= minReadable) {
            if (firstVisible === 0) firstVisible = i + 1;
            lastVisible = i + 1;
          }
        }
        if (firstVisible === 0 && bestIdx > 0) {
          firstVisible = bestIdx;
          lastVisible = bestIdx;
        }
        scrollRange.textContent =
          firstVisible === 0
            ? `${total} columns`
            : firstVisible === lastVisible
              ? `Column ${firstVisible} of ${total}`
              : `Columns ${firstVisible}–${lastVisible} of ${total}`;
      }
    }

    // Track active vertical section inside #matrix-wrap.
    if (sectionButtons.size > 0) {
      const stickyHeader = getStickyHeader();
      const headerHeight = stickyHeader.getBoundingClientRect().height || 44;
      const wrapTop = wrap.getBoundingClientRect().top + headerHeight + 12;
      const visibleBodies = sectionBodies.filter((b) => !b.hidden);
      const maxScrollTop = Math.max(0, wrap.scrollHeight - wrap.clientHeight);
      let activeId = visibleBodies[0]?.dataset.sectionId ?? '';

      if (pinnedSectionJump) {
        const pinnedBody = visibleBodies.find((b) => b.dataset.sectionId === pinnedSectionJump!.id);
        const nearTarget = Math.abs(wrap.scrollTop - pinnedSectionJump.targetTop) <= 8;
        if (nearTarget) pinnedSectionJump.settled = true;
        if (!pinnedBody || (pinnedSectionJump.settled && !nearTarget) || (!pinnedSectionJump.settled && performance.now() > pinnedSectionJump.expiresAt)) {
          pinnedSectionJump = null;
        } else {
          activeId = pinnedSectionJump.id;
        }
      }

      if (!pinnedSectionJump || activeId !== pinnedSectionJump.id) {
        if (maxScrollTop > 4 && wrap.scrollTop >= maxScrollTop - 2 && visibleBodies.length > 0) {
          activeId = visibleBodies[visibleBodies.length - 1].dataset.sectionId ?? activeId;
        } else {
          for (const body of visibleBodies) {
            if (body.getBoundingClientRect().top <= wrapTop) {
              activeId = body.dataset.sectionId ?? activeId;
            }
          }
        }
      }
      setActiveSection(activeId);
    }
  }

  function scheduleScrollUI() {
    if (scrollRaf) return;
    scrollRaf = requestAnimationFrame(() => {
      scrollRaf = 0;
      updateScrollUI();
    });
  }

  async function fetchFragment(slug: string, signal: AbortSignal): Promise<CompareColumnFragment> {
    const meta = toolsBySlug.get(slug);
    if (!meta || !meta.hash) {
      throw new Error(`No fragment metadata for ${slug}`);
    }

    const url = `${fragmentBase}${meta.slug}.${meta.hash}.json`;
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error(`HTTP ${response.status} for ${slug}`);
    const data = (await response.json()) as CompareColumnFragment;
    if (!data || data.slug !== slug || !Array.isArray(data.cells)) {
      throw new Error(`Invalid fragment payload for ${slug}`);
    }
    return data;
  }

  const loader = createFragmentLoader<CompareColumnFragment>({
    cache: fragmentCache,
    fetchOne: fetchFragment,
    concurrency: FETCH_CONCURRENCY,
    batchSize: INSERT_BATCH_SIZE,
  });

  function setStatus(message: string) {
    if (!statusEl) return;
    statusEl.textContent = message;
    statusEl.hidden = !message;
  }

  function setError(message: string) {
    if (!errorEl || !errorText) return;
    errorText.textContent = message;
    errorEl.hidden = !message;
  }

  function updateEmptyState(chosen: string[]) {
    const noTools = chosen.length === 0;
    if (emptySelection) emptySelection.hidden = !noTools;
    if (emptySelectionText && noTools) {
      emptySelectionText.textContent =
        lastUnknownUrlMessage || 'No tools are currently selected for comparison.';
    }
    if (shell) shell.hidden = noTools;
  }

  async function syncSelection({
    updateUrl = true,
    trayFocusSelector = null,
  }: { updateUrl?: boolean; trayFocusSelector?: string | null } = {}) {
    const chosen = chosenSlugs();
    const chosenSet = new Set(chosen);

    if (updateUrl) {
      // Update URL immediately using replaceState (preserves hash and other params).
      const url = new URL(location.href);
      url.searchParams.set('tools', chosen.join(','));
      if (differences?.checked) url.searchParams.set('diff', '1');
      else url.searchParams.delete('diff');
      history.replaceState(null, '', url);
    }

    updatePickerCounts();
    if (pickerTab === 'selected') filterPickerList();
    setError('');
    updateEmptyState(chosen);

    // Remove deselected columns immediately, then schedule all newly needed columns (cached or uncached)
    // through the frame-paced loader so cumulative DOM insertions stay bounded per animation frame.
    const toRemove = renderedOrder.filter((slug) => !chosenSet.has(slug));
    removeColumns(toRemove);
    updateColspans();
    applyDifferences();
    renderTray(chosen, trayFocusSelector);
    updateScrollUI();

    const needed = chosen.filter((slug) => !renderedSet.has(slug));
    if (needed.length === 0) {
      loader.abort();
      wrap!.setAttribute('aria-busy', 'false');
      setStatus('');
      return;
    }

    wrap!.setAttribute('aria-busy', 'true');
    const uncachedCount = needed.filter((slug) => !fragmentCache.has(slug)).length;
    setStatus(
      uncachedCount > 0
        ? `Loading ${needed.length} ${needed.length === 1 ? 'tool' : 'tools'}…`
        : `Showing ${needed.length} ${needed.length === 1 ? 'tool' : 'tools'}…`,
    );

    const result = await loader.load(needed, {
      onBatch: (batch, { loaded, total }) => {
        insertFragments(batch);
        updateColspans();
        applyDifferences();
        syncTrayLoadingStates();
        updateScrollUI();
        if (loaded < total) {
          setStatus(`Loaded ${loaded} of ${total} tools…`);
        }
      },
      onProgress: ({ loaded, total }) => {
        setStatus(`Loading ${loaded} of ${total} tools…`);
      },
    });

    if (result.aborted) return;

    wrap!.setAttribute('aria-busy', 'false');

    if (result.failed.length > 0) {
      setStatus('');
      const names = result.failed
        .slice(0, 3)
        .map((slug) => toolsBySlug.get(slug)?.name ?? slug)
        .join(', ');
      const suffix = result.failed.length > 3 ? ` and ${result.failed.length - 3} more` : '';
      setError(`Could not load ${names}${suffix}. Check your connection and try again.`);
    } else {
      setStatus('');
    }
  }

  function selectByRule(rule: (input: HTMLInputElement) => boolean, clearUnknownMsg = true) {
    if (clearUnknownMsg) lastUnknownUrlMessage = '';
    for (const meta of allToolsByRank) {
      meta.input.checked = rule(meta.input);
    }
    if (filterEmpty) filterEmpty.hidden = allToolsByRank.some((meta) => meta.input.checked);
    trayExpanded = false;
    void syncSelection();
  }

  function removeTool(slug: string, source: 'header' | 'tray' = 'header') {
    const meta = toolsBySlug.get(slug);
    if (!meta) return;
    lastUnknownUrlMessage = '';

    let focusTarget: HTMLElement | null = null;
    let trayFocusSelector: string | null = null;

    if (source === 'header') {
      const idx = renderedOrder.indexOf(slug);
      const neighborSlug = renderedOrder[idx + 1] ?? renderedOrder[idx - 1];
      if (neighborSlug) {
        focusTarget =
          headerRow!.querySelector<HTMLElement>(`th[data-tool="${neighborSlug}"] a`) ?? null;
      } else {
        focusTarget = pickerMenu?.querySelector<HTMLElement>('summary') ?? null;
      }
    } else if (trayList) {
      const visibleSlugs = [...trayList.querySelectorAll<HTMLElement>('[data-chip-slug]')].map(
        (el) => el.dataset.chipSlug ?? '',
      );
      const idx = visibleSlugs.indexOf(slug);
      const remaining = chosenSlugs().filter((s) => s !== slug);
      if (remaining.length === 0) {
        focusTarget = pickerMenu?.querySelector<HTMLElement>('summary') ?? null;
      } else {
        const nextSlug = visibleSlugs[idx + 1] ?? visibleSlugs[idx - 1] ?? remaining[0];
        trayFocusSelector = nextSlug ? `[data-remove-tool="${nextSlug}"]` : '[data-tray-toggle]';
      }
    }

    meta.input.checked = false;
    if (filterEmpty) filterEmpty.hidden = true;
    void syncSelection({ trayFocusSelector });
    if (focusTarget) focusTarget.focus();
  }

  function getStickyHeader(): HTMLElement {
    return (
      headerRow!.querySelector<HTMLElement>('th.compare-corner')
      ?? (headerRow!.firstElementChild as HTMLElement | null)
      ?? headerRow!
    );
  }

  function columnSnapLeft(th: HTMLElement): number {
    const maxScrollLeft = Math.max(0, wrap!.scrollWidth - wrap!.clientWidth);
    const stickyRight = getStickyHeader().getBoundingClientRect().right;
    const target = Math.round(wrap!.scrollLeft + (th.getBoundingClientRect().left - stickyRight));
    return Math.max(0, Math.min(maxScrollLeft, target));
  }

  function ensureTableVisible(target: HTMLElement, minVisibleBelow = 0) {
    const rect = target.getBoundingClientRect();
    if (rect.top >= 0 && rect.bottom + minVisibleBelow <= window.innerHeight) return;
    const anchor = shell ?? wrap!;
    const top = Math.max(0, window.scrollY + anchor.getBoundingClientRect().top - 16);
    window.scrollTo({
      top,
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    });
  }

  function scrollToTool(slug: string) {
    const th = headerRow!.querySelector<HTMLElement>(`th[data-tool="${slug}"]`);
    if (!th || !wrap) return;
    const behavior = prefersReducedMotion() ? 'auto' : 'smooth';
    ensureTableVisible(getStickyHeader());
    const targetLeft = columnSnapLeft(th);
    wrap.scrollTo({
      left: targetLeft,
      behavior,
    });
    th.classList.remove('compare-col-flash');
    void th.offsetWidth;
    th.classList.add('compare-col-flash');
    setTimeout(() => th.classList.remove('compare-col-flash'), 900);
  }

  function scrollToSection(sectionId: string) {
    const tbody = matrix!.querySelector<HTMLElement>(`tbody[data-section-id="${sectionId}"]`);
    if (!tbody || tbody.hidden || !wrap) return;
    const behavior = prefersReducedMotion() ? 'auto' : 'smooth';
    const stickyHeader = getStickyHeader();
    const headerHeight = stickyHeader.getBoundingClientRect().height || 44;
    const targetTop = Math.max(0, tbody.offsetTop - headerHeight);
    const maxScrollTop = Math.max(0, wrap.scrollHeight - wrap.clientHeight);
    const clampedTop = Math.min(targetTop, maxScrollTop);
    const clampedGap = Math.max(0, targetTop - clampedTop);
    const sectionAllowance = Math.min(96, tbody.getBoundingClientRect().height || 96);
    pinnedSectionJump = {
      id: sectionId,
      targetTop: clampedTop,
      settled: Math.abs(wrap.scrollTop - clampedTop) <= 8,
      expiresAt: performance.now() + 900,
    };
    setActiveSection(sectionId, true);
    ensureTableVisible(stickyHeader, clampedGap + sectionAllowance);
    wrap.scrollTo({
      top: clampedTop,
      behavior,
    });
  }

  const isStarting = (input: HTMLInputElement) => input.dataset.start === 'yes';

  // Wire FilterBar (same interface as homepage).
  const filterBar =
    bar &&
    wireFilterBar(bar, (state) => {
      selectByRule(isFiltering(state) ? (input) => matches(state, input) : isStarting);
    });

  // Top action buttons ("Show all", "Back to the starting 7", plus empty-state buttons).
  document.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-action]') : null;
    if (!target) return;
    const action = target.dataset.action;
    if (action === 'all' || action === 'default') {
      filterBar?.clear();
      selectByRule(action === 'all' ? () => true : isStarting);
    }
  });

  // Tool picker controls: search, tabs, select shown, clear selection.
  pickerSearch?.addEventListener('input', filterPickerList);

  pickerMenu?.addEventListener('toggle', () => {
    const pop = pickerMenu.querySelector<HTMLElement>('.compare-picker-pop');
    if (pickerMenu.open) {
      updatePickerPopAlignment();
      filterPickerList();
      fitPickerPopover(true);
      pickerSearch?.focus({ preventScroll: true });
    } else {
      delete pickerMenu.dataset.popAnchor;
      delete pickerMenu.dataset.popScroll;
      pop?.style.removeProperty('--picker-max-height');
      if (pickerSearch && pickerSearch.value) {
        pickerSearch.value = '';
        pickerTab = 'all';
        pickerMenu.querySelectorAll<HTMLButtonElement>('[data-picker-tab]').forEach((btn) => {
          btn.setAttribute('aria-pressed', String(btn.dataset.pickerTab === 'all'));
        });
        filterPickerList();
      }
    }
  });

  pickerMenu?.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-picker-tab], [data-picker-action]') : null;
    if (!target) return;

    const tab = target.dataset.pickerTab as 'all' | 'selected' | 'tested' | undefined;
    if (tab) {
      pickerTab = tab;
      pickerMenu.querySelectorAll<HTMLButtonElement>('[data-picker-tab]').forEach((btn) => {
        btn.setAttribute('aria-pressed', String(btn.dataset.pickerTab === tab));
      });
      filterPickerList();
      return;
    }

    const action = target.dataset.pickerAction;
    if (action === 'select-shown') {
      lastUnknownUrlMessage = '';
      for (const meta of allToolsByRank) {
        if (!meta.item.hidden) meta.input.checked = true;
      }
      if (filterEmpty) filterEmpty.hidden = true;
      void syncSelection();
    } else if (action === 'clear-all') {
      filterBar?.clear();
      lastUnknownUrlMessage = '';
      for (const meta of allToolsByRank) meta.input.checked = false;
      if (filterEmpty) filterEmpty.hidden = true;
      void syncSelection();
      if (pickerTab === 'selected') filterPickerList();
    }
  });

  picker.addEventListener('change', (event) => {
    lastUnknownUrlMessage = '';
    if (filterEmpty) filterEmpty.hidden = true;
    const changedInput = event.target instanceof HTMLInputElement ? event.target : null;
    refreshSelectedPicker(changedInput);
    void syncSelection();
  });

  differences?.addEventListener('change', () => {
    const url = new URL(location.href);
    if (differences.checked) url.searchParams.set('diff', '1');
    else url.searchParams.delete('diff');
    history.replaceState(null, '', url);
    applyDifferences();
    updateScrollUI();
  });

  // Active tray clicks: jump to column, remove column, expand/collapse.
  tray?.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>('button') : null;
    if (!target) return;
    if (target.dataset.jumpTool) {
      scrollToTool(target.dataset.jumpTool);
    } else if (target.dataset.removeTool) {
      removeTool(target.dataset.removeTool, 'tray');
    } else if (target.dataset.trayToggle) {
      const expanding = target.dataset.trayToggle === 'expand';
      trayExpanded = expanding;
      const chosen = chosenSlugs();
      const focusSelector = expanding && chosen[TRAY_COLLAPSED_COUNT]
        ? `[data-jump-tool="${chosen[TRAY_COLLAPSED_COUNT]}"]`
        : '[data-tray-toggle]';
      renderTray(chosen, focusSelector);
    }
  });

  // Delegated column header remove button.
  matrix.addEventListener('click', (event) => {
    const btn = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('[data-remove-tool]') : null;
    if (!btn?.dataset.removeTool) return;
    removeTool(btn.dataset.removeTool, 'header');
  });

  // Section jump rail.
  sectionNav?.addEventListener('click', (event) => {
    const btn = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('[data-jump-section]') : null;
    if (!btn || btn.disabled || !btn.dataset.jumpSection) return;
    scrollToSection(btn.dataset.jumpSection);
  });

  // Horizontal scroll buttons snap to actual rendered column boundaries past the sticky Feature column.
  const panHorizontal = (direction: -1 | 1) => {
    const maxScrollLeft = Math.max(0, wrap.scrollWidth - wrap.clientWidth);
    if (maxScrollLeft <= 2) return;
    const current = wrap.scrollLeft;
    if ((direction < 0 && current <= 2) || (direction > 0 && current >= maxScrollLeft - 2)) return;

    const wrapRect = wrap.getBoundingClientRect();
    const stickyRight = getStickyHeader().getBoundingClientRect().right;
    const viewportRight = wrapRect.right;
    const visibleWidth = Math.max(1, viewportRight - stickyRight);
    const cols = [...headerRow!.querySelectorAll<HTMLElement>('th[data-tool]')];
    const eps = 2;
    let targetLeft: number;

    if (direction > 0) {
      // Align the first column extending past the right edge (and starting past the sticky column) flush with stickyRight.
      const next = cols.find((th) => {
        const rect = th.getBoundingClientRect();
        return rect.right > viewportRight + eps && rect.left > stickyRight + eps;
      });
      targetLeft = next ? columnSnapLeft(next) : maxScrollLeft;
    } else {
      // Find the rightmost column clipped or hidden behind the sticky column, then step as far left
      // as keeps that column fully visible (or align it directly on very narrow screens).
      let anchorIdx = -1;
      for (let i = 0; i < cols.length; i++) {
        if (cols[i].getBoundingClientRect().left < stickyRight - eps) anchorIdx = i;
        else break;
      }
      if (anchorIdx < 0) {
        targetLeft = 0;
      } else {
        const anchorRight = cols[anchorIdx].getBoundingClientRect().right;
        let chosen = cols[anchorIdx];
        for (let i = 0; i <= anchorIdx; i++) {
          if (anchorRight - cols[i].getBoundingClientRect().left <= visibleWidth + eps) {
            chosen = cols[i];
            break;
          }
        }
        targetLeft = columnSnapLeft(chosen);
      }
    }

    if (direction > 0 && targetLeft <= current + 1) targetLeft = maxScrollLeft;
    if (direction < 0 && targetLeft >= current - 1) targetLeft = 0;

    wrap.scrollTo({
      left: Math.max(0, Math.min(maxScrollLeft, targetLeft)),
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    });
  };
  scrollLeftBtn?.addEventListener('click', () => panHorizontal(-1));
  scrollRightBtn?.addEventListener('click', () => panHorizontal(1));

  // Retry failed fragment fetches.
  retryBtn?.addEventListener('click', () => {
    void syncSelection({ updateUrl: false });
  });

  wrap.addEventListener('wheel', () => { pinnedSectionJump = null; }, { passive: true });
  wrap.addEventListener('touchstart', () => { pinnedSectionJump = null; }, { passive: true });
  wrap.addEventListener('scroll', scheduleScrollUI, { passive: true });
  if (typeof ResizeObserver !== 'undefined') {
    const observer = new ResizeObserver(() => scheduleScrollUI());
    observer.observe(wrap);
    if (toolbar) observer.observe(toolbar);
  }
  window.addEventListener(
    'resize',
    () => {
      scheduleScrollUI();
      updatePickerPopAlignment();
      fitPickerPopover(false);
    },
    { passive: true },
  );
  window.visualViewport?.addEventListener('resize', () => {
    if (!pickerMenu?.open) return;
    updatePickerPopAlignment();
    const focusedInsidePicker =
      document.activeElement instanceof Node && pickerMenu.contains(document.activeElement);
    fitPickerPopover(focusedInsidePicker, true);
  });

  // Apply initial URL state (?tools= and optional ?diff=1).
  const params = new URLSearchParams(location.search);
  const hasCustomToolsParam = params.has('tools');
  if (params.get('diff') === '1' && differences) {
    differences.checked = true;
  }
  if (hasCustomToolsParam) {
    const rawList = (params.get('tools') ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const wanted = new Set(rawList);
    let matched = 0;
    for (const meta of allToolsByRank) {
      const check = wanted.has(meta.slug);
      meta.input.checked = check;
      if (check) matched++;
    }
    if (rawList.length > 0 && matched === 0) {
      lastUnknownUrlMessage = 'None of the tools in this link match a compared tool.';
    }
  }

  // Preserve custom ?tools= query order (and clean /compare/ URL) until the user's first change.
  void syncSelection({ updateUrl: false });
}
