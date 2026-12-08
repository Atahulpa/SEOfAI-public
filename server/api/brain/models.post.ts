import { z } from 'zod'

const Body = z.object({
  provider: z.enum(['lmstudio', 'gemini', 'openai', 'openrouter', 'custom']),
  baseUrl: z.string().trim()
})

export default defineEventHandler(async (event) => {
  const parsed = Body.safeParse(await readBody(event))
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: 'invalid_settings' })
  try {
    return { models: await listBrainModels({ ...parsed.data, model: '', noThink: false }) }
  } catch (e) {
    return { models: [], error: e instanceof Error ? e.message : String(e) }
  }
})
