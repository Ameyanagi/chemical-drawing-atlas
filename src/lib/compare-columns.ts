import { createHash } from 'node:crypto';
import { href } from './paths';
import {
  canvasFromRun,
  canvasZoom,
  captureOf,
  downloadSize,
  drawingZoom,
  featureEngine,
  featureOf,
  features,
  firstCommit,
  groups,
  historyLabel,
  installedSize,
  isTested,
  licenseShort,
  mainLanguage,
  markKey,
  markLabels,
  measuredNote,
  memoryUse,
  molecules,
  notRunReason,
  otherLanguages,
  planTag,
  plansLabel,
  platformNames,
  proofOf,
  reliesOn,
  rendererFeatures,
  rendererLabel,
  starsCount,
  starsDate,
  thirdPartyLibraries,
  thirdPartySummary,
  type Fixture,
  type Tool,
} from './tools';

export const STARTING_SLUGS = [
  'chemdraw',
  'reshiki',
  'moldraw',
  'octet-draw',
  'chemdraft',
  'ketcher',
  'marvin-js',
] as const;

export const STARTING_SET = new Set<string>(STARTING_SLUGS);

const NOT_PUBLISHED = 'Not published';

const escHtml = (value: string) =>
  value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

// Match Astro's attribute escaping so ampersands and quotes remain consistent across SSR and fragments.
const escAttr = (value: string) =>
  value.replaceAll('&', '&#38;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

const renderAttrs = (attrs: Record<string, string | undefined>) =>
  Object.entries(attrs)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => ` ${key}="${escAttr(value!)}"`)
    .join('');

const formatDay = (date: string) => {
  const parsed = new Date(date);
  return Number.isNaN(parsed.getTime())
    ? date
    : parsed.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
};

const sameVersion = (a: string, b: string) =>
  a.replace(/^v/i, '').trim().toLowerCase() === b.replace(/^v/i, '').trim().toLowerCase();

function runNote(tool: Tool) {
  const { hands } = tool;
  if (!hands) return null;
  const build = hands.testedVersion;
  const date = formatDay(hands.testedOn);
  if (!isTested(tool)) return `Could not test ${build ? `${build} ` : ''}on ${date}`;
  const verb = hands.captures.some((capture) => capture.result === 'ok' && capture.image) ? 'Drawn' : 'Ran';
  return build && !(tool.version.name && sameVersion(build, tool.version.name))
    ? `${verb} with ${build} on ${date}`
    : `${verb} on ${date}`;
}

function versionCell(tool: Tool) {
  const { name, date, source, checkedOn, current } = tool.version;
  return {
    prefix: name && current === false ? 'Last known ' : null,
    label: name ?? 'Version unconfirmed',
    hasName: Boolean(name),
    href: source?.startsWith('http') ? source : null,
    dates: [name && date && `released ${formatDay(date)}`, checkedOn && `checked ${formatDay(checkedOn)}`]
      .filter(Boolean)
      .join(', '),
    note: runNote(tool),
  };
}

interface FactRowDef {
  id: string;
  label: string;
  value: (tool: Tool) => string;
  source?: (tool: Tool) => string | null | undefined;
  detail?: (tool: Tool) => string | null | undefined;
}

const FACT_SECTIONS: { id: string; title: string; shortTitle: string; note?: string; rows: FactRowDef[] }[] = [
  {
    id: 'built',
    title: 'How it is built',
    shortTitle: 'Built with',
    rows: [
      { id: 'fact:renderer', label: 'Renderer', value: rendererLabel, source: (tool) => tool.renderer?.source },
      { id: 'fact:main-language', label: 'Main language', value: mainLanguage },
      { id: 'fact:other-languages', label: 'Other languages', value: otherLanguages },
      {
        id: 'fact:interface-framework',
        label: 'Interface framework',
        value: (tool) => tool.engine.ui ?? NOT_PUBLISHED,
        source: (tool) => tool.engine.source,
      },
    ],
  },
  {
    id: 'engines',
    title: 'Library behind each feature',
    shortTitle: 'Feature engines',
    rows: rendererFeatures.map((id) => ({
      id: `engine:${id}`,
      label: features.find((feature) => feature.id === id)?.name ?? id,
      value: (tool: Tool) => featureEngine(tool, id),
      source: (tool: Tool) => featureOf(tool, id).engine?.source,
    })),
  },
  {
    id: 'practical',
    title: 'Price, license, size and memory',
    shortTitle: 'Price & memory',
    note: measuredNote,
    rows: [
      { id: 'fact:runs-on', label: 'Runs on', value: (tool) => platformNames(tool).join(', ') || NOT_PUBLISHED },
      { id: 'fact:price', label: 'Price', value: (tool) => tool.price.text, source: (tool) => tool.price.source },
      { id: 'fact:plans', label: 'Plans', value: (tool) => plansLabel(tool) ?? 'One plan, or none' },
      { id: 'fact:license', label: 'License', value: licenseShort, source: (tool) => tool.license.source },
      {
        id: 'fact:third-party',
        label: 'Third-party licenses',
        value: thirdPartySummary,
        source: (tool) => tool.thirdParty.source ?? tool.thirdParty.notice,
        detail: thirdPartyLibraries,
      },
      { id: 'fact:download-size', label: 'Download size', value: downloadSize },
      { id: 'fact:installed-size', label: 'Installed size', value: installedSize },
      { id: 'fact:memory-idle', label: 'Memory at idle', value: (tool) => memoryUse(tool, 'idleMb') },
      { id: 'fact:memory-paclitaxel', label: 'Memory with paclitaxel', value: (tool) => memoryUse(tool, 'paclitaxelMb') },
    ],
  },
];

