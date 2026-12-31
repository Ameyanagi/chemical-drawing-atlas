import { getCollection, type CollectionEntry } from 'astro:content';
import catalog from '../data/features.json';
import { href } from './paths';

export type Tool = CollectionEntry<'tools'>['data'];
export type Fixture = 'simple' | 'complex' | 'threed';
export type Feature = Tool['features'][string];

export const { groups, features } = catalog;

import { molecules as details } from './molecules';

export const molecules: { id: Fixture; label: string; detail: string }[] = [
  { id: 'simple', label: 'Caffeine', detail: details.simple },
  { id: 'complex', label: 'Paclitaxel', detail: details.complex },
  { id: 'threed', label: 'Cholesterol in 3D', detail: details.threed },
];

export async function loadTools(): Promise<Tool[]> {
  const entries = await getCollection('tools');
  return entries.map((entry) => entry.data).sort((a, b) => a.rank - b.rank);
}

export const emptyFeature: Feature = { status: 'unknown', evidence: 'none', source: null, note: null };
export const featureOf = (tool: Tool, id: string): Feature => tool.features[id] ?? emptyFeature;

export const markLabels = {
  tested: 'Yes, tested by running it',
  seen: 'Yes, seen in the app',
  docs: 'Yes, according to the manual or source code',
  partial: 'Partly',
  no: 'No',
  unknown: 'Not established',
};

export const markKey = (feature: Feature): keyof typeof markLabels =>
  feature.status === 'yes' ? (feature.evidence === 'tested' ? 'tested' : feature.evidence === 'ui' ? 'seen' : 'docs') : feature.status;

export const featureResultLabel = (feature: Feature) =>
  feature.status === 'yes' && feature.evidence === 'source'
    ? 'Yes, confirmed in source code'
    : feature.status === 'yes' && feature.evidence === 'docs'
      ? 'Yes, according to the manual'
      : markLabels[markKey(feature)];

/** The manual page behind a claim, or the tool's general manual when no page was cited. */
export function manualFor(tool: Tool, id: string) {
  const { source } = featureOf(tool, id);
  if (source?.startsWith('http')) return { url: source, exact: true };
  return tool.docs ? { url: tool.docs, exact: false } : null;
}

const zoomData = (image: string, title: string, caption: string, manual?: string | null) => ({
  'data-zoom': href(image), 'data-zoom-title': title, 'data-zoom-caption': caption, ...(manual ? { 'data-zoom-manual': manual } : {}),
});

/** Enlarges a feature screenshot in place. */
export function shotZoom(tool: Tool, id: string) {
  const value = featureOf(tool, id);
  const { shot, status, note } = value;
  if (!shot) return undefined;
  const name = features.find((feature) => feature.id === id)?.name;
  const parts = [
    status === 'partial' && note ? `Partly: ${note}` : null,
    shot.caption,
    ...shotProvenance(tool, value).map((line) => `${line}.`),
  ];
  return zoomData(shot.image, `${name} in ${tool.name}`, parts.filter(Boolean).join(' '), manualFor(tool, id)?.url);
}

/** Describes how a molecule was supplied; coordinate files do not test the tool's own 2D layout. */
export function inputNote(input: string) {
  switch (input.toLowerCase()) {
    case 'smiles': return 'from SMILES';
    case 'mol':
    case 'sdf': return `from ${input.toUpperCase()} (supplied coordinates, not its own layout)`;
    case 'lookup': return 'from PubChem lookup';
    case 'cml': return 'from CML (supplied coordinates, not its own layout)';
    case 'chemmd': return 'from ChemMD (transcribed MOL coordinates, not its own layout)';
    default: return `from ${input}`;
  }
}

/** Enlarges a default drawing in place. */
export function drawingZoom(tool: Tool, fixture: Fixture) {
  const capture = captureOf(tool, fixture);
  if (!capture?.image) return undefined;
  const summary = [
    drawingRunLabel(tool) ?? testedVersion(tool),
    tool.drawingStyle && `${tool.drawingStyle} style`,
    capture.input && inputNote(capture.input),
    captureCheckText(capture),
  ].filter(Boolean).join(', ');
  const caption = capture.note ? (summary ? `${summary}. ${capture.note}` : capture.note) : summary;
  const label = molecules.find((molecule) => molecule.id === fixture)?.label;
  return zoomData(capture.image, `${label} in ${tool.name}`, caption, tool.docs);
}

