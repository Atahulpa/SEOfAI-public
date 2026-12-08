/**
 * Le « cerveau » : l'IA qui lit le site, construit le profil et rédige les conseils.
 * Chaque fournisseur est interchangeable depuis la page Réglages.
 */
import type { BrainSettings } from './settings'

export interface BrainMessage { role: 'system' | 'user' | 'assistant', content: string }
export interface BrainCallOptions { json?: boolean, temperature?: number, timeoutMs?: number }

const OPENAI_COMPAT_URLS: Record<string, string> = {
  openai: 'https://api.openai.com/v1',
  openrouter: 'https://openrouter.ai/api/v1'
}

export function brainLabel(s: BrainSettings): string {
  const names: Record<string, string> = { lmstudio: 'LM Studio', gemini: 'Gemini', openai: 'OpenAI', openrouter: 'OpenRouter', custom: 'Custom' }
  return `${names[s.provider] || s.provider} · ${s.model}`
}

async function keyFor(provider: string): Promise<string> {
  if (provider === 'gemini' || provider === 'openai' || provider === 'openrouter') return getApiKey(provider)
  return ''
}

export const brainKeyStatus = apiKeyStatus

async function fetchJson(url: string, init: RequestInit, timeoutMs: number): Promise<any> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) })
  const text = await res.text()
  if (!res.ok) throw new Error(`HTTP ${res.status} — ${text.slice(0, 300)}`)
  try { return JSON.parse(text) } catch { throw new Error(`Réponse non JSON : ${text.slice(0, 200)}`) }
}

/** Retire les blocs de réflexion (<think>…</think>) des modèles qui en produisent. */
function stripThinking(text: string): string {
  return text.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/^[\s\S]*?<\/think>/i, '').trim()
}

export async function brainChat(settings: BrainSettings, messages: BrainMessage[], opts: BrainCallOptions = {}): Promise<string> {
  // Les modèles locaux sont lents : on leur laisse beaucoup plus de temps
  const isLocal = settings.provider === 'lmstudio' || settings.provider === 'custom'
  const timeoutMs = opts.timeoutMs ?? (isLocal ? 900_000 : 180_000)
  if (settings.noThink) {
    messages = messages.map((m, i) => i === messages.length - 1 && m.role === 'user' ? { ...m, content: `${m.content}\n\n/no_think` } : m)
  }
  const temperature = opts.temperature ?? 0.3

  if (settings.provider === 'gemini') {
    const key = await keyFor('gemini')
    if (!key) throw new Error('Clé Gemini manquante (à saisir dans Réglages)')
    const system = messages.filter(m => m.role === 'system').map(m => m.content).join('\n\n')
    const contents = messages.filter(m => m.role !== 'system').map(m => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }]
    }))
    const body: any = {
      contents,
      generationConfig: { temperature, ...(opts.json ? { responseMimeType: 'application/json' } : {}) }
    }
    if (system) body.systemInstruction = { parts: [{ text: system }] }
    const data = await fetchJson(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(settings.model)}:generateContent`,
      { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body) },
      timeoutMs
    )
    const text = (data.candidates?.[0]?.content?.parts || []).map((p: any) => p.text || '').join('')
    if (!text) throw new Error('Réponse vide de Gemini')
    return stripThinking(text)
  }

  // Tous les autres : API compatible OpenAI (LM Studio, OpenAI, OpenRouter, custom)
  const baseUrl = (OPENAI_COMPAT_URLS[settings.provider] || settings.baseUrl).replace(/\/+$/, '')
  const key = await keyFor(settings.provider)
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (key) headers.authorization = `Bearer ${key}`
  // En streaming : la réponse arrive au fil de l'eau, ce qui évite les coupures
  // de Node.js (5 min sans en-têtes) avec les modèles locaux lents.
  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ model: settings.model, messages, temperature, stream: true }),
    signal: AbortSignal.timeout(timeoutMs)
  })
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status} — ${(await res.text()).slice(0, 300)}`)
  let text = ''
  let buffer = ''
  const decoder = new TextDecoder()
  for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
    buffer += decoder.decode(chunk, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() || ''
    for (const line of lines) {
      const l = line.trim()
      if (!l.startsWith('data:')) continue
      const payload = l.slice(5).trim()
      if (payload === '[DONE]') continue
      try {
        const j = JSON.parse(payload)
        if (j.error) throw new Error(typeof j.error === 'string' ? j.error : JSON.stringify(j.error))
        text += j.choices?.[0]?.delta?.content || ''
      } catch (e) {
        if (e instanceof Error && !(e instanceof SyntaxError)) throw e
      }
    }
  }
  if (!text.trim()) throw new Error('Réponse vide du modèle')
  return stripThinking(text)
}

/** Demande du JSON et le lit de façon tolérante (les petits modèles ajoutent souvent du texte autour). */
export async function brainJson<T>(settings: BrainSettings, messages: BrainMessage[], opts: BrainCallOptions = {}): Promise<T> {
  const raw = await brainChat(settings, messages, { ...opts, json: true })
  return extractJson<T>(raw)
}

export function extractJson<T>(raw: string): T {
  let s = raw.replace(/```(?:json)?/gi, '').trim()
  const start = s.search(/[{[]/)
  if (start === -1) throw new Error(`Pas de JSON dans la réponse : ${raw.slice(0, 200)}`)
  const open = s[start]
  const close = open === '{' ? '}' : ']'
  const end = s.lastIndexOf(close)
  s = s.slice(start, end + 1)
  try {
    return JSON.parse(s) as T
  } catch {
    // réparations courantes : virgules finales
    return JSON.parse(s.replace(/,\s*([}\]])/g, '$1')) as T
  }
}

export async function listBrainModels(settings: BrainSettings): Promise<string[]> {
  if (settings.provider === 'gemini') {
    const key = await keyFor('gemini')
    if (!key) return []
    const data = await fetchJson('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': key } }, 15_000)
    return (data.models || [])
      .filter((m: any) => (m.supportedGenerationMethods || []).includes('generateContent'))
      .map((m: any) => String(m.name).replace(/^models\//, ''))
  }
  const baseUrl = (OPENAI_COMPAT_URLS[settings.provider] || settings.baseUrl).replace(/\/+$/, '')
  const key = await keyFor(settings.provider)
  const data = await fetchJson(`${baseUrl}/models`, { headers: key ? { authorization: `Bearer ${key}` } : {} }, 15_000)
  return (data.data || []).map((m: any) => m.id).filter((id: string) => !/embed/i.test(id))
}