function renderFactCell(row: FactRowDef, tool: Tool) {
  const source = row.source?.(tool);
  const detail = row.detail?.(tool);
  const val = row.value(tool);
  const main = source?.startsWith('http')
    ? `<a href="${escAttr(source)}">${escHtml(val)}</a>`
    : escHtml(val);
  return `${main}${detail ? `<span class="cell-note">${escHtml(detail)}</span>` : ''}`;
}

function renderCanvasCell(tool: Tool, mode: 'light' | 'dark', className = 'h-24 w-36') {
  const zoom = canvasZoom(tool, mode);
  const fromRun = zoom ? canvasFromRun(tool, mode) : null;
  const absent = tool.hands?.themes ? `No ${mode} mode` : mode === 'dark' ? 'Not checked yet' : 'No screenshot';
  const reason = tool.id === 'p01' ? 'Its license bars showing the interface' : tool.hands?.ran ? absent : notRunReason(tool);
  if (zoom) {
    const cls = ['hover:bg-silica block no-underline', fromRun ? 'relative' : '', className].filter(Boolean).join(' ');
    const alt = `${tool.name} main canvas, ${mode} mode${fromRun ? `, screenshot from ${fromRun.replace(/\.$/, '')}` : ''}`;
    const badge = fromRun
      ? `<span class="bg-paper text-muted absolute bottom-0 left-0 px-1 text-[0.7rem] leading-tight" title="${escAttr(`Screenshot from ${fromRun.replace(/\.$/, '')}`)}" aria-hidden="true">Earlier run</span>`
      : '';
    return `<a class="${escAttr(cls)}" href="${escAttr(href(`tools/${tool.slug}/`))}"${renderAttrs(zoom)}><img class="size-full object-contain" src="${escAttr(zoom['data-zoom'])}" loading="lazy" decoding="async" alt="${escAttr(alt)}">${badge}</a>`;
  }
  const cls = ['bg-silica text-muted flex items-center justify-center px-2 text-center text-[0.8rem] leading-tight', className]
    .filter(Boolean)
    .join(' ');
  return `<p class="${escAttr(cls)}">${escHtml(reason)}</p>`;
}

function renderSpecimenCompact(tool: Tool, fixture: Fixture) {
  const capture = captureOf(tool, fixture);
  const moleculeName = { simple: 'caffeine', complex: 'paclitaxel', threed: 'cholesterol' }[fixture];
  const fallback = capture?.result === 'unsupported'
    ? (fixture === 'threed' ? 'No 3D view' : 'Could not load this input')
    : `Could not show ${moleculeName}`;
  const reason = tool.hands?.ran ? capture?.note ?? fallback : notRunReason(tool);
  if (capture?.image) {
    const alt = `${moleculeName} as drawn by ${tool.name} with default settings`;
    return `<img class="size-full object-contain" style="--i:0" src="${escAttr(href(capture.image))}" loading="lazy" decoding="async" alt="${escAttr(alt)}">`;
  }
  return `<p class="text-muted flex size-full items-center justify-center text-center bg-silica px-2 text-[0.8rem] leading-tight" title="${escAttr(reason)}"><span class="line-clamp-4">${escHtml(reason)}</span></p>`;
}

