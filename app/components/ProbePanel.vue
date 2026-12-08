<script setup lang="ts">
import type { AiInfo, AnalysisView } from '~/composables/useAnalysisTypes'

const props = defineProps<{ data: AnalysisView }>()
const emit = defineEmits<{ refresh: [] }>()
const { t, te } = useI18n()
const localePath = useLocalePath()

const { data: info } = await useFetch<{ ais: AiInfo[], geminiKey: boolean }>('/api/probes')
const { data: settings } = await useFetch<{ settings: { probes: { enabled: string[] } } }>('/api/settings')

const prompts = ref<string[]>([...props.data.prompts])
const region = ref(props.data.region || '')
const enabledAis = computed(() => settings.value?.settings.probes.enabled || ['gemini'])
// Seules les IA activées dans Réglages sont proposées (Gemini API par défaut)
const offeredAis = computed(() => (info.value?.ais || []).filter(a => enabledAis.value.includes(a.id)))
const selected = ref<string[]>([...enabledAis.value])
const launching = ref(false)
const launchError = ref('')
const editing = ref(!props.data.probeRuns.length)

watch(() => props.data.prompts, (v) => { if (!editing.value || !prompts.value.length) prompts.value = [...v] })

const aiName = (id: string) => info.value?.ais.find(a => a.id === id)?.name || id
const running = computed(() => props.data.probeStatus === 'running')
const runs = computed(() => props.data.probeRuns)
const done = computed(() => runs.value.filter(r => r.status === 'done'))
const aisUsed = computed(() => [...new Set(runs.value.map(r => r.ai))])
const promptsUsed = computed(() => [...new Set(runs.value.map(r => r.prompt))])
const runFor = (prompt: string, ai: string) => runs.value.find(r => r.prompt === prompt && r.ai === ai)

const totalQueries = computed(() => new Set(done.value.flatMap(r => r.queries)).size)
const citedCount = computed(() => done.value.filter(r => r.cited).length)
const mentionedCount = computed(() => done.value.filter(r => r.mentioned).length)
const visibility = computed(() => done.value.length ? Math.round(done.value.filter(r => r.cited || r.mentioned).length / done.value.length * 100) : null)
const progressPct = computed(() => runs.value.length ? Math.round(runs.value.filter(r => r.status === 'done' || r.status === 'error').length / runs.value.length * 100) : 0)

// Sites cités à votre place
const topDomains = computed(() => {
  const m = new Map<string, number>()
  for (const r of done.value) for (const d of new Set(r.sources.map(s => s.domain))) if (d && d !== props.data.siteDomain) m.set(d, (m.get(d) || 0) + 1)
  return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12)
})
const maxDomain = computed(() => topDomains.value[0]?.[1] || 1)
const uncovered = computed(() => props.data.coverage.filter(c => !c.covered))
const coveredSet = computed(() => new Set(props.data.coverage.filter(c => c.covered).map(c => c.query)))

const perAi = computed(() => aisUsed.value.map((ai) => {
  const list = runs.value.filter(r => r.ai === ai)
  const ok = list.filter(r => r.status === 'done')
  const err = list.find(r => r.status === 'error')?.error || null
  return { ai, total: list.length, done: ok.length, cited: ok.filter(r => r.cited).length, mentioned: ok.filter(r => r.mentioned).length, searches: ok.reduce((n, r) => n + r.queries.length, 0), error: err }
}))

const errorText = (e: string | null) => {
  if (!e) return ''
  const key = `probe.errors.${e}`
  return te(key) ? t(key) : e
}

function addPrompt() { prompts.value.push('') }
function removePrompt(i: number) { prompts.value.splice(i, 1) }
function toggleAi(id: string) {
  selected.value = selected.value.includes(id) ? selected.value.filter(x => x !== id) : [...selected.value, id]
}

async function launch() {
  launchError.value = ''
  const list = prompts.value.map(p => p.trim()).filter(p => p.length >= 3)
  if (!list.length || !selected.value.length) { launchError.value = t('probe.needInput'); return }
  launching.value = true
  try {
    await $fetch(`/api/analyses/${props.data.id}/probe`, { method: 'POST', body: { prompts: list, region: region.value, ais: selected.value } })
    editing.value = false
    emit('refresh')
  } catch (e: any) {
    launchError.value = e?.data?.statusMessage || t('form.errors.generic')
  } finally {
    launching.value = false
  }
}

