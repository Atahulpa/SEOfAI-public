/**
 * Orchestration des sondes : chaque question × chaque IA activée.
 * Une IA qui échoue n'arrête pas les autres (règle de la FAQ) : l'échec est noté dans le rapport.
 */
import type { ProbeResult } from './probe-extract'

export interface AiInfo { id: string, name: string, kind: 'api' | 'web' }

export const ALL_AIS: AiInfo[] = [
  { id: 'gemini', name: 'Gemini', kind: 'api' }
]

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '')

function siteDomain(a: { url: string | null, siteData: string | null }): string {
  const site = parseJson<{ finalUrl?: string } | null>(a.siteData, null)
  const u = site?.finalUrl || a.url
  if (!u) return ''
  try { return new URL(u).hostname.replace(/^www\./, '') } catch { return '' }
}

function brandNames(a: { brandName: string | null, profile: string | null }): string[] {
  const p = parseJson<{ brandName?: string, brandVariants?: string[] } | null>(a.profile, null)
  return [a.brandName, p?.brandName, ...(p?.brandVariants || [])].filter((x): x is string => !!x && norm(x).length >= 3)
}

async function runOne(aiId: string, prompt: string, geminiModel: string): Promise<ProbeResult> {
  if (aiId === 'gemini') return probeGeminiApi(prompt, geminiModel)
  throw new Error(`Unknown AI: ${aiId}`)
}

let queue: Promise<void> = Promise.resolve()
export function enqueueProbes(analysisId: string) {
  queue = queue.then(() => runProbes(analysisId)).catch(e => console.error('[probes]', e))
}

async function runProbes(analysisId: string) {
  const a = await prisma.analysis.findUnique({ where: { id: analysisId } })
  if (!a) return
  const { probes } = await getSettings()
  const domain = siteDomain(a)
  const names = brandNames(a)
  const runs = await prisma.probeRun.findMany({ where: { analysisId, status: 'pending' }, orderBy: { createdAt: 'asc' } })

  // Par IA : l'API et le navigateur tournent en parallèle ; dans le navigateur, une conversation à la fois
  const byAi = new Map<string, typeof runs>()
  for (const r of runs) byAi.set(r.ai, [...(byAi.get(r.ai) || []), r])

  await Promise.all([...byAi.entries()].map(async ([ai, list]) => {
    let blocked: string | null = null
    for (const run of list) {
      if (blocked) {
        await prisma.probeRun.update({ where: { id: run.id }, data: { status: 'error', error: blocked } })
        continue
      }
      await prisma.probeRun.update({ where: { id: run.id }, data: { status: 'running' } })
      const t0 = Date.now()
      try {
        const r = await runOne(ai, run.prompt, probes.geminiModel)
        const cited = !!domain && r.sources.some(s => s.domain === domain || s.domain.endsWith(`.${domain}`) || norm(s.title).includes(norm(domain)))
        const answerNorm = norm(r.answer)
        const mentioned = names.some(n => answerNorm.includes(norm(n)))
        await prisma.probeRun.update({
          where: { id: run.id },
          data: { status: 'done', queries: JSON.stringify(r.queries), sources: JSON.stringify(r.sources), answer: r.answer, cited, mentioned, ms: Date.now() - t0 }
        })
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e)
        await prisma.probeRun.update({ where: { id: run.id }, data: { status: 'error', error: msg, ms: Date.now() - t0 } })
        // Pas connecté / pas de clé : inutile de réessayer les questions suivantes
        if (['gemini_key_missing', 'gemini_key_invalid', 'gemini_quota'].includes(msg)) blocked = msg
      }
      // Rythme raisonnable (quotas gratuits, usage normal)
      if (ai === 'gemini') await new Promise(r => setTimeout(r, 6000))
    }
  }))

  await prisma.analysis.update({ where: { id: analysisId }, data: { probeStatus: 'done' } })
}
