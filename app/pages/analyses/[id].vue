<script setup lang="ts">
import type { AnalysisView, CheckResult } from '~/composables/useAnalysisTypes'
import { statusColor, statusIcon } from '~/composables/useAnalysisTypes'

const { t, te } = useI18n()
const route = useRoute()
const localePath = useLocalePath()
const id = route.params.id as string

const { data, error, refresh } = await useFetch<AnalysisView>(`/api/analyses/${id}`)

// Rafraîchissement automatique tant que l'analyse tourne
let timer: ReturnType<typeof setInterval> | undefined
const isRunning = computed(() => data.value && ['pending', 'running'].includes(data.value.status))
const probesRunning = computed(() => data.value?.probeStatus === 'running')
onMounted(() => {
  timer = setInterval(() => { if (isRunning.value || probesRunning.value) refresh() }, 2000)
})
onBeforeUnmount(() => clearInterval(timer))

const target = computed(() => data.value?.site?.finalUrl || data.value?.url || data.value?.brandName || data.value?.profile?.brandName || '')
useHead({ title: () => `SEOfAI — ${target.value}` })

const categories = ['access', 'content', 'trust', 'structure'] as const
const order = { fail: 0, warn: 1, pass: 2, na: 3 }
const checksBy = (cat: string) => (data.value?.checks || []).filter(c => c.category === cat).sort((a, b) => order[a.status] - order[b.status])
const counts = computed(() => {
  const c = { pass: 0, warn: 0, fail: 0 }
  for (const x of data.value?.checks || []) if (x.status in c) c[x.status as keyof typeof c]++
  return c
})
const checkText = (c: CheckResult) => {
  const key = `checks.${c.id}.${c.status}`
  return te(key) ? t(key, c.params || {}) : ''
}
const level = computed(() => {
  const s = data.value?.readinessScore ?? 0
  return s >= 75 ? 'high' : s >= 45 ? 'mid' : 'low'
})
const priorityColor = { high: 'error', medium: 'warning', low: 'neutral' } as const
const sortedAdvice = computed(() => [...(data.value?.advice || [])].sort((a, b) => ['high', 'medium', 'low'].indexOf(a.priority) - ['high', 'medium', 'low'].indexOf(b.priority)))

const stepIcon = (state: string) => ({
  pending: 'i-lucide-circle-dashed',
  running: 'i-lucide-loader-circle',
  done: 'i-lucide-circle-check',
  skipped: 'i-lucide-circle-minus',
  error: 'i-lucide-circle-x'
}[state] || 'i-lucide-circle')
const stepColor = (state: string) => ({ done: 'text-(--ui-success)', error: 'text-(--ui-error)', running: 'text-primary' }[state] || 'text-(--ui-text-dimmed)')

const catScore = (cat: string) => {
  const list = checksBy(cat).filter(c => c.status !== 'na')
  const total = list.reduce((n, c) => n + c.weight, 0)
  if (!total) return null
  return Math.round(list.reduce((n, c) => n + c.weight * (c.status === 'pass' ? 1 : c.status === 'warn' ? 0.5 : 0), 0) / total * 100)
}
const barColor = (v: number) => v >= 75 ? 'bg-(--ui-success)' : v >= 45 ? 'bg-(--ui-warning)' : 'bg-(--ui-error)'
const host = computed(() => { try { return new URL(target.value).host } catch { return target.value } })
const priorityDot = { high: 'bg-(--ui-error)', medium: 'bg-(--ui-warning)', low: 'bg-(--ui-text-dimmed)' } as const

async function remove() {
  await $fetch(`/api/analyses/${id}`, { method: 'DELETE' })
  await navigateTo(localePath('/analyses'))
}
</script>

