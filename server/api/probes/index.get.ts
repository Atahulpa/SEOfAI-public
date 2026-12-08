/** Liste des IA disponibles et ce qu'il faut pour chacune. */
export default defineEventHandler(async () => ({
  ais: ALL_AIS,
  geminiKey: !!(await getApiKey('gemini'))
}))
