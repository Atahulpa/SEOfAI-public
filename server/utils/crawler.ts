/**
 * Lecture d'un site : page d'accueil + quelques pages internes + robots.txt, llms.txt, sitemap.
 * On lit le HTML brut, SANS exécuter le JavaScript — exactement comme la plupart des robots d'IA.
 */
import * as cheerio from 'cheerio'
import { lookup } from 'node:dns/promises'
import net from 'node:net'

const USER_AGENT = 'Mozilla/5.0 (compatible; SEOfAI-Audit/0.1)'
const BLOCK_STATUSES = [401, 403, 429, 503]

/** Le site refuse notre robot (pare-feu anti-bot) : c'est un résultat d'audit, pas une panne. */
export class SiteBlockedError extends Error {
  constructor(public status: number) {
    super(`HTTP ${status}`)
  }
}
const MAX_BYTES = 3_000_000
const MAX_EXTRA_PAGES = 4

export interface PageData {
  url: string
  status: number
  responseMs: number
  title: string
  metaDescription: string
  lang: string
  canonical: string
  robotsMeta: string
  h1: string[]
  h2: string[]
  h3Count: number
  questionHeadings: string[]
  wordCount: number
  scriptCount: number
  jsonLdTypes: string[]
  hasOpenGraph: boolean
  imageCount: number
  imagesWithoutAlt: number
  hasFaq: boolean
  aboutOrContactLink: boolean
  internalLinks: string[]
  textSample: string
  /** En-tête HTTP X-Robots-Tag (en minuscules) */
  xRobotsTag: string
  /** Dates de publication / mise à jour visibles par les machines */
  hasDateSignals: boolean
  hasAuthor: boolean
  /** Nombre de chiffres « utiles » dans le texte (%, €, quantités…) */
  statsCount: number
  /** Liens vers d'autres sites (hors réseaux sociaux) */
  externalCitations: number
  listItems: number
  tables: number
  /** Liens sameAs dans les données structurées */
  sameAsCount: number
}

export type BotAccess = 'allowed' | 'blocked' | 'unspecified'

export interface SiteData {
  inputUrl: string
  finalUrl: string
  https: boolean
  pages: PageData[]
  robots: { found: boolean, sitemaps: string[], bots: Record<string, BotAccess>, explicitAi: string[] }
  llmsTxt: { found: boolean, length: number }
  sitemap: { found: boolean, url: string, urlCount: number, lastmod: boolean }
}

/** Robots qui alimentent les réponses en direct des IA (bloqués = invisible). */
export const AI_SEARCH_BOTS = ['OAI-SearchBot', 'ChatGPT-User', 'Bingbot', 'Googlebot', 'PerplexityBot', 'Perplexity-User', 'Claude-SearchBot', 'Claude-User', 'MistralAI-User']
/** Robots d'entraînement (bloquer = choix possible, impact indirect). */
export const AI_TRAINING_BOTS = ['GPTBot', 'ClaudeBot', 'Google-Extended', 'Applebot-Extended', 'CCBot', 'meta-externalagent']

// ---------- Sécurité : on n'analyse pas les adresses internes (SSRF) ----------

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number) as [number, number]
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127)
  }
  const v = ip.toLowerCase()
  return v === '::1' || v === '::' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80') || v.startsWith('::ffff:127.') || v.startsWith('::ffff:10.') || v.startsWith('::ffff:192.168.')
}

export async function assertPublicUrl(raw: string): Promise<URL> {
  let url: URL
  try { url = new URL(raw) } catch { throw new Error('URL invalide') }
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Seules les URLs http(s) sont acceptées')
  if (useRuntimeConfig().allowPrivateUrls) return url
  const host = url.hostname.replace(/^\[|\]$/g, '')
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) throw new Error('Adresse locale refusée')
  const addrs = net.isIP(host) ? [{ address: host }] : await lookup(host, { all: true })
  if (addrs.some(a => isPrivateIp(a.address))) throw new Error('Adresse privée refusée')
  return url
}

