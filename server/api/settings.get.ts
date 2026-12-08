export default defineEventHandler(async () => {
  return { settings: await getSettings(), keys: await brainKeyStatus() }
})