function renderThumbCell(tool: Tool, fixture: Fixture, className = 'h-24 w-36') {
  const zoom = drawingZoom(tool, fixture);
  const inner = renderSpecimenCompact(tool, fixture);
  if (zoom) {
    return `<a class="${escAttr(`hover:bg-silica block no-underline ${className}`)}" href="${escAttr(href(`tools/${tool.slug}/`))}"${renderAttrs(zoom)}>${inner}</a>`;
  }
  return `<div class="${escAttr(className)}">${inner}</div>`;
}

function renderMarkCell(tool: Tool, featureId: string) {
  const value = featureOf(tool, featureId);
  const proof = proofOf(tool, featureId);
  const plan = planTag(tool, featureId);
  const key = markKey(value);
  const label = value.note ? `${markLabels[key]}: ${value.note}` : markLabels[key];
  const sentence = /[.!?]$/.test(label) ? label : `${label}.`;
  const image = proof?.zoom?.['data-zoom'];
  const action = proof?.href.startsWith('http') ? 'Opens the cited page.' : 'Opens the screenshot.';
  const earlier = value.testedVersion && ['tested', 'ui'].includes(value.evidence)
    ? `${value.evidence === 'ui' ? 'Seen' : 'Tested'} on ${value.testedVersion}`
    : null;

  let out = proof
    ? `<a class="mark-link" href="${escAttr(proof.href)}" title="${escAttr(`${sentence} ${action}`)}"${proof.zoom ? renderAttrs(proof.zoom) : ''}><span class="mark mark-${key}"></span><span class="sr-only">${escHtml(`${sentence} ${action}`)}</span>${image ? `<img class="mark-thumb" src="${escAttr(image)}" loading="lazy" decoding="async" alt="">` : ''}</a>`
    : `<span class="mark mark-${key}" title="${escAttr(label)}"></span><span class="sr-only">${escHtml(label)}</span>`;

  if (plan) {
    const cls = value.planLevel === 'paid' ? 'plan-tag plan-paid' : 'plan-tag';
    out += `<span class="${cls}">${escHtml(plan)}</span>`;
  }
  if (value.status === 'partial') {
    out += `<span class="mark-reason" aria-hidden="true">${escHtml(value.note ?? '')}</span>`;
  }
  if (earlier) {
    out += `<span class="text-muted mt-1 block text-[0.75rem] leading-snug">${escHtml(earlier)}</span>`;
  }
  if (featureId === 'embed' && Boolean(tool.embedding?.methods.length)) {
    const extra = value.status === 'yes' && tool.embedding?.limit ? `. ${tool.embedding.limit}` : '';
    out += `<span class="cell-note">${escHtml(`${tool.embedding!.methods.join(', ')}${extra}`)}</span>`;
  }
  return out;
}

export interface CompareRowDef {
  id: string;
  index: number;
  label: string;
  href?: string;
  title?: string;
  headerBold?: boolean;
  cellClass: string;
  featureId?: string;
  render: (tool: Tool) => string;
}

export interface CompareSectionDef {
  id: string;
  title?: string;
  shortTitle: string;
  note?: string;
  isFeatureGroup?: boolean;
  rows: CompareRowDef[];
}