export function normalizeUrl(input: string): string {
  let s = input.trim()
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`
  const u = new URL(s)
  u.hash = ''
  return u.toString()
}

// ---------- Téléchargement ----------

interface Fetched { url: string, status: number, ms: number, body: string, contentType: string, xRobotsTag: string }

async function fetchText(url: string, timeoutMs = 15_000): Promise<Fetched> {
  // Redirections suivies à la main pour revérifier chaque adresse
  let current = url
  const t0 = Date.now()
  for (let i = 0; i < 5; i++) {
    await assertPublicUrl(current)
    const res = await fetch(current, {
      redirect: 'manual',
      headers: { 'user-agent': USER_AGENT, accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8' },
      signal: AbortSignal.timeout(timeoutMs)
    })
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      current = new URL(res.headers.get('location')!, current).toString()
      continue
    }
    const reader = res.body?.getReader()
    const chunks: Uint8Array[] = []
    let size = 0
    if (reader) {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        size += value.byteLength
        if (size > MAX_BYTES) { await reader.cancel(); break }
        chunks.push(value)
      }
    }
    const body = Buffer.concat(chunks).toString('utf8')
    return { url: current, status: res.status, ms: Date.now() - t0, body, contentType: res.headers.get('content-type') || '', xRobotsTag: res.headers.get('x-robots-tag') || '' }
  }
  throw new Error('Trop de redirections')
}

async function tryFetchText(url: string): Promise<Fetched | null> {
  try { return await fetchText(url, 10_000) } catch { return null }
}

// ---------- Extraction d'une page ----------

interface JsonLdInfo { sameAs: number, dates: boolean, author: boolean }

function collectJsonLdTypes(node: any, out: Set<string>, info?: JsonLdInfo) {
  if (!node || typeof node !== 'object') return
  if (Array.isArray(node)) { node.forEach(n => collectJsonLdTypes(n, out, info)); return }
  if (info) {
    if (node.sameAs) info.sameAs += Array.isArray(node.sameAs) ? node.sameAs.length : 1
    if (node.dateModified || node.datePublished) info.dates = true
    if (node.author) info.author = true
  }
  const t = node['@type']
  if (typeof t === 'string') out.add(t)
  else if (Array.isArray(t)) t.forEach(x => typeof x === 'string' && out.add(x))
  for (const v of Object.values(node)) if (v && typeof v === 'object') collectJsonLdTypes(v, out, info)
}

const QUESTION_RE = /\?\s*$|^(comment|pourquoi|quel|quelle|quels|quelles|qu'est|combien|où|quand|est-ce|how|why|what|which|who|when|where|can|does|do|is|are|should)\b/i
const ABOUT_CONTACT_RE = /(about|contact|a-propos|à propos|qui-sommes|qui sommes|equipe|équipe|team|mentions)/i

const SOCIAL_RE = /(facebook|instagram|twitter|x\.com|linkedin|youtube|tiktok|pinterest|whatsapp|t\.me|threads)\./i
const STAT_RE = /\b\d[\d\s.,]*\s?(%|€|\$|£|k€|m€|millions?|milliards?|billion|million|ans|years|clients?|customers?|users?|utilisateurs?)|\b(19|20)\d{2}\b|\b\d{3,}\b/gi

export function extractPage(html: string, url: string, status = 200, responseMs = 0, xRobotsTag = ''): PageData {
  const $ = cheerio.load(html)
  const scriptCount = $('script').length

  const jsonLd = new Set<string>()
  const ldInfo: JsonLdInfo = { sameAs: 0, dates: false, author: false }
  $('script[type="application/ld+json"]').each((_, el) => {
    try { collectJsonLdTypes(JSON.parse($(el).text()), jsonLd, ldInfo) } catch { /* JSON-LD invalide */ }
  })

  const h1 = $('h1').map((_, el) => $(el).text().replace(/\s+/g, ' ').trim()).get().filter(Boolean)
  const h2 = $('h2').map((_, el) => $(el).text().replace(/\s+/g, ' ').trim()).get().filter(Boolean)
  const allHeadings = $('h1,h2,h3,h4,summary,dt').map((_, el) => $(el).text().replace(/\s+/g, ' ').trim()).get()
  const questionHeadings = allHeadings.filter(h => h.length > 8 && h.length < 200 && QUESTION_RE.test(h))

  const images = $('img')
  const imagesWithoutAlt = images.filter((_, el) => !($(el).attr('alt') || '').trim()).length

  let base: URL | null = null
  try { base = new URL(url) } catch { /* texte collé */ }
  const internalLinks = new Set<string>()
  const externalHosts = new Set<string>()
  let aboutOrContactLink = false
  $('a[href]').each((_, el) => {
    const href = $(el).attr('href') || ''
    const label = $(el).text()
    if (ABOUT_CONTACT_RE.test(href) || ABOUT_CONTACT_RE.test(label)) aboutOrContactLink = true
    if (!base) {
      if (/^https?:\/\//i.test(href) && !SOCIAL_RE.test(href)) { try { externalHosts.add(new URL(href).hostname) } catch { /* */ } }
      return
    }
    try {
      const u = new URL(href, base)
      if (!/^https?:$/.test(u.protocol)) return
      const rootOf = (h: string) => h.replace(/^www\./, '')
      if (rootOf(u.hostname) !== rootOf(base.hostname)) {
        if (!SOCIAL_RE.test(u.hostname)) externalHosts.add(u.hostname)
        return
      }
      if (/\.(pdf|jpe?g|png|gif|webp|svg|zip|mp4|mp3|css|js|xml)$/i.test(u.pathname)) return
      u.hash = ''
      u.search = ''
      internalLinks.add(u.toString())
    } catch { /* lien cassé */ }
  })

  const hasFaq = jsonLd.has('FAQPage') || $('details summary').length >= 2 || questionHeadings.length >= 3 || /\b(faq|questions fréquentes|foire aux questions)\b/i.test($('h1,h2,h3').text())

  // Texte lisible (sans scripts / styles)
  const $body = cheerio.load(html)
  $body('script,style,noscript,svg,template,iframe').remove()
  const text = $body('body').text().replace(/\s+/g, ' ').trim() || $body.root().text().replace(/\s+/g, ' ').trim()
  const wordCount = text ? text.split(' ').filter(w => /\p{L}/u.test(w)).length : 0
  const statsCount = (text.match(STAT_RE) || []).length
  const hasDateSignals = ldInfo.dates || !!$('meta[property="article:modified_time"], meta[property="article:published_time"], meta[name="last-modified" i], time[datetime]').length
  const hasAuthor = ldInfo.author || jsonLd.has('Person') || !!$('meta[name="author" i], [rel="author"], [itemprop="author"]').length

  return {
    url,
    status,
    responseMs,
    title: $('title').first().text().trim(),
    metaDescription: ($('meta[name="description" i]').attr('content') || '').trim(),
    lang: ($('html').attr('lang') || '').trim(),
    canonical: ($('link[rel="canonical"]').attr('href') || '').trim(),
    robotsMeta: ($('meta[name="robots" i]').attr('content') || '').toLowerCase(),
    h1,
    h2,
    h3Count: $('h3').length,
    questionHeadings: questionHeadings.slice(0, 20),
    wordCount,
    scriptCount,
    jsonLdTypes: [...jsonLd],
    hasOpenGraph: !!$('meta[property="og:title"]').attr('content') && !!$('meta[property="og:description"]').attr('content'),
    imageCount: images.length,
    imagesWithoutAlt,
    hasFaq,
    aboutOrContactLink,
    internalLinks: [...internalLinks].slice(0, 200),
    textSample: text.slice(0, 4000),
    xRobotsTag: xRobotsTag.toLowerCase(),
    hasDateSignals,
    hasAuthor,
    statsCount,
    externalCitations: externalHosts.size,
    listItems: $('main li, article li, section li').length || Math.max(0, $('li').length - $('nav li, header li, footer li').length),
    tables: $('table').length,
    sameAsCount: ldInfo.sameAs
  }
}

// ---------- robots.txt ----------

export function parseRobots(text: string): { sitemaps: string[], bots: Record<string, BotAccess>, explicitAi: string[] } {
  const groups: { agents: string[], rules: { type: 'allow' | 'disallow', path: string }[] }[] = []
  const sitemaps: string[] = []
  let current: (typeof groups)[number] | null = null
  let lastWasAgent = false
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim()
    const m = line.match(/^([a-z-]+)\s*:\s*(.*)$/i)
    if (!m) continue
    const field = m[1]!.toLowerCase()
    const value = m[2]!.trim()
    if (field === 'sitemap') { sitemaps.push(value); continue }
    if (field === 'user-agent') {
      if (!current || !lastWasAgent) { current = { agents: [], rules: [] }; groups.push(current) }
      current.agents.push(value.toLowerCase())
      lastWasAgent = true
      continue
    }
    lastWasAgent = false
    if (current && (field === 'allow' || field === 'disallow')) current.rules.push({ type: field, path: value })
  }

  const accessFor = (bot: string): BotAccess => {
    const b = bot.toLowerCase()
    const group = groups.find(g => g.agents.includes(b)) || groups.find(g => g.agents.includes('*'))
    if (!group) return 'unspecified'
    const blocksRoot = group.rules.some(r => r.type === 'disallow' && (r.path === '/' || r.path === '/*'))
    const allowsRoot = group.rules.some(r => r.type === 'allow' && (r.path === '/' || r.path === '/*'))
    if (blocksRoot && !allowsRoot) return 'blocked'
    return group.agents.includes(b) ? 'allowed' : 'unspecified'
  }

  const bots: Record<string, BotAccess> = {}
  for (const bot of [...AI_SEARCH_BOTS, ...AI_TRAINING_BOTS]) bots[bot] = accessFor(bot)
  // Robots d'IA cités nommément (hors moteurs classiques Googlebot / Bingbot)
  const named = new Set(groups.flatMap(g => g.agents))
  const explicitAi = [...AI_SEARCH_BOTS, ...AI_TRAINING_BOTS]
    .filter(b => !['Googlebot', 'Bingbot'].includes(b) && named.has(b.toLowerCase()))
  return { sitemaps, bots, explicitAi }
}

// ---------- Lecture complète ----------

export async function crawlSite(inputUrl: string): Promise<SiteData> {
  const home = await fetchText(inputUrl)
  if (BLOCK_STATUSES.includes(home.status)) throw new SiteBlockedError(home.status)
  if (home.status >= 400) throw new Error(`Le site répond avec une erreur HTTP ${home.status}`)
  if (!/html|text\/plain|^$/i.test(home.contentType)) throw new Error(`Ce n'est pas une page web (${home.contentType})`)
  const finalUrl = home.url
  const origin = new URL(finalUrl).origin
  const homePage = extractPage(home.body, finalUrl, home.status, home.ms, home.xRobotsTag)

  const [robotsRes, llmsRes] = await Promise.all([
    tryFetchText(`${origin}/robots.txt`),
    tryFetchText(`${origin}/llms.txt`)
  ])
  const robotsFound = !!robotsRes && robotsRes.status === 200 && !/<html/i.test(robotsRes.body.slice(0, 500))
  const robots = robotsFound ? parseRobots(robotsRes!.body) : parseRobots('')
  const llmsFound = !!llmsRes && llmsRes.status === 200 && llmsRes.body.trim().length > 20 && !/<html/i.test(llmsRes.body.slice(0, 500))

  const sitemapUrl = robots.sitemaps[0] || `${origin}/sitemap.xml`
  const sitemapRes = await tryFetchText(sitemapUrl)
  const sitemapFound = !!sitemapRes && sitemapRes.status === 200 && /<(urlset|sitemapindex)/i.test(sitemapRes.body)
  const urlCount = sitemapFound ? (sitemapRes!.body.match(/<loc>/gi) || []).length : 0
  const sitemapLastmod = sitemapFound && /<lastmod>/i.test(sitemapRes!.body)

  // Quelques pages internes, en privilégiant des chemins courts et variés
  const candidates = homePage.internalLinks
    .filter(l => l.replace(/\/$/, '') !== finalUrl.replace(/\/$/, ''))
    .sort((a, b) => new URL(a).pathname.split('/').length - new URL(b).pathname.split('/').length)
  const picked: string[] = []
  const seenFirstSegment = new Set<string>()
  for (const c of candidates) {
    const seg = new URL(c).pathname.split('/').filter(Boolean)[0] || ''
    if (seenFirstSegment.has(seg)) continue
    seenFirstSegment.add(seg)
    picked.push(c)
    if (picked.length >= MAX_EXTRA_PAGES) break
  }
  const extra = await Promise.all(picked.map(async (u) => {
    const r = await tryFetchText(u)
    if (!r || r.status >= 400 || !/html/i.test(r.contentType)) return null
    return extractPage(r.body, r.url, r.status, r.ms, r.xRobotsTag)
  }))

  return {
    inputUrl,
    finalUrl,
    https: finalUrl.startsWith('https://'),
    pages: [homePage, ...extra.filter((p): p is PageData => !!p)],
    robots: { found: robotsFound, ...robots },
    llmsTxt: { found: llmsFound, length: llmsFound ? llmsRes!.body.length : 0 },
    sitemap: { found: sitemapFound, url: sitemapUrl, urlCount, lastmod: sitemapLastmod }
  }
}
