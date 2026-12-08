export type BrainProvider = 'lmstudio' | 'gemini' | 'openai' | 'openrouter' | 'custom'

export interface BrainSettings {
  provider: BrainProvider
  model: string
  /** Utilisé par lmstudio et custom (API compatible OpenAI) */
  baseUrl: string
  /** Réduit la phase de « réflexion » des modèles Qwen et similaires (ajoute /no_think) */
  noThink: boolean
}

export interface ProbeSettings {
  /** IA activées : chatgpt, gemini (API), perplexity, claude, gemini-web, copilot, lechat, grok, meta */
  enabled: string[]
  /** Modèle Gemini utilisé pour la sonde API */
  geminiModel: string
  /** Enregistre les échanges réseau bruts (pour régler une nouvelle IA) */
  debug: boolean
  /** Version du format : permet de remettre les bons choix par défaut après un changement */
  v?: number
}

export interface AppSettings {
  brain: BrainSettings
  probes: ProbeSettings
}

export const DEFAULT_SETTINGS: AppSettings = {
  brain: { provider: 'lmstudio', model: 'qwen2.5-coder-7b-instruct-mlx', baseUrl: 'http://localhost:1234/v1', noThink: false },
  // Par défaut : Gemini par l'API gratuite (fiable). Les IA pilotées dans le navigateur sont expérimentales.
  probes: { enabled: ['gemini'], geminiModel: 'gemini-2.5-flash', debug: false, v: 2 }
}

export async function getSettings(): Promise<AppSettings> {
  const rows = await prisma.setting.findMany()
  const map = Object.fromEntries(rows.map(r => [r.key, parseJson<any>(r.value, undefined)]))
  return {
    brain: { ...DEFAULT_SETTINGS.brain, ...(map.brain || {}) },
    // Anciens réglages (avant le passage au mode API) : on repart des valeurs par défaut
    probes: { ...DEFAULT_SETTINGS.probes, ...(Array.isArray(map.probes?.enabled) && map.probes?.v === 2 ? map.probes : {}) }
  }
}

export async function saveSettings(partial: Partial<AppSettings>): Promise<AppSettings> {
  for (const [key, value] of Object.entries(partial)) {
    if (value === undefined) continue
    await prisma.setting.upsert({
      where: { key },
      create: { key, value: JSON.stringify(value) },
      update: { value: JSON.stringify(value) }
    })
  }
  return getSettings()
}

/** Clés d'API saisies dans les Réglages (jamais renvoyées au navigateur). Le fichier .env reste prioritaire. */
export type SecretName = 'gemini' | 'openai' | 'openrouter'

export async function getApiKey(name: SecretName): Promise<string> {
  const cfg = useRuntimeConfig()
  const env = name === 'gemini' ? cfg.geminiApiKey : name === 'openai' ? cfg.openaiApiKey : cfg.openrouterApiKey
  if (env) return env
  const row = await prisma.setting.findUnique({ where: { key: 'secrets' } })
  return String(parseJson<Record<string, string>>(row?.value, {})[name] || '')
}

export async function saveApiKey(name: SecretName, value: string) {
  const row = await prisma.setting.findUnique({ where: { key: 'secrets' } })
  const secrets = parseJson<Record<string, string>>(row?.value, {})
  if (value) secrets[name] = value
  else delete secrets[name]
  const json = JSON.stringify(secrets)
  await prisma.setting.upsert({ where: { key: 'secrets' }, create: { key: 'secrets', value: json }, update: { value: json } })
}

export async function apiKeyStatus() {
  return {
    gemini: !!(await getApiKey('gemini')),
    openai: !!(await getApiKey('openai')),
    openrouter: !!(await getApiKey('openrouter'))
  }
}