/** The main canvas in one appearance. Uses canvasLight when set, falling back to the plain capture unless light mode is absent. */
export function canvasImage(tool: Tool, mode: 'light' | 'dark') {
  const { canvas, canvasLight, canvasDark, themes } = tool.hands ?? {};
  if (mode === 'dark') return canvasDark ?? null;
  return canvasLight ?? (themes?.light === false ? null : canvas ?? null);
}

export const canvasFromRun = (tool: Tool, mode: 'light' | 'dark' = 'light') =>
  tool.hands?.canvasFromRun?.[mode] ?? null;

export const shotFromRun = (tool: Tool, feature: string | Feature) =>
  (typeof feature === 'string' ? featureOf(tool, feature) : feature).shot?.fromRun ?? null;

/** Enlarges a main canvas screenshot in place. */
export function canvasZoom(tool: Tool, mode: 'light' | 'dark' = 'light') {
  const image = canvasImage(tool, mode);
  if (!image) return undefined;
  const fromRun = canvasFromRun(tool, mode);
  const currentRun = drawingRunLabel(tool) ?? `${testedVersion(tool)}${tool.hands?.platform ? `, on ${tool.hands.platform}` : ''}`;
  const caption = fromRun
    ? `Screenshot from ${fromRun.replace(/\.$/, '')}.`
    : `${currentRun}.`;
  return zoomData(image, `${tool.name} main canvas, ${mode} mode`, caption, tool.docs);
}

/** A dated attempt that stopped at an access gate before any editor ran, or null. */
export function accessCheck(tool: Tool) {
  const { hands } = tool;
  if (!hands || hands.ran || !hands.accessNote) return null;
  return { note: hands.accessNote, failure: hands.failure, testedOn: hands.testedOn, platform: hands.platform };
}

/** Why a tool has no result of ours to show. */
export function notRunReason(tool: Tool) {
  const access = accessCheck(tool);
  if (access) return access.note;
  if (tool.hands?.failure && /sign|log.?in|account|regist|purchase/i.test(tool.hands.failure)) return 'Needs an account or a purchase';
  if (tool.hands) return tool.hands.route === 'hosted' ? 'Would not load for us' : 'Would not run on our Mac';
  if (tool.license.kind === 'commercial') return 'Paid, checked from the manual';
  return !tool.platforms.macos && !tool.platforms.web ? `Needs ${platformNames(tool).join(' or ') || 'another system'}` : 'Not run yet';
}

/** Where a mark leads: a hands-on claim opens its screenshot, anything else its manual. */
export function proofOf(tool: Tool, id: string) {
  const { status, evidence, shot } = featureOf(tool, id);
  if (status === 'unknown') return undefined;
  if (shot && ['tested', 'ui'].includes(evidence)) return { href: href(`shots/${tool.slug}/${id}/`), zoom: shotZoom(tool, id) };
  const url = manualFor(tool, id)?.url;
  return url ? { href: url } : undefined;
}

export const coverage = (tool: Tool) =>
  features.filter((feature) => ['yes', 'partial'].includes(featureOf(tool, feature.id).status)).length;

export const captureOf = (tool: Tool, fixture: Fixture) =>
  tool.hands?.captures.find((capture) => capture.fixture === fixture);

export const isTested = (tool: Tool) => tool.hands?.ran === true;

export const hasDrawingEvidence = (tool: Tool) =>
  Boolean(canvasImage(tool, 'light') || canvasImage(tool, 'dark') || tool.hands?.captures.some((capture) => capture.image || capture.structure || captureCheckText(capture)));

const seenOn = (date: string) => {
  const parsed = new Date(date);
  return Number.isNaN(parsed.getTime()) ? date : parsed.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
};

