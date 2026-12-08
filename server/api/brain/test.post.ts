import { z } from 'zod'

const Body = z.object({
  provider: z.enum(['lmstudio', 'gemini', 'openai', 'openrouter', 'custom']),
  model: z.string().trim().min(1),
  baseUrl: z.string().trim(),
  noThink: z.boolean().default(false)
})

/** Teste le cerveau avec les réglages fournis (avant même de les enregistrer). */
export default defineEventHandler(async (event) => {
  const parsed = Body.safeParse(await readBody(event))
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: 'invalid_settings' })
  const t0 = Date.now()
  try {
    const reply = await brainChat(parsed.data, [
      { role: 'user', content: 'Reply with exactly the word OK and nothing else.' }
    ], { temperature: 0, timeoutMs: 120_000 })
    return { ok: true, ms: Date.now() - t0, reply: reply.slice(0, 200) }
  } catch (e) {
    return { ok: false, ms: Date.now() - t0, error: e instanceof Error ? e.message : String(e) }
  }
})
