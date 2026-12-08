// Au démarrage : les analyses interrompues par un redémarrage du serveur passent en erreur.
export default defineNitroPlugin(async () => {
  try {
    await prisma.analysis.updateMany({
      where: { status: { in: ['pending', 'running'] } },
      data: { status: 'error', error: 'interrupted' }
    })
    await prisma.analysis.updateMany({ where: { probeStatus: 'running' }, data: { probeStatus: 'done' } })
    await prisma.probeRun.updateMany({ where: { status: { in: ['pending', 'running'] } }, data: { status: 'error', error: 'interrupted' } })
  } catch (e) {
    console.error('[recover]', e)
  }
})