export const testedVersion = (tool: Tool) =>
  tool.hands?.testedVersion ?? (tool.hands?.ran ? (tool.hands.route === 'hosted' ? `Hosted, ${seenOn(tool.hands.testedOn)}` : seenOn(tool.hands.testedOn)) : tool.version.name);

/** Version, date and platform of the recorded hands-on run (without duplicating the date for hosted/unversioned runs). */
export function drawingRunLabel(tool: Tool): string | null {
  if (!tool.hands?.ran) return null;
  const version = testedVersion(tool);
  const date = tool.hands.testedOn ? seenOn(tool.hands.testedOn) : null;
  const when = version && date && !version.includes(date) && !version.includes(tool.hands.testedOn)
    ? `${version} on ${date}`
    : (version ?? date);
  return [when, tool.hands.platform].filter(Boolean).join(', ') || null;
}

/** Hands-on version only when the feature itself has tested or UI evidence from an explicit version or recorded run. */
export function featureTestedVersion(tool: Tool, feature: string | Feature): string | null {
  const value = typeof feature === 'string' ? featureOf(tool, feature) : feature;
  if (!['tested', 'ui'].includes(value.evidence)) return null;
  if (value.testedVersion) return value.testedVersion;
  return isTested(tool) ? testedVersion(tool) : null;
}

/** Plain-English provenance for a hands-on feature claim (never labels docs, source, or UI sightings as a test). */
export function featureCheckLabel(tool: Tool, feature: string | Feature): string | null {
  const value = typeof feature === 'string' ? featureOf(tool, feature) : feature;
  const version = featureTestedVersion(tool, value);
  if (!version) return null;
  return value.evidence === 'ui' ? `Seen in the app on ${version}` : `Tested on ${version}`;
}

/** Known run provenance of a feature screenshot: explicit fromRun first, else the current recorded run if not superseded by an older feature version. */
export function shotContext(tool: Tool, feature: string | Feature): string | null {
  const value = typeof feature === 'string' ? featureOf(tool, feature) : feature;
  if (!value.shot) return null;
  if (value.shot.fromRun) return value.shot.fromRun;
  if (value.testedVersion && value.testedVersion !== testedVersion(tool)) return value.testedVersion;
  return drawingRunLabel(tool);
}

const matchesVersion = (run: string, version: string) =>
  run === version || run.startsWith(`${version} `) || run.startsWith(`${version},`);

/** Concise provenance lines for a feature screenshot, preserving full run date/platform without repeating identical versions. */
export function shotProvenance(tool: Tool, feature: string | Feature): string[] {
  const value = typeof feature === 'string' ? featureOf(tool, feature) : feature;
  if (!value.shot) return [];
  const version = featureTestedVersion(tool, value);
  const verb = value.evidence === 'ui' ? 'Seen in the app' : 'Tested';
  const fromRun = value.shot.fromRun?.replace(/\.$/, '') ?? null;
  const historical = Boolean(value.testedVersion && value.testedVersion !== testedVersion(tool));

  if (!version) {
    const context = fromRun ?? shotContext(tool, value)?.replace(/\.$/, '') ?? null;
    return context ? [`Screenshot from ${context}`] : [];
  }

  if (!fromRun) {
    const run = !historical ? drawingRunLabel(tool) ?? version : version;
    return [`${verb}: ${run}`];
  }

  if (historical && matchesVersion(fromRun, version)) {
    return [`${verb}: ${fromRun}`];
  }

  const checkRun = !historical ? drawingRunLabel(tool) ?? version : version;
  return [`${verb}: ${checkRun}`, `Screenshot from ${fromRun}`];
}

