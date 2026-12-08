/**
 * Pipeline d'une analyse (phase 1 : audit, sans sonder les IA).
 *   1. lire le site (ou le texte collé)
 *   2. règles techniques GEO
 *   3. profil de l'activité (cerveau)
 *   4. conseils (cerveau)
 *   5. score
 * Une étape qui échoue n'arrête pas forcément les autres : elle est signalée dans le rapport.
 */
import type { Analysis, ProbeRun } from '@prisma/client'
import type { PageData, SiteData } from './crawler'
import { SiteBlockedError } from './crawler'
import type { CheckResult } from './checks'
import type { BrainSettings } from './settings'

export type StepId = 'read_site' | 'technical_audit' | 'profile' | 'advice' | 'questions' | 'score'
export type StepState = 'pending' | 'running' | 'done' | 'skipped' | 'error'
export interface Step { id: StepId, state: StepState, error?: string }

export interface Profile {
  brandName: string
  brandVariants: string[]
  activity: string
  offers: string[]
  audience: string
  location: string
  siteLanguage: string
  competitors: string[]
  summary: string
}

export interface Advice {
  priority: 'high' | 'medium' | 'low'
  title: string
  why: string
  how: string
}

const LANG_NAMES: Record<string, string> = { fr: 'français', en: 'English' }

// ---------- File d'attente : une analyse à la fois (le modèle local ne supporte pas mieux) ----------

let queue: Promise<void> = Promise.resolve()
export function enqueueAnalysis(id: string) {
  queue = queue.then(() => runAnalysis(id)).catch((e) => { console.error('[analysis]', e) })
}

// ---------- Utilitaires ----------

async function update(id: string, data: Partial<Omit<Analysis, 'id'>>) {
  await prisma.analysis.update({ where: { id }, data })
}

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

