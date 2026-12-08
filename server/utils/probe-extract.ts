/**
 * Extraction générique : à partir des échanges réseau enregistrés pendant une conversation
 * avec une IA, retrouver les recherches qu'elle a faites et les sources qu'elle a lues.
 * Fonctionne quel que soit le format (JSON, flux SSE, NDJSON, WebSocket).
 */

export interface ProbeSource { url: string, title: string, domain: string }
export interface ProbeResult { queries: string[], sources: ProbeSource[], answer: string }

/** Clés qui contiennent à coup sûr des requêtes de recherche. */
const STRONG_KEYS = new Set([
  'search_model_queries', 'search_queries', 'searchqueries', 'websearchqueries', 'web_search_queries',
  'search_query', 'searchquery', 'search_terms', 'searchterms'
])
/** Clés ambiguës : acceptées seulement dans un contexte « recherche web ». */
const WEAK_KEYS = new Set(['query', 'q', 'queries', 'keywords'])
const SEARCH_CONTEXT = /search|web|brows|lookup|bing|google/i

function isPlausibleQuery(s: string): boolean {
  const t = s.trim()
  if (t.length < 3 || t.length > 250) return false
  if (/[\n{}<>]/.test(t)) return false
  if (/^(query|mutation|subscription)\b/i.test(t)) return false // GraphQL
  if (/^https?:\/\//i.test(t)) return false
  return /\p{L}/u.test(t)
}

function domainOf(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, '') } catch { return '' }
}

/** Retire les paramètres de suivi ajoutés par les IA (utm_source=chatgpt.com…). */
export function cleanUrl(url: string): string {
  try {
    const u = new URL(url)
    for (const k of [...u.searchParams.keys()]) if (/^utm_|^ref$|^srsltid$/i.test(k)) u.searchParams.delete(k)
    u.hash = ''
    return u.toString()
  } catch { return url }
}

/** Découpe un corps de réponse en objets JSON, quel que soit son format. */
export function parsePayloads(body: string): unknown[] {
  const out: unknown[] = []
  const t = body.trim()
  if (!t) return out
  if (t[0] === '{' || t[0] === '[') {
    try { out.push(JSON.parse(t)); return out } catch { /* peut-être NDJSON */ }
  }
  for (const raw of t.split(/\r?\n/)) {
    let line = raw.trim()
    if (line.startsWith('data:')) line = line.slice(5).trim()
    if (!line || line === '[DONE]') continue
    // Certains flux préfixent le JSON (ex. « 0:{...} » ou « )]}' »)
    const i = line.search(/[{[]/)
    if (i === -1) continue
    try { out.push(JSON.parse(line.slice(i))) } catch { /* fragment */ }
  }
  return out
}

interface Collector { queries: Set<string>, sources: Map<string, ProbeSource> }

function addQuery(c: Collector, v: unknown) {
  if (typeof v === 'string') { if (isPlausibleQuery(v)) c.queries.add(v.trim()) }
  else if (Array.isArray(v)) v.forEach(x => addQuery(c, x))
  else if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>
    for (const k of ['q', 'query', 'text', 'queries']) if (k in o) addQuery(c, o[k])
  }
}

function walk(node: unknown, path: string, c: Collector, ignoreDomains: RegExp, depth = 0) {
  if (depth > 60 || node === null || typeof node !== 'object') return
  if (Array.isArray(node)) { node.forEach((n, i) => walkValue(n, `${path}[${i}]`, c, ignoreDomains, depth + 1)); return }
  const o = node as Record<string, unknown>

  // Source : un objet avec une URL et un titre (ou équivalent)
  const url = typeof o.url === 'string' ? o.url : typeof o.link === 'string' ? o.link : typeof o.uri === 'string' ? o.uri : null
  if (url && /^https?:\/\//i.test(url)) {
    const title = [o.title, o.name, o.attribution, o.site_name, o.domain].find(x => typeof x === 'string') as string | undefined
    const domain = domainOf(url)
    if (title !== undefined && domain && !ignoreDomains.test(domain)) {
      const clean = cleanUrl(url)
      if (!c.sources.has(clean)) c.sources.set(clean, { url: clean, title: String(title).slice(0, 200), domain })
    }
  }

  // Appels d'outil dont les arguments sont une chaîne JSON (« web_search({"query": …}) »)
  if (typeof o.name === 'string' && SEARCH_CONTEXT.test(o.name) && typeof o.arguments === 'string') {
    try { const a = JSON.parse(o.arguments); addQuery(c, a.query ?? a.queries ?? a.q) } catch { /* */ }
  }

  const ctx = SEARCH_CONTEXT.test(path) || (typeof o.type === 'string' && SEARCH_CONTEXT.test(o.type)) || (typeof o.name === 'string' && SEARCH_CONTEXT.test(o.name))
  for (const [k, v] of Object.entries(o)) {
    const key = k.toLowerCase()
    if (STRONG_KEYS.has(key)) addQuery(c, v)
    else if (WEAK_KEYS.has(key) && ctx) addQuery(c, v)
    walkValue(v, `${path}.${k}`, c, ignoreDomains, depth + 1)
  }
}

/** Certaines IA (Gemini web…) emballent du JSON dans des chaînes : on les déballe. */
function walkValue(v: unknown, path: string, c: Collector, ignoreDomains: RegExp, depth: number) {
  if (typeof v === 'string' && v.length > 20 && v.length < 3_000_000 && /^\s*[[{]/.test(v)) {
    try { walk(JSON.parse(v), path, c, ignoreDomains, depth); return } catch { /* pas du JSON */ }
  }
  walk(v, path, c, ignoreDomains, depth)
}

export function extractFromPayloads(bodies: string[], ignoreDomains: RegExp, prompt: string): Omit<ProbeResult, 'answer'> {
  const c: Collector = { queries: new Set(), sources: new Map() }
  for (const b of bodies) for (const p of parsePayloads(b)) walk(p, '', c, ignoreDomains)
  // La question de l'utilisateur elle-même n'est pas une recherche de l'IA
  const promptNorm = prompt.trim().toLowerCase()
  const queries = [...c.queries].filter(q => q.toLowerCase() !== promptNorm)
  return { queries: queries.slice(0, 50), sources: [...c.sources.values()].slice(0, 60) }
}
