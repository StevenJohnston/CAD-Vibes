/**
 * Part -> parameter highlighting links.
 *
 * Pure, DOM-free helpers used by src/main.js to decide which dynamic
 * parameter controls to highlight when a part is selected in the viewport.
 *
 * Resolution order for a part:
 *   1. Explicit mapping on the project definition:
 *        partParams: {
 *          housing_sump_base: ['sumpWidth', 'sumpDepth', 'bladePreset'],
 *          vac_base: ['flangeDiameter', 'flangeThickness'],
 *        }
 *      Keys are the *effective* control keys used by the UI maps in
 *      main.js: `paramKey` for presets, `key` for sliders and toggles.
 *      A preset's shorthand `key` (e.g. `blade` instead of `bladePreset`)
 *      is also accepted and translated. An explicit entry (including an
 *      empty array) suppresses inference for that part.
 *   2. Explicit `partIds` / `partId` on an individual control spec.
 *   3. Token-based inference from the part id, name and filename against
 *      control keys and labels (e.g. `housing_sump_base` -> `sumpWidth`).
 *
 * Unknown keys in explicit mappings are dropped, so a stale mapping can
 * never highlight a control that no longer exists.
 */

const STOPWORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'for', 'of', 'to', 'in', 'on', 'with',
  'mm', 'preset', 'presets', 'printed', 'print', 'stl', 'petg', 'tpu',
  'abs', 'pla', 'ref', 'reference', 'main', 'piece', 'parts', 'assembly',
  'preview', 'assembly', '3d'
]);

/** Split camelCase, snake_case, kebab-case and dotted identifiers into tokens. */
export function tokenizeText(text) {
  if (text == null) return [];
  return String(text)
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .map((t) => t.toLowerCase())
    .filter(Boolean);
}

function isUsefulToken(token) {
  if (STOPWORDS.has(token)) return false;
  if (/^\d+$/.test(token)) return false; // pure dimensions / counts
  if (token.length < 2) return false;
  return true;
}

function usefulTokens(...texts) {
  const seen = new Set();
  for (const text of texts) {
    for (const token of tokenizeText(text)) {
      if (isUsefulToken(token)) seen.add(token);
    }
  }
  return [...seen];
}

function normalizeExplicitKeys(value) {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.filter((v) => typeof v === 'string' && v.length > 0);
  return null;
}

/**
 * Flatten project.controls into effective control entries.
 * @returns {Array<{key: string, aliases: string[], label: string, kind: 'preset'|'slider'|'toggle', partIds: string[]}>}
 */
export function collectControlEntries(project) {
  const entries = [];
  for (const group of project?.controls || []) {
    for (const preset of group.presets || []) {
      const key = preset.paramKey || preset.key;
      if (!key) continue;
      entries.push({
        key,
        aliases: preset.key && preset.key !== key ? [preset.key] : [],
        label: preset.label || '',
        kind: 'preset',
        partIds: normalizeExplicitKeys(preset.partIds ?? preset.partId) || []
      });
    }
    for (const spec of group.sliders || []) {
      if (!spec?.key) continue;
      entries.push({
        key: spec.key,
        aliases: [],
        label: spec.label || '',
        kind: 'slider',
        partIds: normalizeExplicitKeys(spec.partIds ?? spec.partId) || []
      });
    }
    for (const toggle of group.toggles || []) {
      if (!toggle?.key) continue;
      entries.push({
        key: toggle.key,
        aliases: [],
        label: toggle.label || '',
        kind: 'toggle',
        partIds: normalizeExplicitKeys(toggle.partIds ?? toggle.partId) || []
      });
    }
  }
  return entries;
}

function resolveKnownKeys(requested, entries) {
  const byAlias = new Map();
  for (const entry of entries) {
    byAlias.set(entry.key, entry.key);
    for (const alias of entry.aliases) byAlias.set(alias, entry.key);
  }
  const seen = new Set();
  const out = [];
  for (const key of requested) {
    const effective = byAlias.get(key);
    if (effective && !seen.has(effective)) {
      seen.add(effective);
      out.push(effective);
    }
  }
  return out;
}

function tokensMatch(partToken, controlToken) {
  if (partToken === controlToken) return true;
  // Substring match only for longer tokens, so `cframe` matches `frame`
  // and `stabilizer` matches `stabilizers`, without `nut` matching `nutty`.
  return partToken.length >= 4 && controlToken.length >= 4
    && (partToken.includes(controlToken) || controlToken.includes(partToken));
}

function inferParamKeys(part, entries) {
  const partTokens = usefulTokens(part?.id, part?.name, part?.filename);
  if (partTokens.length === 0) return [];
  const matched = [];
  for (const entry of entries) {
    const controlTokens = usefulTokens(entry.key, entry.label);
    const hits = partTokens.filter((t) =>
      controlTokens.some((ct) => tokensMatch(t, ct)));
    if (hits.length === 0) continue;
    // One short match (e.g. only "nut") is too weak to highlight; one
    // strong match (>= 4 chars, or alphanumeric like `p6` / `gt2`) is fine.
    const hasStrongHit = hits.some((t) => t.length >= 4 || /\d/.test(t));
    if (hits.length >= 2 || hasStrongHit) matched.push(entry.key);
  }
  return matched;
}

/**
 * Resolve the effective parameter keys related to a single part.
 * @param {object} project Project definition (uses `.controls` / `.partParams`).
 * @param {object} part Part object (uses `.id`, `.name`, `.filename`).
 * @returns {string[]} Effective control keys, in control-definition order
 *   for inference, or mapping order for explicit mappings.
 */
export function resolvePartParamKeys(project, part) {
  if (!project || !part?.id) return [];
  const entries = collectControlEntries(project);
  if (entries.length === 0) return [];

  const explicit = project.partParams;
  if (explicit && typeof explicit === 'object'
    && Object.prototype.hasOwnProperty.call(explicit, part.id)) {
    return resolveKnownKeys(normalizeExplicitKeys(explicit[part.id]) || [], entries);
  }

  const byControl = entries.filter((e) => e.partIds.includes(part.id)).map((e) => e.key);
  if (byControl.length > 0) return byControl;

  return inferParamKeys(part, entries);
}

/**
 * Union of resolvePartParamKeys() for several parts, in control-definition
 * order, so multi-select highlights the combined relevant parameter set.
 */
export function resolveParamKeysForParts(project, parts) {
  if (!project || !Array.isArray(parts) || parts.length === 0) return [];
  const entries = collectControlEntries(project);
  const wanted = new Set();
  for (const part of parts) {
    for (const key of resolvePartParamKeys(project, part)) wanted.add(key);
  }
  return entries.map((e) => e.key).filter((key) => wanted.has(key));
}