/** Transforme un texte brut (ou markdown simple) en HTML pour réutiliser l'extracteur. */
function textToHtml(text: string): string {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  return '<html><body>' + text.split(/\r?\n/).map((raw) => {
    const line = raw.trim()
    if (!line) return ''
    const h = line.match(/^(#{1,3})\s+(.*)$/)
    if (h) return `<h${h[1]!.length}>${esc(h[2]!)}</h${h[1]!.length}>`
    if (line.length < 160 && /\?\s*$/.test(line)) return `<h3>${esc(line)}</h3>`
    return `<p>${esc(line)}</p>`
  }).join('\n') + '</body></html>'
}

function looksLikeHtml(s: string) {
  return /<(html|body|head|div|p|h1|h2|section|main|article)[\s>]/i.test(s)
}

/** Résumé compact du site pour le cerveau (les petits modèles ont un contexte limité). */
function siteDigest(pages: PageData[], maxChars = 6000): string {
  const parts: string[] = []
  for (const p of pages) {
    parts.push([
      `URL: ${p.url}`,
      p.title && `Title: ${p.title}`,
      p.metaDescription && `Meta description: ${p.metaDescription}`,
      p.h1.length && `H1: ${p.h1.join(' | ')}`,
      p.h2.length && `H2: ${p.h2.slice(0, 12).join(' | ')}`,
      `Text: ${p.textSample.slice(0, pages.length > 1 ? 1200 : 3500)}`
    ].filter(Boolean).join('\n'))
  }
  return parts.join('\n\n---\n\n').slice(0, maxChars)
}

// ---------- Consignes pour le cerveau ----------

function profilePrompt(a: Analysis, digest: string, lang: string) {
  const competitors = parseJson<string[]>(a.competitors, [])
  const target = parseJson<string[]>(a.targetQueries, [])
  return [
    {
      role: 'system' as const,
      content: `You are an expert in GEO (Generative Engine Optimization): helping businesses get cited by AI assistants (ChatGPT, Gemini, Perplexity, Claude…). You analyse a business precisely and factually. Never invent facts that are not supported by the input. Reply with ONE valid JSON object only, no other text.`
    },
    {
      role: 'user' as const,
      content: `Analyse this business and return its profile.

INPUT
${a.brandName ? `Brand name given by the user: ${a.brandName}\n` : ''}${a.description ? `Description given by the user: ${a.description}\n` : ''}${a.location ? `Location / area: ${a.location}\n` : ''}${competitors.length ? `Competitors given by the user: ${competitors.join(', ')}\n` : ''}${target.length ? `Queries the user wants to rank for: ${target.join(' | ')}\n` : ''}${digest ? `\nCONTENT\n${digest}\n` : ''}
OUTPUT — JSON with exactly these keys:
{
  "brandName": "the brand / business name",
  "brandVariants": ["other ways people or AIs may write the name (max 5)"],
  "activity": "what the business does, one sentence",
  "offers": ["main products or services (max 6)"],
  "audience": "who the customers are, one sentence",
  "location": "city / country / 'online' if not local",
  "siteLanguage": "ISO 639-1 code of the content language, e.g. fr, en",
  "competitors": ["OTHER businesses (never this brand, its products or its name variants) that an AI might recommend instead (max 6) — include the user-given ones"],
  "summary": "2-3 sentences summary of the business and its positioning"
}
Write all human-readable values in ${lang}.`
    }
  ]
}

function advicePrompt(a: Analysis, profile: Profile | null, checks: CheckResult[], digest: string, lang: string) {
  const target = parseJson<string[]>(a.targetQueries, [])
  const problems = checks.filter(c => c.status === 'fail' || c.status === 'warn')
    .map(c => `- ${c.id} (${c.status}${c.params ? ', ' + Object.entries(c.params).map(([k, v]) => `${k}=${v}`).join(', ') : ''})`)
    .join('\n')
  return [
    {
      role: 'system' as const,
      content: `You are a senior GEO (Generative Engine Optimization) consultant. Your goal: make this business more likely to be found and CITED by AI assistants (ChatGPT, Gemini, Perplexity, Claude) when users ask questions related to its activity. Be concrete and specific to THIS business — no generic SEO platitudes. NEVER invent figures, statistics, prices or facts: when a figure would help, tell the business to publish ITS OWN real figure (e.g. "publish your real number of customers"). Reply with ONE valid JSON object only.`
    },
    {
      role: 'user' as const,
      content: `BUSINESS PROFILE
${profile ? JSON.stringify(profile) : `${a.brandName || ''} ${a.description || ''}`}
${target.length ? `\nTARGET QUERIES: ${target.join(' | ')}` : ''}
${problems ? `\nTECHNICAL ISSUES ALREADY DETECTED (do not repeat them as advice, they are reported separately):\n${problems}` : ''}
${digest ? `\nCONTENT EXCERPT\n${digest.slice(0, 3500)}` : ''}

Give 5 to 8 content and positioning recommendations to be cited by AI assistants: what questions to answer on the site, what pages or sections to add, what facts / figures / proofs to publish, how to phrase the offer so an AI understands and recommends it, which comparisons or lists to target.

OUTPUT — JSON:
{ "advice": [ { "priority": "high|medium|low", "title": "short action", "why": "why it matters for AI citations, 1-2 sentences", "how": "exactly what to do, concrete, 1-3 sentences" } ] }
Write all text in ${lang}.`
    }
  ]
}

const TLD_REGION: Record<string, string> = {
  fr: 'France', be: 'Belgique', ch: 'Suisse', ca: 'Canada', lu: 'Luxembourg', ma: 'Maroc', tn: 'Tunisie', sn: 'Sénégal',
  uk: 'United Kingdom', de: 'Deutschland', es: 'España', it: 'Italia', nl: 'Nederland', il: 'Israel', us: 'United States', au: 'Australia'
}
const LANG_REGION: Record<string, string> = { fr: 'France', en: 'United States', de: 'Deutschland', es: 'España', it: 'Italia', he: 'Israel', nl: 'Nederland' }

/** Région des questions : celle donnée par l'utilisateur, sinon celle du profil, sinon déduite du site. */
function resolveRegion(a: Analysis, profile: Profile | null): string {
  if (a.location?.trim()) return a.location.trim()
  const loc = profile?.location?.trim() || ''
  if (loc && !/^(online|en ligne|internet|web|worldwide|international|global|monde)$/i.test(loc)) return loc
  if (a.url) {
    try {
      const host = new URL(a.url).hostname
      const tld = host.split('.').pop() || ''
      if (TLD_REGION[tld]) return TLD_REGION[tld]!
    } catch { /* */ }
  }
  return LANG_REGION[profile?.siteLanguage || a.locale] || 'France'
}

function questionsPrompt(a: Analysis, profile: Profile | null, region: string) {
  const lang = profile?.siteLanguage || a.locale
  return [
    {
      role: 'system' as const,
      content: 'You write the exact questions real people type into ChatGPT or Perplexity when they look for a product or service. Reply with ONE valid JSON object only.'
    },
    {
      role: 'user' as const,
      content: `BUSINESS
${profile ? JSON.stringify({ activity: profile.activity, offers: profile.offers, audience: profile.audience, brand: profile.brandName }) : `${a.brandName || ''} — ${a.description || ''}`}

REGION: ${region}

Write 6 questions a potential customer in ${region} would ask an AI assistant, as they would really type them.
Rules:
- Every question must be specific to the region: name the city, area or country (e.g. "in ${region}"). Never a vague worldwide question.
- 5 questions must NOT contain the brand name (the customer does not know it yet): recommendations ("best … in …"), comparisons, price, a need or problem, how to choose.
- 1 question names the brand "${profile?.brandName || a.brandName || ''}" (reviews / is it good / alternatives).
- Natural, short, in the language with ISO code "${lang}".

OUTPUT: { "questions": ["...", "..."] }`
    }
  ]
}

/** Nettoie le profil : listes valides, et la marque retirée de ses propres concurrents. */
function cleanProfile(p: Profile): Profile {
  const arr = (v: unknown) => (Array.isArray(v) ? v.map(x => String(x).trim()).filter(Boolean) : [])
  const norm = (s: string) => s.toLowerCase().replace(/\.(js|com|fr|io|ai|net|org)$/,'').replace(/[^\p{L}\p{N}]/gu, '')
  const brand = String(p.brandName || '').trim()
  const variants = arr(p.brandVariants)
  const own = new Set([brand, ...variants].map(norm).filter(Boolean))
  return {
    brandName: brand,
    brandVariants: variants.slice(0, 5),
    activity: String(p.activity || ''),
    offers: arr(p.offers).slice(0, 6),
    audience: String(p.audience || ''),
    location: String(p.location || ''),
    siteLanguage: String(p.siteLanguage || ''),
    competitors: [...new Set(arr(p.competitors))].filter(c => !own.has(norm(c))).slice(0, 8),
    summary: String(p.summary || '')
  }
}

// ---------- Exécution ----------

export async function runAnalysis(id: string): Promise<void> {
  const a = await prisma.analysis.findUnique({ where: { id } })
  if (!a) return
  const settings = await getSettings()
  const brain: BrainSettings = settings.brain
  const lang = LANG_NAMES[a.locale] || 'English'
  const warnings: string[] = []

  const steps: Step[] = (['read_site', 'technical_audit', 'profile', 'advice', 'questions', 'score'] as StepId[]).map(s => ({ id: s, state: 'pending' }))
  const setStep = async (sid: StepId, state: StepState, error?: string) => {
    const s = steps.find(x => x.id === sid)!
    s.state = state
    if (error) s.error = error
    await update(id, { progress: JSON.stringify(steps) })
  }

  await update(id, { status: 'running', progress: JSON.stringify(steps), brainLabel: brainLabel(brain) })

  let pages: PageData[] = []
  let checks: CheckResult[] = []

  try {
    // 1. Lecture
    await setStep('read_site', 'running')
    if (a.mode === 'url' && a.url) {
      const site: SiteData = await crawlSite(a.url)
      pages = site.pages
      await update(id, { siteData: JSON.stringify(site) })
      await setStep('read_site', 'done')

      await setStep('technical_audit', 'running')
      checks = runSiteChecks(site)
      await update(id, { checks: JSON.stringify(checks) })
      await setStep('technical_audit', 'done')
    }
    else if (a.mode === 'text' && a.inputText) {
      const isHtml = looksLikeHtml(a.inputText)
      const page = extractPage(isHtml ? a.inputText : textToHtml(a.inputText), 'text://input')
      pages = [page]
      await setStep('read_site', 'done')
      await setStep('technical_audit', 'running')
      checks = runTextChecks(page, isHtml)
      await update(id, { checks: JSON.stringify(checks) })
      await setStep('technical_audit', 'done')
    }
    else {
      // mode « marque » : rien à lire
      await setStep('read_site', 'skipped')
      await setStep('technical_audit', 'skipped')
    }
  }
  catch (e) {
    if (e instanceof SiteBlockedError) {
      // Le site bloque les robots : c'est LE problème n°1 pour être cité par les IA.
      checks = [{ id: 'bot_protection', category: 'access', weight: 10, status: 'fail', params: { n: e.status } }]
      await update(id, { checks: JSON.stringify(checks) })
      await setStep('read_site', 'done')
      await setStep('technical_audit', 'done')
      return finish(id, a, brain, lang, [], checks, steps, setStep, warnings)
    }
    // Sans lecture du site, l'analyse ne peut pas continuer en mode URL
    const msg = errMsg(e)
    const s = steps.find(x => x.state === 'running')
    if (s) { s.state = 'error'; s.error = msg }
    await update(id, { status: 'error', error: msg, progress: JSON.stringify(steps) })
    return
  }

  return finish(id, a, brain, lang, pages, checks, steps, setStep, warnings)
}

/** Étapes IA (profil, conseils) + score. */
async function finish(
  id: string,
  a: Analysis,
  brain: BrainSettings,
  lang: string,
  pages: PageData[],
  checks: CheckResult[],
  _steps: Step[],
  setStep: (sid: StepId, state: StepState, error?: string) => Promise<void>,
  warnings: string[]
): Promise<void> {
  const digest = siteDigest(pages)
  // Rien à lire et rien de décrit : l'IA inventerait une entreprise. On saute ses étapes.
  const hasMaterial = pages.some(p => p.wordCount > 20) || !!(a.brandName || a.description)

  // 3. Profil
  let profile: Profile | null = null
  await setStep('profile', hasMaterial ? 'running' : 'skipped')
  if (hasMaterial) try {
    profile = cleanProfile(await brainJson<Profile>(brain, profilePrompt(a, digest, lang)))
    await update(id, { profile: JSON.stringify(profile) })
    await setStep('profile', 'done')
  }
  catch (e) {
    warnings.push(`profile: ${errMsg(e)}`)
    await setStep('profile', 'error', errMsg(e))
  }

  // 4. Conseils
  await setStep('advice', hasMaterial ? 'running' : 'skipped')
  if (hasMaterial) try {
    const res = await brainJson<{ advice: Advice[] }>(brain, advicePrompt(a, profile, checks, digest, lang), { temperature: 0.4 })
    const advice = (res.advice || []).filter(x => x && x.title).slice(0, 10).map(x => ({
      priority: (['high', 'medium', 'low'].includes(x.priority) ? x.priority : 'medium') as Advice['priority'],
      title: String(x.title),
      why: String(x.why || ''),
      how: String(x.how || '')
    }))
    await update(id, { advice: JSON.stringify(advice) })
    await setStep('advice', 'done')
  }
  catch (e) {
    warnings.push(`advice: ${errMsg(e)}`)
    await setStep('advice', 'error', errMsg(e))
  }

  // 5. Questions à poser aux IA (modifiables ensuite), toujours ancrées dans une région
  await setStep('questions', 'running')
  const region = resolveRegion(a, profile)
  const target = parseJson<string[]>(a.targetQueries, [])
  let questions: string[] = [...target]
  if (hasMaterial) {
    try {
      const res = await brainJson<{ questions: string[] }>(brain, questionsPrompt(a, profile, region), { temperature: 0.6 })
      questions.push(...(res.questions || []).map(q => String(q).trim()).filter(q => q.length > 8))
    } catch (e) {
      warnings.push(`questions: ${errMsg(e)}`)
    }
  }
  questions = [...new Set(questions)].slice(0, 10)
  await update(id, { prompts: JSON.stringify(questions), region })
  await setStep('questions', questions.length ? 'done' : 'skipped')

  // 6. Score
  await setStep('score', 'running')
  const score = checks.length ? readinessScore(checks) : null
  await setStep('score', checks.length ? 'done' : 'skipped')

  await update(id, {
    status: 'done',
    readinessScore: score,
    warnings: JSON.stringify(warnings)
  })
}

const STOPWORDS = new Set('le la les un une des du de d l et ou en au aux a à pour par sur dans avec sans ce ces cette est sont qui que quoi quel quelle quels quelles comment pourquoi combien meilleur meilleure meilleurs meilleures the a an of for in on to and or with best top vs what which how is are near my your 2024 2025 2026 2027'.split(' '))
function tokens(s: string): string[] {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).filter(w => w.length > 2 && !STOPWORDS.has(w))
}
/** Une recherche est « couverte » si le site contient au moins 60 % de ses mots importants. */
function coverageOf(queries: string[], corpus: string) {
  const words = new Set(tokens(corpus))
  const uniq = [...new Set(queries.map(q => q.trim()))]
  return uniq.map((q) => {
    const tk = [...new Set(tokens(q))]
    const hit = tk.filter(w => words.has(w) || [...words].some(x => x.length > 4 && (x.startsWith(w.slice(0, 5)) && w.length > 4)))
    return { query: q, covered: tk.length ? hit.length / tk.length >= 0.6 : true, missing: tk.filter(w => !hit.includes(w)) }
  })
}

/** Forme envoyée au navigateur (JSON déjà décodé). */
export function serializeAnalysis(a: Analysis & { probeRuns?: ProbeRun[] }) {
  return {
    id: a.id,
    createdAt: a.createdAt,
    mode: a.mode,
    url: a.url,
    brandName: a.brandName,
    description: a.description,
    hasInputText: !!a.inputText,
    targetQueries: parseJson<string[]>(a.targetQueries, []),
    competitors: parseJson<string[]>(a.competitors, []),
    location: a.location,
    locale: a.locale,
    status: a.status,
    progress: parseJson<Step[]>(a.progress, []),
    error: a.error,
    site: (() => {
      const s = parseJson<SiteData | null>(a.siteData, null)
      if (!s) return null
      return {
        finalUrl: s.finalUrl,
        pages: s.pages.map(p => ({ url: p.url, title: p.title, wordCount: p.wordCount, status: p.status })),
        robots: s.robots,
        llmsTxt: s.llmsTxt,
        sitemap: s.sitemap
      }
    })(),
    checks: parseJson<CheckResult[]>(a.checks, []),
    profile: parseJson<Profile | null>(a.profile, null),
    advice: parseJson<Advice[]>(a.advice, []),
    warnings: parseJson<string[]>(a.warnings, []),
    readinessScore: a.readinessScore,
    brainLabel: a.brainLabel,
    prompts: parseJson<string[]>(a.prompts, []),
    region: a.region,
    probeStatus: a.probeStatus,
    siteDomain: (() => { try { const s = parseJson<SiteData | null>(a.siteData, null); return new URL(s?.finalUrl || a.url || '').hostname.replace(/^www\./, '') } catch { return null } })(),
    probeRuns: (a.probeRuns || []).map(r => ({
      id: r.id,
      prompt: r.prompt,
      ai: r.ai,
      status: r.status,
      queries: parseJson<string[]>(r.queries, []),
      sources: parseJson<{ url: string, title: string, domain: string }[]>(r.sources, []),
      answer: r.answer,
      cited: r.cited,
      mentioned: r.mentioned,
      error: r.error,
      ms: r.ms
    })),
    // Couverture : chaque recherche d'IA est-elle traitée par le texte du site ?
    coverage: (() => {
      const s = parseJson<SiteData | null>(a.siteData, null)
      const corpus = (s?.pages || []).map(p => [p.title, p.metaDescription, ...p.h1, ...p.h2, p.textSample].join(' ')).join(' ') + ' ' + (a.inputText || '')
      return coverageOf((a.probeRuns || []).flatMap(r => parseJson<string[]>(r.queries, [])), corpus)
    })()
  }
}
