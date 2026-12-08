/**
 * Sonde Gemini via l'API officielle avec l'outil « Google Search » :
 * Google renvoie directement les recherches effectuées (webSearchQueries) et les sources.
 */
import type { ProbeResult } from './probe-extract'
import { getApiKey } from './settings'

/** Modèles essayés dans l'ordre : la recherche Google est gratuite (avec quota) sur les modèles 2.5. */
const FREE_FALLBACKS = ['gemini-2.5-flash', 'gemini-2.5-flash-lite']

export async function probeGeminiApi(prompt: string, model: string): Promise<ProbeResult> {
  const key = await getApiKey('gemini')
  if (!key) throw new Error('gemini_key_missing')
  const models = [...new Set([model, ...FREE_FALLBACKS])]
  let lastError: Error | null = null
  for (const m of models) {
    try { return await callGemini(prompt, m, key) } catch (e) {
      lastError = e as Error
      // Clé refusée : inutile d'essayer un autre modèle
      if (/HTTP (400|401|403)\b[\s\S]*(API key|API_KEY|PERMISSION)/i.test(lastError.message)) throw new Error('gemini_key_invalid')
      // Quota dépassé, modèle indisponible ou surchargé : on essaie le suivant
      if (!/HTTP (404|429|500|503)\b/.test(lastError.message)) throw lastError
    }
  }
  if (lastError && /HTTP 429/.test(lastError.message)) throw new Error('gemini_quota')
  throw lastError ?? new Error('gemini_failed')
}

async function callGemini(prompt: string, model: string, key: string): Promise<ProbeResult> {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      tools: [{ google_search: {} }]
    }),
    signal: AbortSignal.timeout(120_000)
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`HTTP ${res.status} — ${text.slice(0, 300)}`)
  const data = JSON.parse(text)
  const cand = data.candidates?.[0] || {}
  const meta = cand.groundingMetadata || {}
  const answer = (cand.content?.parts || []).map((p: any) => p.text || '').join('').trim()
  const sources = (meta.groundingChunks || [])
    .map((c: any) => c.web)
    .filter((w: any) => w?.uri)
    // Google renvoie des liens de redirection : le titre contient le domaine réel
    .map((w: any) => ({ url: String(w.uri), title: String(w.title || ''), domain: String(w.domain || w.title || '').replace(/^www\./, '') }))
  return { queries: (meta.webSearchQueries || []).map(String), sources, answer: answer.slice(0, 8000) }
}
