export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')!
  const a = await prisma.analysis.findUnique({ where: { id }, include: { probeRuns: { orderBy: { createdAt: 'asc' } } } })
  if (!a) throw createError({ statusCode: 404, statusMessage: 'not_found' })
  return serializeAnalysis(a)
})
