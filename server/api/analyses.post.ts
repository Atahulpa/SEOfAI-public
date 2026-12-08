import { z } from 'zod'

const list = z.array(z.string().trim().min(1).max(200)).max(30).default([])

const Body = z.object({
  mode: z.enum(['url', 'brand', 'text']),
  url: z.string().trim().max(2000).optional(),
  brandName: z.string().trim().max(200).optional(),
  description: z.string().trim().max(3000).optional(),
  inputText: z.string().max(200_000).optional(),
  targetQueries: list,
  competitors: list,
  location: z.string().trim().max(200).optional(),
  locale: z.enum(['fr', 'en']).default('fr')
})

export default defineEventHandler(async (event) => {
  const parsed = Body.safeParse(await readBody(event))
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: 'invalid_input', data: parsed.error.issues })
  const b = parsed.data

  // TODO phase 5 : les modes « brand » et « text » seront réservés au palier Pro.
  let url: string | undefined
  if (b.mode === 'url') {
    if (!b.url) throw createError({ statusCode: 400, statusMessage: 'url_required' })
    try {
      url = normalizeUrl(b.url)
      await assertPublicUrl(url)
    } catch (e) {
      throw createError({ statusCode: 400, statusMessage: 'url_invalid', message: e instanceof Error ? e.message : String(e) })
    }
  }
  if (b.mode === 'brand' && !(b.brandName && b.description)) throw createError({ statusCode: 400, statusMessage: 'brand_required' })
  if (b.mode === 'text' && !(b.inputText && b.inputText.trim().length >= 50)) throw createError({ statusCode: 400, statusMessage: 'text_required' })

  const analysis = await prisma.analysis.create({
    data: {
      mode: b.mode,
      url,
      brandName: b.brandName || null,
      description: b.description || null,
      inputText: b.mode === 'text' ? b.inputText : null,
      targetQueries: JSON.stringify(b.targetQueries),
      competitors: JSON.stringify(b.competitors),
      location: b.location || null,
      locale: b.locale
    }
  })
  enqueueAnalysis(analysis.id)
  return { id: analysis.id }
})