const statusIcon = (s?: string) => ({ pending: 'i-lucide-circle-dashed', running: 'i-lucide-loader-circle', done: 'i-lucide-circle-check', error: 'i-lucide-circle-x' }[s || ''] || 'i-lucide-minus')
const statusClass = (s?: string) => ({ running: 'text-primary animate-spin', done: 'text-(--ui-success)', error: 'text-(--ui-error)' }[s || ''] || 'text-(--ui-text-dimmed)')
</script>

<template>
  <section class="space-y-4">
    <div class="flex flex-wrap items-center gap-2">
      <UIcon name="i-lucide-radar" class="size-5 text-primary" />
      <h2 class="font-semibold text-lg">
        {{ t('probe.title') }}
      </h2>
      <UButton v-if="!editing && !running" size="xs" variant="outline" color="neutral" icon="i-lucide-pencil" class="ml-auto" @click="editing = true">
        {{ t('probe.edit') }}
      </UButton>
    </div>

    <!-- Éditeur -->
    <div v-if="editing && !running" class="panel panel-corners p-6 space-y-6">
      <p class="text-sm text-(--ui-text-muted)">
        {{ t('probe.intro') }}
      </p>
      <UFormField :label="t('probe.region')" :hint="t('probe.regionHint')">
        <UInput v-model="region" icon="i-lucide-map-pin" class="w-full sm:w-80" />
      </UFormField>
      <div class="space-y-2">
        <p class="eyebrow">
          {{ t('probe.questions') }}
        </p>
        <div v-for="(p, i) in prompts" :key="i" class="flex gap-2">
          <span class="font-mono text-xs text-(--ui-text-dimmed) w-6 pt-2.5">{{ String(i + 1).padStart(2, '0') }}</span>
          <UInput v-model="prompts[i]" class="flex-1" />
          <UButton icon="i-lucide-x" color="neutral" variant="ghost" :aria-label="t('report.delete')" @click="removePrompt(i)" />
        </div>
        <UButton size="sm" variant="ghost" icon="i-lucide-plus" @click="addPrompt">
          {{ t('probe.addQuestion') }}
        </UButton>
      </div>
      <div class="space-y-2">
        <p class="eyebrow">
          {{ t('probe.ais') }}
        </p>
        <div class="flex flex-wrap gap-2">
          <button
            v-for="a in offeredAis"
            :key="a.id"
            type="button"
            class="inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm transition-colors"
            :class="selected.includes(a.id) ? 'border-(--ui-primary)/60 bg-(--ui-primary)/10 text-(--ui-text-highlighted)' : 'border-(--ui-border) text-(--ui-text-muted) hover:text-(--ui-text-highlighted)'"
            @click="toggleAi(a.id)"
          >
            <UIcon :name="selected.includes(a.id) ? 'i-lucide-square-check' : 'i-lucide-square'" class="size-4" />
            {{ a.name }}
            <span class="font-mono text-[9px] uppercase tracking-wider text-(--ui-text-dimmed)">{{ a.kind === 'api' ? 'API' : 'web' }}</span>
          </button>
        </div>
        <p class="text-xs text-(--ui-text-muted)">
          {{ t('probe.loginHint') }}
          <NuxtLink :to="localePath('/settings')" class="text-primary hover:underline">{{ t('nav.settings') }}</NuxtLink>
        </p>
      </div>
      <UAlert v-if="launchError" color="error" variant="soft" :title="launchError" />
      <UButton size="lg" icon="i-lucide-radar" :loading="launching" @click="launch">
        {{ runs.length ? t('probe.relaunch') : t('probe.launch') }} · {{ prompts.filter(p => p.trim()).length * selected.length }} {{ t('probe.conversations') }}
      </UButton>
    </div>

    <!-- Progression -->
    <div v-if="runs.length" class="panel overflow-x-auto">
      <div class="flex items-center gap-3 px-5 py-3 border-b border-(--ui-border)">
        <span class="eyebrow">{{ running ? t('probe.running') : t('probe.matrix') }}</span>
        <span v-if="region || data.region" class="eyebrow !normal-case !tracking-normal ml-auto inline-flex items-center gap-1"><UIcon name="i-lucide-map-pin" class="size-3" /> {{ data.region }}</span>
        <span v-if="running" class="font-mono text-xs text-primary">{{ progressPct }}%</span>
      </div>
      <table class="w-full text-sm">
        <thead>
          <tr class="text-left">
            <th class="px-5 py-2 font-normal eyebrow">
              {{ t('probe.question') }}
            </th>
            <th v-for="ai in aisUsed" :key="ai" class="px-3 py-2 font-normal eyebrow text-center whitespace-nowrap">
              {{ aiName(ai) }}
            </th>
          </tr>
        </thead>
        <tbody class="divide-y divide-(--ui-border)">
          <tr v-for="p in promptsUsed" :key="p">
            <td class="px-5 py-2.5 max-w-md">
              {{ p }}
            </td>
            <td v-for="ai in aisUsed" :key="ai" class="px-3 py-2.5 text-center">
              <template v-if="runFor(p, ai)?.status === 'done'">
                <span v-if="runFor(p, ai)?.cited" class="inline-flex items-center gap-1 text-(--ui-success) font-mono text-xs"><UIcon name="i-lucide-link" class="size-3.5" />{{ t('probe.citedShort') }}</span>
                <span v-else-if="runFor(p, ai)?.mentioned" class="inline-flex items-center gap-1 text-(--ui-warning) font-mono text-xs"><UIcon name="i-lucide-message-circle" class="size-3.5" />{{ t('probe.mentionedShort') }}</span>
                <span v-else class="inline-flex items-center gap-1 text-(--ui-text-dimmed) font-mono text-xs"><UIcon name="i-lucide-eye-off" class="size-3.5" />{{ t('probe.absentShort') }}</span>
              </template>
              <UTooltip v-else :text="errorText(runFor(p, ai)?.error || null)" :disabled="runFor(p, ai)?.status !== 'error'">
                <UIcon :name="statusIcon(runFor(p, ai)?.status)" :class="statusClass(runFor(p, ai)?.status)" class="size-4" />
              </UTooltip>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- Erreurs par IA -->
    <template v-for="a in perAi" :key="a.ai">
      <UAlert v-if="a.error && !a.done && !running" color="warning" variant="subtle" icon="i-lucide-plug" :title="`${aiName(a.ai)} — ${errorText(a.error)}`" />
    </template>

    <template v-if="done.length">
      <!-- Indicateurs -->
      <div class="grid grid-cols-2 lg:grid-cols-4 border border-(--ui-border) rounded-xl overflow-hidden divide-x divide-y lg:divide-y-0 divide-(--ui-border)">
        <div class="p-5 bg-(--ui-bg-elevated)/40">
          <p class="text-3xl font-semibold font-mono" :class="visibility !== null && visibility >= 50 ? 'text-(--ui-success)' : visibility ? 'text-(--ui-warning)' : 'text-(--ui-error)'">
            {{ visibility ?? '—' }}%
          </p>
          <p class="text-sm text-(--ui-text-muted)">
            {{ t('probe.kpi.visibility') }}
          </p>
        </div>
        <div class="p-5 bg-(--ui-bg-elevated)/40">
          <p class="text-3xl font-semibold font-mono">
            {{ citedCount }}<span class="text-(--ui-text-dimmed) text-lg">/{{ done.length }}</span>
          </p>
          <p class="text-sm text-(--ui-text-muted)">
            {{ t('probe.kpi.cited') }}
          </p>
        </div>
        <div class="p-5 bg-(--ui-bg-elevated)/40">
          <p class="text-3xl font-semibold font-mono">
            {{ mentionedCount }}<span class="text-(--ui-text-dimmed) text-lg">/{{ done.length }}</span>
          </p>
          <p class="text-sm text-(--ui-text-muted)">
            {{ t('probe.kpi.mentioned') }}
          </p>
        </div>
        <div class="p-5 bg-(--ui-bg-elevated)/40">
          <p class="text-3xl font-semibold font-mono text-signal">
            {{ totalQueries }}
          </p>
          <p class="text-sm text-(--ui-text-muted)">
            {{ t('probe.kpi.searches') }}
          </p>
        </div>
      </div>

      <div class="grid lg:grid-cols-[1.3fr_1fr] gap-4">
        <!-- Ce que les IA ont recherché -->
        <div class="panel panel-corners overflow-hidden">
          <div class="px-5 py-3 border-b border-(--ui-border) flex items-center gap-2">
            <span class="eyebrow">{{ t('probe.searchedTitle') }}</span>
          </div>
          <div class="divide-y divide-(--ui-border)">
            <div v-for="p in promptsUsed" :key="p" class="px-5 py-4 space-y-2.5">
              <p class="text-sm text-(--ui-text-muted)">
                “{{ p }}”
              </p>
              <div v-for="ai in aisUsed" :key="ai">
                <div v-if="runFor(p, ai)?.status === 'done'" class="flex gap-3 font-mono text-[12.5px]">
                  <span class="w-24 shrink-0 text-primary truncate">{{ aiName(ai) }}</span>
                  <div v-if="runFor(p, ai)!.queries.length" class="flex flex-col gap-1 min-w-0">
                    <span v-for="q in runFor(p, ai)!.queries" :key="q" class="flex items-start gap-2">
                      <UIcon :name="coveredSet.has(q) ? 'i-lucide-check' : 'i-lucide-circle-alert'" :class="coveredSet.has(q) ? 'text-(--ui-success)' : 'text-(--ui-warning)'" class="size-3.5 mt-0.5 shrink-0" />
                      <span class="break-words">{{ q }}</span>
                    </span>
                  </div>
                  <span v-else class="text-(--ui-text-dimmed)">{{ t('probe.noSearch') }}</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="space-y-4">
          <!-- Sites cités à votre place -->
          <div class="panel p-5 space-y-3">
            <p class="eyebrow">
              {{ t('probe.competitorsTitle') }}
            </p>
            <p v-if="!topDomains.length" class="text-sm text-(--ui-text-muted)">
              {{ t('probe.noSources') }}
            </p>
            <div v-for="[d, n] in topDomains" :key="d" class="space-y-1">
              <div class="flex justify-between text-sm">
                <a :href="`https://${d}`" target="_blank" rel="noopener" class="font-mono hover:text-primary truncate">{{ d }}</a>
                <span class="font-mono text-(--ui-text-muted)">×{{ n }}</span>
              </div>
              <div class="h-1 rounded-full bg-(--ui-bg-accented) overflow-hidden">
                <div class="h-full rounded-full bg-(--ui-warning)" :style="{ width: `${n / maxDomain * 100}%` }" />
              </div>
            </div>
          </div>

          <!-- Requêtes non couvertes -->
          <div class="panel p-5 space-y-3">
            <p class="eyebrow">
              {{ t('probe.uncoveredTitle') }}
            </p>
            <p class="text-sm text-(--ui-text-muted)">
              {{ uncovered.length ? t('probe.uncoveredHint') : t('probe.allCovered') }}
            </p>
            <ul class="space-y-1.5 font-mono text-[12.5px]">
              <li v-for="c in uncovered.slice(0, 15)" :key="c.query">
                {{ c.query }}
                <span v-if="c.missing.length" class="text-(--ui-text-dimmed)"> — {{ t('probe.missingWords') }} {{ c.missing.join(', ') }}</span>
              </li>
            </ul>
          </div>

          <!-- Par IA -->
          <div class="panel p-5 space-y-2">
            <p class="eyebrow">
              {{ t('probe.perAi') }}
            </p>
            <div v-for="a in perAi" :key="a.ai" class="flex items-center justify-between text-sm">
              <span>{{ aiName(a.ai) }}</span>
              <span class="font-mono text-xs text-(--ui-text-muted)">{{ a.done }}/{{ a.total }} · {{ a.searches }} {{ t('probe.searchesShort') }} · {{ a.cited }} {{ t('probe.citedShort') }}</span>
            </div>
          </div>
        </div>
      </div>
    </template>
  </section>
</template>
