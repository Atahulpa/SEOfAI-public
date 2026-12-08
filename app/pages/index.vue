<script setup lang="ts">
const { t, tm, rt } = useI18n()
useHead({ title: () => `SEOfAI — ${t('home.metaTitle')}` })
useSeoMeta({ description: () => t('home.subtitle') })

const facts = computed(() => [
  { value: t('home.facts.checksValue'), label: t('home.facts.checks') },
  { value: t('home.facts.aisValue'), label: t('home.facts.ais') },
  { value: t('home.facts.timeValue'), label: t('home.facts.time') }
])
const steps = computed(() => (tm('home.how.steps') as any[]).map(s => ({ title: rt(s.title), text: rt(s.text), soon: s.soon ? rt(s.soon) : '' })))
type Level = 'yes' | 'partial' | 'no'
const diffRows = computed(() => (tm('home.diff.rows') as any[]).map(r => ({ key: rt(r.key), label: rt(r.label), seo: rt(r.seo) as Level, trackers: rt(r.trackers) as Level, ours: rt(r.ours) as Level })))
const BASICS = 4
const diffGroups = computed(() => [
  { title: t('home.diff.basics'), rows: diffRows.value.slice(0, BASICS) },
  { title: t('home.diff.beyond'), rows: diffRows.value.slice(BASICS) }
])
const levelIcon: Record<Level, string> = { yes: 'i-lucide-check', partial: 'i-lucide-circle-dashed', no: 'i-lucide-minus' }
const whyStats = computed(() => (tm('home.why.stats') as any[]).map(x => ({ value: rt(x.value), text: rt(x.text), source: rt(x.source), url: rt(x.url) })))
const icons = ['i-lucide-globe', 'i-lucide-radar', 'i-lucide-file-check-2']
function scrollTop() { window.scrollTo({ top: 0, behavior: 'smooth' }) }
</script>

