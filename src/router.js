/**
 * Client-Side Project Router for Parametric 3D CAD Studio.
 *
 * URL Strategy:
 * - Deployed web hosts (GitHub Pages `*.github.io` & custom domains):
 *     Clean paths: `<base>/<project-id>` (and `<base>/<project-id>?cfg=<token>`)
 *     Direct hits & refreshes on GitHub Pages are handled by root `404.html`,
 *     which redirects to `<base>/?__route=<project-id>` and is restored cleanly here.
 * - Local static servers (`localhost`, `127.0.0.1`, LAN IPs, `file:`):
 *     Hash paths: `<base>#/<project-id>` (and `<base>#/<project-id>?cfg=<token>`)
 *     so refreshing on `python -m http.server`, `StartServer.exe`, etc. never 404s.
 *
 * Parsing always accepts every format (clean path, `?__route=`, `#/<id>`,
 * legacy `#project=<id>&cfg=...`, and `?project=<id>&cfg=...`).
 */

function computeBasePath() {
  try {
    const rootUrl = new URL('../', import.meta.url);
    const p = rootUrl.pathname || '/';
    return p.endsWith('/') ? p : `${p}/`;
  } catch {
    return '/';
  }
}

export function isLocalStaticHost(loc = (typeof window !== 'undefined' ? window.location : null)) {
  if (!loc) return true;
  if (loc.protocol === 'file:') return true;
  const host = String(loc.hostname || '').toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '[::1]' ||
    host === '::1' ||
    host.endsWith('.local') ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
  ) {
    return true;
  }
  return false;
}

export const BASE_PATH = computeBasePath();
export const USE_PATH_ROUTING = !isLocalStaticHost();

let lastHandledHref = typeof window !== 'undefined' ? window.location.href : '';

function safeDecode(str) {
  try {
    return decodeURIComponent(str);
  } catch {
    return str;
  }
}

function extractFirstSlug(rawPath) {
  const segs = String(rawPath || '')
    .split('/')
    .map(s => s.trim())
    .filter(Boolean);
  if (segs.length === 0) return null;
  const first = safeDecode(segs[0]);
  if (!first || /^(index|404)\.html?$/i.test(first)) return null;
  return first;
}

