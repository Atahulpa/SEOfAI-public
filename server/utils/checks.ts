/**
 * Règles fixes de l'audit GEO (sans IA) : fiables, gratuites, reproductibles.
 * Les textes (titre, explication, correction) sont dans i18n/locales : checks.<id>.*
 */
import type { PageData, SiteData } from './crawler'
import { AI_SEARCH_BOTS, AI_TRAINING_BOTS } from './crawler'

export type CheckStatus = 'pass' | 'warn' | 'fail' | 'na'
export type CheckCategory = 'access' | 'structure' | 'content' | 'trust'

export interface CheckResult {
  id: string
  category: CheckCategory
  weight: number
  status: CheckStatus
  params?: Record<string, string | number>
}

const avg = (nums: number[]) => (nums.length ? Math.round(nums.reduce((a, b) => a + b, 0) / nums.length) : 0)

function check(id: string, category: CheckCategory, weight: number, status: CheckStatus, params?: CheckResult['params']): CheckResult {
  return { id, category, weight, status, params }
}

/** Règles portant sur le contenu d'une ou plusieurs pages (utilisées aussi pour le texte collé en HTML). */
function contentChecks(pages: PageData[], home: PageData): CheckResult[] {
  const out: CheckResult[] = []
  const titleLen = home.title.length
  out.push(check('title', 'structure', 3,
    !titleLen ? 'fail' : titleLen < 15 || titleLen > 65 ? 'warn' : 'pass', { n: titleLen }))

  const descLen = home.metaDescription.length
  out.push(check('meta_description', 'structure', 3,
    !descLen ? 'fail' : descLen < 50 || descLen > 170 ? 'warn' : 'pass', { n: descLen }))

  out.push(check('h1', 'structure', 3,
    home.h1.length === 1 ? 'pass' : home.h1.length === 0 ? 'fail' : 'warn', { n: home.h1.length }))

  out.push(check('headings', 'structure', 2, home.h2.length >= 2 ? 'pass' : home.h2.length === 1 ? 'warn' : 'fail', { n: home.h2.length }))

  const words = avg(pages.map(p => p.wordCount))
  out.push(check('content_depth', 'content', 4, words >= 300 ? 'pass' : words >= 120 ? 'warn' : 'fail', { n: words }))

  const questions = pages.reduce((n, p) => n + p.questionHeadings.length, 0)
  out.push(check('question_headings', 'content', 3, questions >= 3 ? 'pass' : questions >= 1 ? 'warn' : 'fail', { n: questions }))

  out.push(check('faq', 'content', 3, pages.some(p => p.hasFaq) ? 'pass' : 'fail'))

  const types = [...new Set(pages.flatMap(p => p.jsonLdTypes))]
  out.push(check('schema_org', 'trust', 4, types.length ? 'pass' : 'fail', { list: types.slice(0, 8).join(', ') || '—' }))

  const ENTITY = ['Organization', 'LocalBusiness', 'Corporation', 'Person', 'Store', 'Restaurant', 'ProfessionalService', 'Product', 'Service', 'EducationalOrganization', 'Course']
  const hasEntity = types.some(t => ENTITY.includes(t) || /Business|Organization|Store|Service/.test(t))
  out.push(check('schema_entity', 'trust', 3, hasEntity ? 'pass' : 'fail'))

  out.push(check('open_graph', 'structure', 1, home.hasOpenGraph ? 'pass' : 'warn'))

  const imgs = pages.reduce((n, p) => n + p.imageCount, 0)
  const noAlt = pages.reduce((n, p) => n + p.imagesWithoutAlt, 0)
  const altPct = imgs ? Math.round(((imgs - noAlt) / imgs) * 100) : 100
  out.push(check('images_alt', 'structure', 1, !imgs ? 'na' : altPct >= 80 ? 'pass' : altPct >= 50 ? 'warn' : 'fail', { n: altPct }))

  out.push(check('lang_attr', 'structure', 1, home.lang ? 'pass' : 'warn', { lang: home.lang || '—' }))

  // Chiffres concrets : les IA citent plus volontiers les contenus factuels et chiffrés
  const stats = pages.reduce((n, p) => n + p.statsCount, 0)
  out.push(check('facts_stats', 'content', 3, stats >= 8 ? 'pass' : stats >= 3 ? 'warn' : 'fail', { n: stats }))

  // Contenu facile à extraire : listes et tableaux
  const lists = pages.reduce((n, p) => n + p.listItems, 0)
  const tables = pages.reduce((n, p) => n + p.tables, 0)
  out.push(check('structured_content', 'content', 2, tables > 0 || lists >= 6 ? 'pass' : lists >= 2 ? 'warn' : 'fail', { n: lists, t: tables }))
  return out
}

