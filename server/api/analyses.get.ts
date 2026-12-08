export default defineEventHandler(async () => {
  const rows = await prisma.analysis.findMany({
    orderBy: { createdAt: 'desc' },
    take: 100,
    select: { id: true, createdAt: true, mode: true, url: true, brandName: true, status: true, readinessScore: true, profile: true }
  })
  return rows.map(r => ({
    id: r.id,
    createdAt: r.createdAt,
    mode: r.mode,
    url: r.url,
    brandName: r.brandName || parseJson<{ brandName?: string } | null>(r.profile, null)?.brandName || null,
    status: r.status,
    readinessScore: r.readinessScore
  }))
})
