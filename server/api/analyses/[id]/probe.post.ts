import { z } from 'zod'

const Body = z.object({
  prompts: z.array(z.string().trim().min(3).max(500)).min(1).max(15),
  region: z.string().trim().max(200).optional(),
  ais: z.array(z.string()).min(1).max(10)
})

/** Lance (ou relance) les sondes : questions modifiées × IA choisies. */
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')!
  const parsed = Body.safeParse(await readBody(event))
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: 'invalid_probe' })
  const a = await prisma.analysis.findUnique({ where: { id } })
  if (!a) throw createError({ statusCode: 404, statusMessage: 'not_found' })
  if (a.probeStatus === 'running') throw createError({ statusCode: 409, statusMessage: 'already_running' })

  const ais = parsed.data.ais.filter(x => ALL_AIS.some(a => a.id === x))
  const prompts = [...new Set(parsed.data.prompts)]
  await prisma.probeRun.deleteMany({ where: { analysisId: id } })
  await prisma.analysis.update({ where: { id }, data: { prompts: JSON.stringify(prompts), region: parsed.data.region || a.region, probeStatus: 'running' } })
  // Ordre : on fait toutes les IA pour la question 1, puis la question 2…
  for (const prompt of prompts) for (const ai of ais) await prisma.probeRun.create({ data: { analysisId: id, prompt, ai } })
  enqueueProbes(id)
  return { ok: true }
})