function buildCompareSections(): { sections: CompareSectionDef[]; rows: CompareRowDef[] } {
  const sections: CompareSectionDef[] = [];
  const allRows: CompareRowDef[] = [];
  const pushRow = (def: Omit<CompareRowDef, 'index'>): CompareRowDef => {
    const row: CompareRowDef = { ...def, index: allRows.length };
    allRows.push(row);
    return row;
  };

  sections.push({
    id: 'overview',
    shortTitle: 'Overview',
    rows: [
      pushRow({
        id: 'meta:github',
        label: 'GitHub',
        headerBold: true,
        cellClass: 'min-w-40 text-[0.9rem]',
        render: (tool) =>
          tool.github
            ? `<a class="font-semibold" href="${escAttr(tool.github.url)}">${escHtml(starsCount(tool) ?? 'Repository')}</a> ${escHtml(starsDate(tool) ?? '')}<span class="cell-note">${escHtml(tool.github.url.replace('https://github.com/', ''))}</span>`
            : 'No public repository',
      }),
      pushRow({
        id: 'meta:first-commit',
        label: 'First commit',
        headerBold: true,
        cellClass: 'min-w-40 text-[0.9rem]',
        render: (tool) => {
          const fc = firstCommit(tool) ?? 'Not public';
          const hist = historyLabel(tool);
          return `${escHtml(fc)}${hist ? `<span class="cell-note">${escHtml(hist)}</span>` : ''}`;
        },
      }),
      pushRow({
        id: 'meta:relies-on',
        label: 'Relies on',
        headerBold: true,
        cellClass: 'min-w-40 text-[0.9rem]',
        render: (tool) => {
          const val = reliesOn(tool);
          const main = tool.builtOn?.source?.startsWith('http')
            ? `<a href="${escAttr(tool.builtOn.source)}">${escHtml(val)}</a>`
            : escHtml(val);
          return `${main}${tool.builtOn?.note ? `<span class="cell-note">${escHtml(tool.builtOn.note)}</span>` : ''}`;
        },
      }),
      pushRow({
        id: 'meta:version',
        label: 'Version',
        headerBold: true,
        cellClass: 'min-w-40 text-[0.9rem] [overflow-wrap:anywhere]',
        render: (tool) => {
          const cell = versionCell(tool);
          const prefix = cell.prefix ? escHtml(cell.prefix) : '';
          const cls = cell.hasName ? ' class="font-semibold"' : '';
          const label = cell.href
            ? `<a${cls} href="${escAttr(cell.href)}">${escHtml(cell.label)}</a>`
            : `<span${cls}>${escHtml(cell.label)}</span>`;
          const dates = cell.dates ? `, ${escHtml(cell.dates)}` : '';
          const note = cell.note ? `<span class="cell-note">${escHtml(cell.note)}</span>` : '';
          return `${prefix}${label}${dates}${note}`;
        },
      }),
    ],
  });

  sections.push({
    id: 'drawings',
    title: 'Main canvas and default drawings',
    shortTitle: 'Drawings',
    rows: [
      ...(['light', 'dark'] as const).map((mode) =>
        pushRow({
          id: `canvas:${mode}`,
          label: `Main canvas, ${mode} mode`,
          cellClass: '',
          render: (tool) => renderCanvasCell(tool, mode),
        }),
      ),
      ...molecules.map((molecule) =>
        pushRow({
          id: `molecule:${molecule.id}`,
          label: molecule.label,
          cellClass: '',
          render: (tool) => renderThumbCell(tool, molecule.id),
        }),
      ),
    ],
  });

  for (const section of FACT_SECTIONS) {
    sections.push({
      id: section.id,
      title: section.title,
      shortTitle: section.shortTitle,
      note: section.note,
      rows: section.rows.map((row) =>
        pushRow({
          id: row.id,
          label: row.label,
          cellClass: 'min-w-40 text-[0.9rem]',
          render: (tool) => renderFactCell(row, tool),
        }),
      ),
    });
  }

  for (const group of groups) {
    sections.push({
      id: `group-${group.id}`,
      title: group.name,
      shortTitle: group.name,
      isFeatureGroup: true,
      rows: features
        .filter((feature) => feature.group === group.id)
        .map((feature) =>
          pushRow({
            id: `feature:${feature.id}`,
            label: feature.name,
            href: href(`features/${feature.id}/`),
            title: feature.test,
            cellClass: '',
            featureId: feature.id,
            render: (tool) => renderMarkCell(tool, feature.id),
          }),
        ),
    });
  }

  return { sections, rows: allRows };
}

export const COMPARE_SCHEMA = buildCompareSections();

export function renderToolHeader(tool: Tool) {
  return `<div class="compare-col-head"><a class="no-underline" href="${escAttr(href(`tools/${tool.slug}/`))}">${escHtml(tool.name)}</a><button class="compare-col-remove" type="button" data-remove-tool="${escAttr(tool.slug)}" aria-label="${escAttr(`Remove ${tool.name} from comparison`)}" title="${escAttr(`Remove ${tool.name}`)}">&times;</button></div>`;
}

export interface CompareColumnFragment {
  slug: string;
  name: string;
  header: string;
  cells: string[];
  values: Record<string, string>;
}

export interface BuiltCompareFragment {
  slug: string;
  hash: string;
  file: string;
  url: string;
  payload: string;
  fragment: CompareColumnFragment;
}

export function buildToolFragment(tool: Tool): BuiltCompareFragment {
  const cells = COMPARE_SCHEMA.rows.map((row) => row.render(tool));
  const values: Record<string, string> = {};
  for (const feature of features) {
    values[feature.id] = featureOf(tool, feature.id).status;
  }
  const fragment: CompareColumnFragment = {
    slug: tool.slug,
    name: tool.name,
    header: renderToolHeader(tool),
    cells,
    values,
  };
  const payload = JSON.stringify(fragment);
  const hash = createHash('sha256').update(payload).digest('hex').slice(0, 10);
  const file = `${tool.slug}.${hash}`;
  return {
    slug: tool.slug,
    hash,
    file,
    url: href(`data/compare/${file}.json`),
    payload,
    fragment,
  };
}