<template>
  <div class="space-y-28 pb-10">
    <!-- HERO -->
    <section class="grid lg:grid-cols-[1.05fr_.95fr] gap-12 items-center pt-6 lg:pt-12">
      <div class="space-y-7">
        <div class="inline-flex items-center gap-2 rounded-full border border-(--ui-border-accented) bg-(--ui-bg-elevated)/70 px-3 py-1">
          <span class="size-1.5 rounded-full bg-(--ui-primary) pulse-dot" />
          <span class="eyebrow !text-(--ui-text)">{{ t('home.badge') }}</span>
        </div>
        <h1 class="text-4xl sm:text-6xl font-semibold tracking-[-0.035em] leading-[1.02] text-balance">
          {{ t('home.title1') }} <span class="text-signal">{{ t('home.title2') }}</span>
        </h1>
        <p class="text-lg text-(--ui-text-muted) max-w-xl text-pretty leading-relaxed">
          {{ t('home.subtitle') }}
        </p>
        <AnalysisForm />
        <p class="eyebrow !normal-case !tracking-normal flex items-center gap-2">
          <UIcon name="i-lucide-shield-check" class="size-3.5 text-primary" /> {{ t('home.reassure') }}
        </p>
      </div>
      <QueryStream />
    </section>

    <!-- FAITS -->
    <section class="grid sm:grid-cols-3 border border-(--ui-border) rounded-xl overflow-hidden divide-y sm:divide-y-0 sm:divide-x divide-(--ui-border)">
      <div v-for="f in facts" :key="f.label" class="p-6 bg-(--ui-bg-elevated)/40">
        <p class="text-2xl sm:text-3xl font-semibold tracking-tight font-mono">
          {{ f.value }}
        </p>
        <p class="text-sm text-(--ui-text-muted) mt-1">
          {{ f.label }}
        </p>
      </div>
    </section>

    <!-- POURQUOI MAINTENANT -->
    <section class="grid lg:grid-cols-[.9fr_1.1fr] gap-10 items-start">
      <div class="space-y-4">
        <p class="eyebrow">
          {{ t('home.why.eyebrow') }}
        </p>
        <h2 class="text-3xl sm:text-4xl font-semibold tracking-tight text-balance">
          {{ t('home.why.title') }}
        </h2>
      </div>
      <div class="grid sm:grid-cols-2 gap-4">
        <div v-for="(s, i) in whyStats" :key="s.value" class="panel p-6 space-y-3">
          <p class="text-4xl font-semibold tracking-tight font-mono text-signal">
            {{ s.value }}
          </p>
          <p class="text-sm leading-relaxed">
            {{ s.text }}
          </p>
          <a :href="s.url" target="_blank" rel="noopener" class="eyebrow !normal-case !tracking-normal hover:text-primary inline-flex items-center gap-1">
            {{ s.source }} <UIcon name="i-lucide-arrow-up-right" class="size-3" />
          </a>
          <div v-if="i === whyStats.length - 1" class="border-t border-(--ui-border) pt-3 space-y-2">
            <p class="text-xs italic text-(--ui-text-muted)">
              {{ t('home.why.punch') }}
            </p>
            <button type="button" class="text-xs font-medium text-primary inline-flex items-center gap-1 hover:underline" @click="scrollTop">
              {{ t('home.why.punchCta') }} <UIcon name="i-lucide-arrow-right" class="size-3.5" />
            </button>
          </div>
        </div>
      </div>
    </section>

    <!-- DIFFÉRENCE -->
    <section class="space-y-10">
      <div class="max-w-3xl space-y-4">
        <p class="eyebrow">
          {{ t('home.diff.eyebrow') }}
        </p>
        <h2 class="text-3xl sm:text-4xl font-semibold tracking-tight text-balance">
          {{ t('home.diff.title') }}
        </h2>
        <p class="text-(--ui-text-muted) leading-relaxed">
          {{ t('home.diff.lead') }}
        </p>
      </div>
      <div class="panel overflow-x-auto">
        <table class="w-full min-w-[600px] text-sm border-collapse">
          <thead>
            <tr class="border-b border-(--ui-border)">
              <th class="text-left font-normal eyebrow p-4 w-[44%]">
                {{ t('home.diff.feature') }}
              </th>
              <th class="p-4 text-center bg-(--ui-primary)/8 border-x border-(--ui-primary)/30">
                <span class="inline-flex items-center gap-1.5 font-semibold text-primary">
                  <UIcon name="i-lucide-radar" class="size-4" /> {{ t('home.diff.colOurs') }}
                </span>
              </th>
              <th class="font-normal eyebrow p-4 text-center">
                {{ t('home.diff.colSeo') }}
              </th>
              <th class="font-normal eyebrow p-4 text-center">
                {{ t('home.diff.colTrackers') }}
              </th>
            </tr>
          </thead>
          <tbody v-for="(g, gi) in diffGroups" :key="g.title">
            <tr>
              <td class="pt-5 pb-2 px-4 eyebrow" :class="gi === 1 ? '!text-primary' : ''">
                {{ g.title }}
              </td>
              <td class="bg-(--ui-primary)/8 border-x border-(--ui-primary)/30" />
              <td colspan="2" />
            </tr>
            <tr v-for="r in g.rows" :key="r.key" class="border-t border-(--ui-border)/60">
              <td class="p-4 leading-snug">
                {{ r.label }}
              </td>
              <td class="p-4 text-center bg-(--ui-primary)/8 border-x border-(--ui-primary)/30">
                <span class="inline-flex items-center gap-1.5 text-xs font-medium text-primary">
                  <UIcon name="i-lucide-check-check" class="size-4" />
                  <span>{{ t('home.diff.yes') }}</span>
                </span>
              </td>
              <td v-for="(lv, li) in [r.seo, r.trackers]" :key="li" class="p-4 text-center">
                <span class="inline-flex items-center gap-1.5 text-xs" :class="lv === 'yes' ? 'text-(--ui-text)' : lv === 'partial' ? 'text-(--ui-text-muted)' : 'text-(--ui-text-dimmed)'">
                  <UIcon :name="levelIcon[lv]" class="size-4" />
                  <span>{{ t(`home.diff.${lv}`) }}</span>
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="text-xs text-(--ui-text-dimmed)">
        {{ t('home.diff.note') }}
      </p>
    </section>

    <!-- COMMENT ÇA MARCHE -->
    <section class="space-y-10">
      <div class="max-w-3xl space-y-4">
        <p class="eyebrow">
          {{ t('home.how.eyebrow') }}
        </p>
        <h2 class="text-3xl sm:text-4xl font-semibold tracking-tight text-balance">
          {{ t('home.how.title') }}
        </h2>
      </div>
      <ol class="grid md:grid-cols-3 gap-4">
        <li v-for="(s, i) in steps" :key="i" class="panel p-6 space-y-3">
          <div class="flex items-center justify-between">
            <span class="grid place-items-center size-9 rounded-lg bg-(--ui-primary)/10 text-primary">
              <UIcon :name="icons[i]!" class="size-5" />
            </span>
            <span class="font-mono text-xs text-(--ui-text-dimmed)">0{{ i + 1 }}</span>
          </div>
          <h3 class="font-semibold text-lg flex items-center gap-2">
            {{ s.title }}
            <span v-if="s.soon" class="font-mono text-[9px] uppercase tracking-wider rounded px-1 py-px border border-(--ui-border-accented) text-(--ui-text-muted)">{{ s.soon }}</span>
          </h3>
          <p class="text-sm text-(--ui-text-muted) leading-relaxed">
            {{ s.text }}
          </p>
        </li>
      </ol>
    </section>

    <!-- APPEL FINAL -->
    <section class="relative panel panel-corners overflow-hidden p-8 sm:p-12 text-center">
      <div class="absolute inset-0 -z-10 glow opacity-80" />
      <h2 class="text-3xl sm:text-4xl font-semibold tracking-tight text-balance max-w-2xl mx-auto">
        {{ t('home.cta.title') }}
      </h2>
      <p class="text-(--ui-text-muted) mt-3 max-w-xl mx-auto">
        {{ t('home.cta.text') }}
      </p>
      <UButton size="xl" class="mt-6" icon="i-lucide-radar" @click="scrollTop">
        {{ t('home.cta.button') }}
      </UButton>
    </section>
  </div>
</template>