/** The older run behind startup and page transfer ('perf') or memory figures, when it differs from the run we tested. */
export const priorMeasuredVersion = (tool: Tool, kind: 'perf' | 'memory' = 'perf') => {
  const version = (kind === 'perf' ? tool.perf?.measuredVersion : tool.hands?.memory?.measuredVersion) ?? tool.hands?.measuredVersion;
  if (version) return version !== testedVersion(tool) ? version : null;
  // Without a label, figures from a successful run made before the repository became unavailable come from that earlier run.
  // Only the drawing test has a recorded day, so the label names that day rather than a measurement date.
  const { hands, github } = tool;
  if (!hands?.ran || !hands.testedOn || !github?.unavailableOn || hands.testedOn >= github.unavailableOn) return null;
  const drawn = `drawing tested ${seenOn(hands.testedOn)}`;
  return hands.testedVersion ? `${hands.testedVersion}, ${drawn}` : `an earlier build, ${drawn}`;
};

const measuredSuffix = (tool: Tool, kind: 'perf' | 'memory') => {
  const version = priorMeasuredVersion(tool, kind);
  return version ? ` (measured with ${version})` : '';
};

export const structureNotes = {
  match: 'exported molecular record matched',
  stereo: 'stereochemistry changed in export',
  mismatch: 'structure changed in export',
} as const;

const coordinateNotes = {
  match: 'molecular identity matched from 3D coordinates',
  stereo: '3D coordinates gave different stereochemistry',
  mismatch: '3D coordinates gave a different structure',
} as const;

/** Concise lowercase check summary for a capture, keeping 3D coordinate checks distinct from exported molecular records. */
export function captureCheckText(capture: NonNullable<ReturnType<typeof captureOf>>): string | null {
  const { structure, coordinateCheck } = capture;
  if (capture.fixture !== 'threed' || (!capture.image && !coordinateCheck)) {
    return structure ? structureNotes[structure] : null;
  }
  if (structure && coordinateCheck) {
    if (structure === 'match' && coordinateCheck === 'match') {
      return 'molecular identity matched in the record and from 3D coordinates';
    }
    return `${structureNotes[structure]}, ${coordinateNotes[coordinateCheck]}`;
  }
  if (coordinateCheck) return coordinateNotes[coordinateCheck];
  if (structure) return `${structureNotes[structure]}, 3D coordinates not checked`;
  return 'no exported record or 3D coordinates checked';
}

export function formatBytes(bytes: number | null | undefined): string {
  if (!bytes) return 'Not measured';
  const megabytes = bytes / 1_000_000;
  return megabytes >= 1000 ? `${(megabytes / 1000).toFixed(1)} GB` : `${megabytes.toFixed(megabytes < 10 ? 1 : 0)} MB`;
}

export const downloadSize = (tool: Tool) =>
  tool.perf?.transferBytes ? `${formatBytes(tool.perf.transferBytes)} page${measuredSuffix(tool, 'perf')}` : formatBytes(tool.downloadBytes);

export const installedSize = (tool: Tool) =>
  !tool.hands?.installedBytes && tool.hands?.route === 'hosted' ? 'Runs in the browser' : formatBytes(tool.hands?.installedBytes);

export function startupTime(tool: Tool) {
  const ms = tool.perf?.launchMs ?? tool.perf?.loadMs;
  return ms ? `${(ms / 1000).toFixed(1)} s${measuredSuffix(tool, 'perf')}` : 'Not measured';
}

const reliedNames = (tool: Tool) => {
  const { editor, libraries } = tool.builtOn ?? {};
  return [...new Set([editor, ...(libraries ?? [])].filter((name): name is string => Boolean(name)))];
};

/** The projects a tool relies on, stated as fact rather than as a category. */
export function reliesOn(tool: Tool) {
  const { libraries, ported } = tool.builtOn ?? {};
  if (!libraries && !tool.builtOn?.editor) return 'Not established';
  return reliedNames(tool).join(', ') || (ported?.length ? 'None linked' : 'No third-party engine found');
}

export function reliesShort(tool: Tool) {
  const names = reliedNames(tool);
  const ported = tool.builtOn?.ported ?? [];
  if (ported.length) return `Ported from ${ported.slice(0, 3).join(', ')}`;
  return names.length ? `Relies on ${names.slice(0, 3).join(', ')}` : reliesOn(tool);
}

