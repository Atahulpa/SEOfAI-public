<script setup lang="ts">
const { t, locale, locales } = useI18n()
const localePath = useLocalePath()
const switchLocalePath = useSwitchLocalePath()
const route = useRoute()

const otherLocales = computed(() => (locales.value as { code: 'fr' | 'en', name: string }[]).filter(l => l.code !== locale.value))
const links = computed(() => [
  { label: t('nav.history'), to: localePath('/analyses'), icon: 'i-lucide-history' },
  { label: t('nav.settings'), to: localePath('/settings'), icon: 'i-lucide-sliders-horizontal' }
])
const isHome = computed(() => route.path === localePath('/'))
useHead({ htmlAttrs: { lang: locale } })
</script>

<template>
  <div class="min-h-screen flex flex-col relative isolate">
    <!-- décor -->
    <div class="pointer-events-none absolute inset-x-0 top-0 h-[640px] -z-10 bg-grid" />
    <div class="pointer-events-none absolute inset-x-0 top-0 h-[520px] -z-10 glow" />

    <header class="sticky top-0 z-20 border-b border-(--ui-border)/70 bg-(--ui-bg)/70 backdrop-blur-xl">
      <div class="max-w-6xl mx-auto px-4 sm:px-6 h-15 flex items-center gap-2">
        <NuxtLink :to="localePath('/')" class="mr-4">
          <AppLogo animated />
        </NuxtLink>
        <span class="hidden md:inline-flex items-center gap-1.5 eyebrow">
          <span class="size-1.5 rounded-full bg-(--ui-primary)" />
          {{ t('nav.status') }}
        </span>
        <nav class="flex items-center gap-1 ml-auto">
          <UButton
            v-for="l in links"
            :key="l.to"
            :to="l.to"
            :icon="l.icon"
            color="neutral"
            variant="ghost"
            size="sm"
          >
            <span class="hidden sm:inline">{{ l.label }}</span>
          </UButton>
          <UColorModeButton size="sm" color="neutral" variant="ghost" />
          <UButton
            v-for="l in otherLocales"
            :key="l.code"
            :to="switchLocalePath(l.code)"
            color="neutral"
            variant="ghost"
            size="sm"
            class="font-mono uppercase"
          >
            {{ l.code }}
          </UButton>
          <UButton v-if="!isHome" :to="localePath('/')" size="sm" icon="i-lucide-radar" class="ml-2">
            <span class="hidden sm:inline">{{ t('nav.analyze') }}</span>
          </UButton>
        </nav>
      </div>
    </header>

    <main class="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-10">
      <slot />
    </main>

    <footer class="border-t border-(--ui-border)">
      <div class="max-w-6xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-center gap-3 justify-between">
        <AppLogo />
        <p class="eyebrow">
          {{ t('footer') }}
        </p>
      </div>
    </footer>
  </div>
</template>
