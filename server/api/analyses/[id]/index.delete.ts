export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')!
  await prisma.analysis.deleteMany({ where: { id } })
  return { ok: true }
})