export const rendererFeatures = ['name-to-structure', 'structure-to-name', 'cleanup', 'model-3d', 'nmr-prediction', 'properties', 'formula-mass', 'stereo-perception', 'valence-check', 'image-to-structure', 'database-lookup', 'smiles', 'inchi', 'mol-sdf', 'cdxml', 'cdx'];

export function rendererLabel(tool: Tool) {
  const { origin, name } = tool.renderer ?? {};
  if (!name) return 'Not established';
  return origin ? `${origin === 'original' ? 'Original' : 'Borrowed'}: ${name}` : name;
}

export const mainLanguage = (tool: Tool) => tool.renderer?.language ?? tool.languages[0] ?? 'Not published';

export function otherLanguages(tool: Tool) {
  if (!tool.otherLanguages) return tool.languageNote ?? 'Not established';
  return tool.otherLanguages.map(({ language, role }) => `${language}: ${role}`).join('; ') || 'None';
}

/** Which library powers one feature. Only a feature the tool has can have an answer. */
export function featureEngine(tool: Tool, id: string) {
  const { status, engine } = featureOf(tool, id);
  if (engine) return engine.library;
  if (status === 'no') return 'No such feature';
  if (status === 'unknown') return 'Feature not confirmed';
  return tool.enginesChecked ? 'Library not confirmed' : 'Not checked yet';
}

export const thirdPartySummary = (tool: Tool) => tool.thirdParty.summary ?? 'Not established';

export const thirdPartyLibraries = (tool: Tool) =>
  tool.thirdParty.libraries.map(({ name, license }) => `${name} (${license ?? 'license not established'})`).join(', ') || null;

export const portedLabel = (tool: Tool) =>
  tool.builtOn?.ported?.length ? `Ported into its own code: ${tool.builtOn.ported.join(', ')}` : null;

export const measuredNote = 'Memory and startup for ChemDraw Prime, ReShiki, ChemDraft, MolDraw and Ketcher were measured on 31 Dec 2026 on an Apple M1 Mac with 16 GB of memory running macOS 27.0.1. The other figures, including Octet Draw, were measured earlier on an Apple M4 Mac with 32 GB of memory running macOS 27.0.1. They are not guaranteed values. Yours will differ with your hardware, macOS and app versions, window size and what else is running.';

export function memoryUse(tool: Tool, key: 'idleMb' | 'paclitaxelMb') {
  const memory = tool.hands?.memory;
  if (!memory) return 'Not measured';
  const value = memory[key];
  if (value === null) return memory.note ?? 'Not measured';
  return `${Math.round(value)} MB${memory.baselineMb ? `, of which ${Math.round(memory.baselineMb)} MB is the empty browser` : ''}${measuredSuffix(tool, 'memory')}`;
}

export const filterGroups: { id: string; label: string; options: [string, string][] }[] = [
  { id: 'type', label: 'Type', options: [['desktop', 'Desktop app'], ['webapp', 'Web app']] },
  { id: 'os', label: 'Runs on', options: [['macos', 'macOS'], ['windows', 'Windows'], ['linux', 'Linux']] },
  { id: 'license', label: 'License', options: [['free', 'Free to use'], ['oss', 'Open source'], ['permissive', 'MIT or Apache-2.0']] },
  { id: 'files', label: 'Files', options: [['cdxml', 'Opens CDXML'], ['ole', 'Windows Office OLE']] },
  { id: 'apis', label: 'APIs', options: [['python', 'Python API'], ['ts', 'JS or TS API'], ['agents', 'AI agents']] },
  { id: 'embed', label: 'Embedding', options: [['embed-web', 'In a web page'], ['embed-desktop', 'In a desktop app']] },
];

const hasFeature = (tool: Tool, id: string) => ['yes', 'partial'].includes(featureOf(tool, id).status);