function parseHashDetails(rawHash) {
  const hash = String(rawHash || '').replace(/^#/, '');
  if (!hash) return { projectId: null, cfg: null, source: 'none' };

  // Hash-path format: #/inlay-tray or #/inlay-tray?cfg=...
  if (hash.startsWith('/')) {
    const qIdx = hash.indexOf('?');
    const pathPart = qIdx >= 0 ? hash.slice(1, qIdx) : hash.slice(1);
    const queryPart = qIdx >= 0 ? hash.slice(qIdx + 1) : '';
    const projectId = extractFirstSlug(pathPart);
    const hp = queryPart ? new URLSearchParams(queryPart) : null;
    const cfg = hp?.get('cfg') || null;
    if (projectId || cfg) {
      return { projectId, cfg, source: 'hash-path' };
    }
    return { projectId: null, cfg: null, source: 'none' };
  }

  // Legacy hash-query format: #project=inlay-tray&cfg=...
  const hp = new URLSearchParams(hash);
  if (hp.has('project') || hp.has('cfg')) {
    const rawId = hp.get('project');
    return {
      projectId: rawId ? rawId.trim() : null,
      cfg: hp.get('cfg') || null,
      source: 'hash-query'
    };
  }

  return { projectId: null, cfg: null, source: 'none' };
}

function extractRelativePathname(pathname, basePath = BASE_PATH) {
  const p = String(pathname || '/');
  if (p.startsWith(basePath)) {
    return p.slice(basePath.length);
  }
  // Case-insensitive fallback (GitHub Pages allows /cad-vibes/ for /CAD-Vibes/)
  if (p.toLowerCase().startsWith(basePath.toLowerCase())) {
    return p.slice(basePath.length);
  }
  const trimmedBase = basePath.replace(/\/$/, '');
  if (trimmedBase && p.toLowerCase() === trimmedBase.toLowerCase()) {
    return '';
  }
  return p.replace(/^\/+/, '');
}

/**
 * Parse project route and optional config payload from the current URL.
 */
export function parseRoute(loc = (typeof window !== 'undefined' ? window.location : null), basePath = BASE_PATH) {
  if (!loc) return { projectId: null, cfg: null, source: 'none' };
  const searchParams = new URLSearchParams(loc.search || '');
  const hashInfo = parseHashDetails(loc.hash || '');
  const searchCfg = searchParams.get('cfg') || null;

  // 1. GitHub Pages 404.html redirect parameter (?__route=inlay-tray)
  if (searchParams.has('__route')) {
    const slug = extractFirstSlug(searchParams.get('__route'));
    return {
      projectId: slug,
      cfg: searchCfg || hashInfo.cfg || null,
      source: 'redirect'
    };
  }

  // 2. Clean path segment relative to app base path (/CAD-Vibes/inlay-tray)
  const relPath = extractRelativePathname(loc.pathname || '/', basePath);
  const pathSlug = extractFirstSlug(relPath);
  if (pathSlug) {
    return {
      projectId: pathSlug,
      cfg: searchCfg || hashInfo.cfg || null,
      source: 'path'
    };
  }

  // 3. Hash route (#/inlay-tray or legacy #project=inlay-tray&cfg=...)
  if (hashInfo.projectId) {
    return {
      projectId: hashInfo.projectId,
      cfg: hashInfo.cfg || searchCfg || null,
      source: hashInfo.source
    };
  }

  // 4. Query parameter (?project=inlay-tray&cfg=...)
  if (searchParams.has('project')) {
    const rawId = searchParams.get('project');
    return {
      projectId: rawId ? rawId.trim() : null,
      cfg: searchCfg || hashInfo.cfg || null,
      source: 'query'
    };
  }

  return {
    projectId: null,
    cfg: searchCfg || hashInfo.cfg || null,
    source: 'none'
  };
}

/**
 * Build a canonical URL for a project (optionally including a `?cfg=` payload).
 */
export function buildProjectUrl(projectId, options = {}) {
  const {
    cfg = null,
    absolute = false,
    usePathMode = USE_PATH_ROUTING,
    basePath = BASE_PATH
  } = options;

  const encodedId = projectId ? encodeURIComponent(projectId) : '';
  const cfgQuery = cfg ? `?cfg=${encodeURIComponent(cfg)}` : '';

  let relativeUrl;
  if (usePathMode) {
    relativeUrl = encodedId ? `${basePath}${encodedId}${cfgQuery}` : `${basePath}${cfgQuery}`;
  } else {
    const hashPart = encodedId ? `#/${encodedId}${cfgQuery}` : '';
    relativeUrl = `${basePath}${hashPart}`;
  }

  if (!absolute) return relativeUrl;

  const loc = typeof window !== 'undefined' ? window.location : null;
  if (loc && loc.origin && loc.origin !== 'null') {
    return `${loc.origin}${relativeUrl}`;
  }

  // file:// fallback
  const baseHref = loc ? loc.href.split('#')[0].split('?')[0] : '';
  return encodedId ? `${baseHref}#/${encodedId}${cfgQuery}` : baseHref;
}

/**
 * Sync the browser URL with the active project.
 */
export function syncRouteUrl(projectId, options = {}) {
  const { replace = false, cfg = null } = options;
  const target = buildProjectUrl(projectId, { cfg, absolute: false });
  const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;

  if (current === target) {
    lastHandledHref = window.location.href;
    return target;
  }

  try {
    if (replace) {
      window.history.replaceState({ projectId: projectId || null }, '', target);
    } else {
      window.history.pushState({ projectId: projectId || null }, '', target);
    }
    lastHandledHref = window.location.href;
  } catch {
    // Fallback for restricted environments (e.g. file:// protocol)
    const encodedId = projectId ? encodeURIComponent(projectId) : '';
    const cfgQuery = cfg ? `?cfg=${encodeURIComponent(cfg)}` : '';
    window.location.hash = encodedId ? `#/${encodedId}${cfgQuery}` : '';
    lastHandledHref = window.location.href;
  }

  return target;
}

/**
 * Listen for browser Back/Forward and manual hash edits (deduplicated).
 */
export function subscribeRouteChanges(onRouteChange) {
  const handleChange = () => {
    const href = window.location.href;
    if (href === lastHandledHref) return;
    lastHandledHref = href;
    onRouteChange(parseRoute());
  };

  window.addEventListener('popstate', handleChange);
  window.addEventListener('hashchange', handleChange);

  return () => {
    window.removeEventListener('popstate', handleChange);
    window.removeEventListener('hashchange', handleChange);
  };
}
