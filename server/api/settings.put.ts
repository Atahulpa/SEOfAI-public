import { z } from 'zod'

const Body = z.object({
  brain: z.object({
    provider: z.enum(['lmstudio', 'gemini', 'openai', 'openrouter', 'custom']),
    model: z.string().trim().min(1).max(200),
    baseUrl: z.string().trim().url().max(500),
    noThink: z.boolean().default(false)
  }).optional(),
  probes: z.object({
    enabled: z.array(z.string().max(30)).max(20),
    geminiModel: z.string().trim().min(1).max(100),
    debug: z.boolean()
  }).optional()
})

export default defineEventHandler(async (event) => {
  const parsed = Body.safeParse(await readBody(event))
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: 'invalid_settings', data: parsed.error.issues })
  return { settings: await saveSettings(parsed.data), keys: await brainKeyStatus() }
})
