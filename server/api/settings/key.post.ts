import { z } from 'zod'

/** Enregistre (ou efface) une clé d'API saisie dans les Réglages. La clé n'est jamais renvoyée. */
const Body = z.object({
  name: z.enum(['gemini', 'openai', 'openrouter']),
  value: z.string().trim().max(300)
})

export default defineEventHandler(async (event) => {
  const parsed = Body.safeParse(await readBody(event))
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: 'invalid_key' })
  await saveApiKey(parsed.data.name, parsed.data.value)
  return { keys: await apiKeyStatus() }
})