<template>
  <div v-if="error" class="text-center py-24 space-y-4">
    <p class="eyebrow">404</p>
    <p>{{ t('report.notFound') }}</p>
    <UButton :to="localePath('/')" icon="i-lucide-radar">
      {{ t('report.newAnalysis') }}
    </UButton>
  </div>

  <div v-else-if="data" class="space-y-8">
    <!-- En-tête -->
    <div class="flex flex-wrap items-end gap-4">
      <div class="min-w-0 space-y-2">
        <p class="eyebrow">
          {{ t('report.eyebrow') }} · <span class="normal-case">#{{ data.id.slice(-6) }}</span>
        </p>
        <h1 class="text-3xl sm:text-4xl font-semibold tracking-tight truncate">
          {{ host }}
        </h1>
        <div class="flex flex-wrap gap-2 text-xs font-mono text-(--ui-text-muted)">
          <span class="rounded-md border border-(--ui-border) px-2 py-0.5">{{ new Date(data.createdAt).toLocaleString() }}</span>
          <span v-if="data.brainLabel" class="rounded-md border border-(--ui-border) px-2 py-0.5">{{ data.brainLabel }}</span>
          <span v-if="data.site?.pages.length" class="rounded-md border border-(--ui-border) px-2 py-0.5">{{ t('report.pagesCount', { n: data.site.pages.length }) }}</span>
        </div>
      </div>
      <div class="ml-auto flex gap-2">
        <UButton :to="localePath('/')" icon="i-lucide-plus" variant="outline" color="neutral">
          {{ t('report.newAnalysis') }}
        </UButton>
        <UButton icon="i-lucide-trash-2" variant="ghost" color="neutral" :aria-label="t('report.delete')" @click="remove" />
      </div>
    </div>

    <!-- Progression -->
    <div v-if="data.status !== 'done'" class="panel panel-corners overflow-hidden">
      <div class="flex items-center gap-4 p-6 border-b border-(--ui-border)">
        <div v-if="isRunning" class="relative size-14 shrink-0 rounded-full border border-(--ui-border-accented) overflow-hidden">
          <div class="absolute inset-0 radar-sweep" />
          <div class="absolute inset-[30%] rounded-full border border-(--ui-border-accented)" />
        </div>
        <UIcon v-else name="i-lucide-circle-x" class="size-10 text-(--ui-error) shrink-0" />
        <div>
          <p class="font-semibold text-lg">
            {{ isRunning ? t('report.running') : t('report.failed') }}
          </p>
          <p class="text-sm text-(--ui-text-muted)">
            {{ isRunning ? t('report.runningHint') : (data.error === 'interrupted' ? t('report.interrupted') : data.error) }}
          </p>
        </div>
      </div>
      <ul class="p-6 space-y-3 font-mono text-sm">
        <li v-for="(s, i) in data.progress" :key="s.id" class="flex items-start gap-3">
          <span class="text-(--ui-text-dimmed) w-6">{{ String(i + 1).padStart(2, '0') }}</span>
          <UIcon :name="stepIcon(s.state)" :class="[stepColor(s.state), s.state === 'running' && 'animate-spin']" class="size-4.5 mt-0.5 shrink-0" />
          <div class="min-w-0">
            <span :class="s.state === 'pending' ? 'text-(--ui-text-dimmed)' : ''">{{ t(`steps.${s.id}`) }}</span>
            <span class="text-(--ui-text-dimmed)"> · {{ t(`stepState.${s.state}`) }}</span>
            <p v-if="s.error" class="text-xs text-(--ui-error) break-all mt-1">
              {{ s.error }}
            </p>
          </div>
        </li>
      </ul>
    </div>

    <template v-if="data.status === 'done'">
      <UAlert v-if="data.warnings.length" color="warning" variant="subtle" icon="i-lucide-triangle-alert" :title="t('report.warnings')">
        <template #description>
          <ul class="text-xs list-disc pl-4 font-mono">
            <li v-for="w in data.warnings" :key="w" class="break-all">
              {{ w }}
            </li>
          </ul>
        </template>
      </UAlert>

      <!-- Score + catégories -->
      <section class="grid lg:grid-cols-[auto_1fr] gap-4">
        <div class="panel panel-corners p-6 flex flex-col sm:flex-row lg:flex-col items-center gap-5 lg:w-80">
          <ScoreRing v-if="data.readinessScore !== null" :score="data.readinessScore" />
          <div class="text-center sm:text-left lg:text-center space-y-2">
            <p class="eyebrow">
              {{ t('report.score') }}
            </p>
            <UBadge v-if="data.readinessScore !== null" :color="level === 'high' ? 'success' : level === 'mid' ? 'warning' : 'error'" variant="subtle">
              {{ t(`report.scoreLevels.${level}`) }}
            </UBadge>
            <p v-if="data.readinessScore === null" class="text-sm text-(--ui-text-muted)">
              {{ t('report.scoreNone') }}
            </p>
            <p v-if="data.checks.length" class="text-xs font-mono text-(--ui-text-muted)">
              <span class="text-(--ui-success)">{{ counts.pass }} OK</span> ·
              <span class="text-(--ui-warning)">{{ counts.warn }} ~</span> ·
              <span class="text-(--ui-error)">{{ counts.fail }} ✕</span>
            </p>
          </div>
        </div>
        <div class="panel p-6 space-y-5">
          <p class="text-sm text-(--ui-text-muted) leading-relaxed">
            {{ data.readinessScore !== null ? t('report.scoreHint') : t('report.scoreNone') }}
          </p>
          <div v-if="data.checks.length" class="grid sm:grid-cols-2 gap-x-8 gap-y-4">
            <div v-for="cat in categories" v-show="catScore(cat) !== null" :key="cat" class="space-y-1.5">
              <div class="flex justify-between text-sm">
                <span>{{ t(`report.categories.${cat}`) }}</span>
                <span class="font-mono text-(--ui-text-muted)">{{ catScore(cat) }}</span>
              </div>
              <div class="h-1.5 rounded-full bg-(--ui-bg-accented) overflow-hidden">
                <div class="h-full rounded-full transition-all duration-700" :class="barColor(catScore(cat) ?? 0)" :style="{ width: `${catScore(cat)}%` }" />
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- Recherche IA : le cœur du produit -->
      <ProbePanel :data="data" @refresh="refresh" />

      <!-- Profil -->
      <section v-if="data.profile" class="panel p-6 space-y-5">
        <div class="flex items-center gap-2">
          <UIcon name="i-lucide-scan-search" class="size-5 text-primary" />
          <h2 class="font-semibold">
            {{ t('report.profile') }}
          </h2>
        </div>
        <p class="text-lg leading-relaxed text-pretty">
          {{ data.profile.summary }}
        </p>
        <dl class="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-5 text-sm">
          <div v-if="data.profile.activity" class="sm:col-span-2 lg:col-span-1">
            <dt class="eyebrow mb-1">
              {{ t('report.profileFields.activity') }}
            </dt>
            <dd>{{ data.profile.activity }}</dd>
          </div>
          <div v-if="data.profile.audience">
            <dt class="eyebrow mb-1">
              {{ t('report.profileFields.audience') }}
            </dt>
            <dd>{{ data.profile.audience }}</dd>
          </div>
          <div v-if="data.profile.location">
            <dt class="eyebrow mb-1">
              {{ t('report.profileFields.location') }}
            </dt>
            <dd>{{ data.profile.location }}</dd>
          </div>
          <div v-if="data.profile.offers?.length">
            <dt class="eyebrow mb-1.5">
              {{ t('report.profileFields.offers') }}
            </dt>
            <dd class="flex flex-wrap gap-1.5">
              <UBadge v-for="o in data.profile.offers" :key="o" color="neutral" variant="soft">
                {{ o }}
              </UBadge>
            </dd>
          </div>
          <div v-if="data.profile.brandVariants?.length">
            <dt class="eyebrow mb-1.5">
              {{ t('report.profileFields.variants') }}
            </dt>
            <dd class="flex flex-wrap gap-1.5">
              <UBadge v-for="o in data.profile.brandVariants" :key="o" color="neutral" variant="outline" class="font-mono">
                {{ o }}
              </UBadge>
            </dd>
          </div>
          <div v-if="data.profile.competitors?.length">
            <dt class="eyebrow mb-1.5">
              {{ t('report.profileFields.competitors') }}
            </dt>
            <dd class="flex flex-wrap gap-1.5">
              <UBadge v-for="o in data.profile.competitors" :key="o" color="warning" variant="subtle">
                {{ o }}
              </UBadge>
            </dd>
          </div>
        </dl>
      </section>

      <!-- Conseils -->
      <section v-if="sortedAdvice.length" class="space-y-4">
        <div class="flex items-center gap-2">
          <UIcon name="i-lucide-target" class="size-5 text-primary" />
          <h2 class="font-semibold text-lg">
            {{ t('report.advice') }}
          </h2>
        </div>
        <ol class="grid md:grid-cols-2 gap-3">
          <li v-for="(a, i) in sortedAdvice" :key="i" class="panel p-5 space-y-3">
            <div class="flex items-start gap-3">
              <span class="font-mono text-xs text-(--ui-text-dimmed) mt-1">{{ String(i + 1).padStart(2, '0') }}</span>
              <div class="space-y-1 min-w-0">
                <p class="font-semibold leading-snug">
                  {{ a.title }}
                </p>
                <span class="inline-flex items-center gap-1.5 eyebrow !text-[10px]">
                  <span class="size-1.5 rounded-full" :class="priorityDot[a.priority]" /> {{ t(`report.priority.${a.priority}`) }}
                </span>
              </div>
            </div>
            <p v-if="a.why" class="text-sm text-(--ui-text-muted) leading-relaxed">
              {{ a.why }}
            </p>
            <p v-if="a.how" class="text-sm leading-relaxed border-l-2 border-(--ui-primary)/50 pl-3">
              {{ a.how }}
            </p>
          </li>
        </ol>
      </section>

      <!-- Audit technique -->
      <section v-if="data.checks.length" class="space-y-4">
        <div class="flex items-center gap-2">
          <UIcon name="i-lucide-list-checks" class="size-5 text-primary" />
          <h2 class="font-semibold text-lg">
            {{ t('report.checks') }}
          </h2>
        </div>
        <div class="grid lg:grid-cols-2 gap-4">
          <div v-for="cat in categories" v-show="checksBy(cat).length" :key="cat" class="panel overflow-hidden">
            <div class="flex items-center justify-between px-5 py-3 border-b border-(--ui-border) bg-(--ui-bg-muted)/50">
              <span class="eyebrow">{{ t(`report.categories.${cat}`) }}</span>
              <span class="font-mono text-xs text-(--ui-text-muted)">{{ catScore(cat) ?? '—' }}/100</span>
            </div>
            <ul class="divide-y divide-(--ui-border)">
              <li v-for="c in checksBy(cat)" :key="c.id" class="px-5 py-4 flex gap-3">
                <UIcon :name="statusIcon[c.status]!" :class="statusColor[c.status]" class="size-5 mt-0.5 shrink-0" />
                <div class="space-y-1 min-w-0">
                  <p class="font-medium text-sm">
                    {{ t(`checks.${c.id}.title`) }}
                  </p>
                  <p class="text-sm text-(--ui-text-muted) break-words leading-relaxed">
                    {{ checkText(c) }}
                  </p>
                  <p v-if="c.status === 'fail' || c.status === 'warn'" class="text-sm leading-relaxed border-l-2 border-(--ui-primary)/50 pl-3 mt-2">
                    {{ t(`checks.${c.id}.fix`) }}
                  </p>
                </div>
              </li>
            </ul>
          </div>
        </div>
      </section>

      <!-- Pages lues -->
      <section v-if="data.site?.pages.length" class="panel p-5">
        <p class="eyebrow mb-3">
          {{ t('report.pagesRead') }}
        </p>
        <ul class="text-sm space-y-1.5 font-mono">
          <li v-for="p in data.site.pages" :key="p.url" class="flex gap-3">
            <a :href="p.url" target="_blank" rel="noopener" class="text-primary truncate hover:underline">{{ p.url }}</a>
            <span class="text-(--ui-text-dimmed) shrink-0 ml-auto">{{ t('report.words', { n: p.wordCount }) }}</span>
          </li>
        </ul>
      </section>

      <p class="text-xs text-center text-(--ui-text-dimmed) font-mono">
        {{ t('report.disclaimer') }}
      </p>
    </template>
  </div>
</template>