export function runSiteChecks(site: SiteData): CheckResult[] {
  const home = site.pages[0]!
  const out: CheckResult[] = []

  // --- Accès des IA ---
  const blockedSearch = AI_SEARCH_BOTS.filter(b => site.robots.bots[b] === 'blocked')
  out.push(check('robots_search_bots', 'access', 8, blockedSearch.length ? 'fail' : 'pass', { list: blockedSearch.join(', ') || '—' }))

  const blockedTraining = AI_TRAINING_BOTS.filter(b => site.robots.bots[b] === 'blocked')
  out.push(check('robots_training_bots', 'access', 1, blockedTraining.length ? 'warn' : 'pass', { list: blockedTraining.join(', ') || '—' }))

  out.push(check('robots_found', 'access', 1, site.robots.found ? 'pass' : 'warn'))

  const noindex = site.pages.filter(p => /noindex/.test(p.robotsMeta)).length
  out.push(check('noindex', 'access', 8, noindex ? 'fail' : 'pass', { n: noindex }))

  // Contenu invisible sans JavaScript (les robots d'IA n'exécutent généralement pas le JS)
  const jsOnly = home.wordCount < 80 && home.scriptCount >= 3
  out.push(check('js_rendering', 'access', 8, jsOnly ? 'fail' : home.wordCount < 150 ? 'warn' : 'pass', { n: home.wordCount }))

  out.push(check('https', 'access', 2, site.https ? 'pass' : 'fail'))
  out.push(check('sitemap', 'access', 2, site.sitemap.found ? 'pass' : 'warn', { n: site.sitemap.urlCount }))
  out.push(check('llms_txt', 'access', 1, site.llmsTxt.found ? 'pass' : 'warn'))

  const ms = home.responseMs
  out.push(check('response_time', 'access', 2, ms < 1500 ? 'pass' : ms < 3500 ? 'warn' : 'fail', { n: ms }))

  // --- Contenu & structure ---
  out.push(...contentChecks(site.pages, home))
  out.push(check('canonical', 'structure', 1, home.canonical ? 'pass' : 'warn'))

  // --- GEO de base ---
  out.push(check('robots_ai_explicit', 'access', 2, !site.robots.found ? 'warn' : site.robots.explicitAi.length ? 'pass' : 'warn', { list: site.robots.explicitAi.slice(0, 6).join(', ') || '—' }))

  const nosnippet = site.pages.filter(p => /nosnippet|max-snippet\s*:\s*0/.test(p.robotsMeta) || /nosnippet|max-snippet\s*:\s*0|noindex/.test(p.xRobotsTag)).length
  out.push(check('nosnippet', 'access', 6, nosnippet ? 'fail' : 'pass', { n: nosnippet }))

  const dated = site.pages.some(p => p.hasDateSignals) || site.sitemap.lastmod
  out.push(check('freshness', 'trust', 2, dated ? 'pass' : 'warn'))

  out.push(check('author', 'trust', 2, site.pages.some(p => p.hasAuthor) ? 'pass' : 'warn'))

  const citations = Math.max(...site.pages.map(p => p.externalCitations))
  out.push(check('outbound_citations', 'trust', 1, citations >= 3 ? 'pass' : 'warn', { n: citations }))

  const sameAs = Math.max(...site.pages.map(p => p.sameAsCount))
  out.push(check('same_as', 'trust', 2, sameAs >= 2 ? 'pass' : sameAs === 1 ? 'warn' : 'fail', { n: sameAs }))
  out.push(check('about_contact', 'trust', 2, site.pages.some(p => p.aboutOrContactLink) ? 'pass' : 'warn'))

  return out
}

/** Texte ou code collé (mode Pro « texte ») : seulement les règles de contenu applicables. */
export function runTextChecks(page: PageData, isHtml: boolean): CheckResult[] {
  if (isHtml) return contentChecks([page], page)
  return [
    check('content_depth', 'content', 4, page.wordCount >= 300 ? 'pass' : page.wordCount >= 120 ? 'warn' : 'fail', { n: page.wordCount }),
    check('question_headings', 'content', 3, page.questionHeadings.length >= 3 ? 'pass' : page.questionHeadings.length >= 1 ? 'warn' : 'fail', { n: page.questionHeadings.length }),
    check('faq', 'content', 3, page.hasFaq ? 'pass' : 'fail')
  ]
}

/** Score de préparation IA (0–100) : moyenne pondérée des règles. */
export function readinessScore(checks: CheckResult[]): number | null {
  const scored = checks.filter(c => c.status !== 'na')
  const total = scored.reduce((n, c) => n + c.weight, 0)
  if (!total) return null
  const got = scored.reduce((n, c) => n + c.weight * (c.status === 'pass' ? 1 : c.status === 'warn' ? 0.5 : 0), 0)
  return Math.round((got / total) * 100)
}