export const toolTags = (tool: Tool) => [
  ['open-source', 'free', 'freemium'].includes(tool.license.kind) && 'free',
  tool.license.kind === 'open-source' && 'oss',
  /^(MIT|Apache-2\.0)( (OR|AND) (MIT|Apache-2\.0))?$/.test(tool.license.spdx ?? '') && 'permissive',
  tool.appKind.desktop && 'desktop',
  tool.appKind.web && 'webapp',
  tool.appKind.desktop && tool.platforms.macos && 'macos',
  tool.appKind.desktop && tool.platforms.windows && 'windows',
  tool.appKind.desktop && tool.platforms.linux && 'linux',
  hasFeature(tool, 'cdxml') && 'cdxml',
  hasFeature(tool, 'python-api') && 'python',
  hasFeature(tool, 'ts-api') && 'ts',
  hasFeature(tool, 'mcp-agents') && 'agents',
  hasFeature(tool, 'office-ole') && 'ole',
  hasFeature(tool, 'embed') && tool.embedding?.methods.some((method) => !method.startsWith('desktop') && method !== 'Java applet') && 'embed-web',
  hasFeature(tool, 'embed') && tool.embedding?.methods.some((method) => method.startsWith('desktop')) && 'embed-desktop',
].filter((tag): tag is string => Boolean(tag));

/** A plan label only helps where a tool has several plans and this feature is not in the lowest one. */
export function planTag(tool: Tool, id: string) {
  const { plan } = featureOf(tool, id);
  if (!plan || tool.plans.length < 2 || plan === tool.plans[0].name) return undefined;
  return plan.startsWith(`${tool.name} `) ? plan.slice(tool.name.length + 1) : plan;
}

export const plansLabel = (tool: Tool) =>
  tool.plans.map(({ name, price }) => (price ? `${name}: ${price}` : name)).join('; ') || null;

/** Features available without paying. Paid products count only where a free plan is confirmed to include the feature. */
export const freeFeaturesOf = (tool: Tool) => featuresOf(tool).filter((id) => {
  const { planLevel } = featureOf(tool, id);
  if (planLevel) return planLevel !== 'paid';
  return !['commercial', 'freemium'].includes(tool.license.kind);
});

export const featuresOf = (tool: Tool) => features.filter((feature) => hasFeature(tool, feature.id)).map((feature) => feature.id);

export const starsCount = (tool: Tool) =>
  tool.github?.stars === null || !tool.github ? null : `${tool.github.stars.toLocaleString('en-US')} stars`;

export function starsDate(tool: Tool) {
  if (!tool.github) return null;
  const checked = seenOn(tool.github.checkedOn);
  return tool.github.unavailableOn ? `last counted on ${checked}, repository unavailable on ${seenOn(tool.github.unavailableOn)}` : `on ${checked}`;
}

export const starsLabel = (tool: Tool) => (starsCount(tool) ? `${starsCount(tool)} ${starsDate(tool)}` : null);

export const firstCommit = (tool: Tool) => (tool.github?.firstCommit ? seenOn(tool.github.firstCommit) : null);

export function historyLabel(tool: Tool) {
  const { commits, contributors, pushedAt, unavailableOn } = tool.github ?? {};
  const plural = (count: number, word: string) => `${count.toLocaleString('en-US')} ${word}${count === 1 ? '' : 's'}`;
  const summary = [commits && plural(commits, 'commit'), contributors && plural(contributors, 'contributor'), pushedAt && `last push ${seenOn(pushedAt)}`].filter(Boolean).join(', ');
  if (!summary) return null;
  return unavailableOn ? `Last seen with ${summary}` : summary;
}

export const licenseShort = (tool: Tool) => tool.license.spdx?.replaceAll(' OR ', ' or ').replaceAll(' AND ', ' and ') ?? tool.license.text;

export const platformNames = (tool: Tool) =>
  ([['macos', 'macOS'], ['windows', 'Windows'], ['linux', 'Linux'], ['web', 'Browser'], ['ios', 'iOS'], ['android', 'Android']] as const)
    .filter(([key]) => tool.platforms[key] && (tool.appKind.desktop || !['macos', 'windows', 'linux'].includes(key)))
    .map(([, name]) => name);

export const licenseNames: Record<Tool['license']['kind'], string> = {
  'open-source': 'Open source',
  free: 'Free',
  freemium: 'Free with paid plans',
  commercial: 'Paid',
  'source-available': 'Source available',
  unclear: 'License unclear',
};
