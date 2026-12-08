export type CheckStatus = 'pass' | 'warn' | 'fail' | 'na'
export interface CheckResult { id: string, category: 'access' | 'structure' | 'content' | 'trust', weight: number, status: CheckStatus, params?: Record<string, string | number> }
export interface Step { id: string, state: 'pending' | 'running' | 'done' | 'skipped' | 'error', error?: string }
export interface Profile { brandName: string, brandVariants: string[], activity: string, offers: string[], audience: string, location: string, siteLanguage: string, competitors: string[], summary: string }
export interface Advice { priority: 'high' | 'medium' | 'low', title: string, why: string, how: string }
export interface AnalysisView {
  id: string
  createdAt: string
  mode: 'url' | 'brand' | 'text'
  url: string | null
  brandName: string | null
  description: string | null
  status: 'pending' | 'running' | 'done' | 'error'
  progress: Step[]
  error: string | null
  site: { finalUrl: string, pages: { url: string, title: string, wordCount: number, status: number }[] } | null
  checks: CheckResult[]
  profile: Profile | null
  advice: Advice[]
  warnings: string[]
  readinessScore: number | null
  brainLabel: string | null
  prompts: string[]
  region: string | null
  probeStatus: 'idle' | 'running' | 'done'
  siteDomain: string | null
  probeRuns: ProbeRunView[]
  coverage: { query: string, covered: boolean, missing: string[] }[]
}

export interface ProbeRunView {
  id: string
  prompt: string
  ai: string
  status: 'pending' | 'running' | 'done' | 'error'
  queries: string[]
  sources: { url: string, title: string, domain: string }[]
  answer: string | null
  cited: boolean
  mentioned: boolean
  error: string | null
  ms: number | null
}

export interface AiInfo { id: string, name: string, kind: 'api' | 'web' }

export const statusIcon: Record<string, string> = {
  pass: 'i-lucide-circle-check',
  warn: 'i-lucide-triangle-alert',
  fail: 'i-lucide-circle-x',
  na: 'i-lucide-circle-minus'
}
export const statusColor: Record<string, string> = {
  pass: 'text-(--ui-success)',
  warn: 'text-(--ui-warning)',
  fail: 'text-(--ui-error)',
  na: 'text-(--ui-text-dimmed)'
}
