<script setup lang="ts">
const { t } = useI18n()
const localePath = useLocalePath()
useHead({ title: () => `SEOfAI — ${t('history.title')}` })

interface Row { id: string, createdAt: string, mode: string, url: string | null, brandName: string | null, status: string, readinessScore: number | null }
const { data } = await useFetch<Row[]>('/api/analyses')

const statusColor = { pending: 'neutral', running: 'info', done: 'success', error: 'error' } as const
const modeIcon: Record<string, string> = { url: 'i-lucide-globe', brand: 'i-lucide-building-2', text: 'i-lucide-file-text' }
</script>

<template>
  <div class="space-y-6">
    <div class="space-y-2">
      <p class="eyebrow">
        {{ t('history.eyebrow') }}
      </p>
      <h1 class="text-3xl font-semibold tracking-tight">
        {{ t('history.title') }}
      </h1>
    </div>
    <UCard v-if="!data?.length" class="text-center">
      <p class="text-(--ui-text-muted) mb-4">
        {{ t('history.empty') }}
      </p>
      <UButton :to="localePath('/')" icon="i-lucide-radar">
        {{ t('nav.analyze') }}
      </UButton>
    </UCard>
    <UCard v-else :ui="{ body: 'p-0 sm:p-0' }">
      <ul class="divide-y divide-(--ui-border)">
        <li v-for="r in data" :key="r.id">
          <NuxtLink :to="localePath(`/analyses/${r.id}`)" class="flex items-center gap-3 px-4 py-3 hover:bg-(--ui-bg-elevated)">
            <UIcon :name="modeIcon[r.mode] || 'i-lucide-circle'" class="size-5 text-(--ui-text-muted) shrink-0" />
            <div class="min-w-0 flex-1">
              <p class="font-medium truncate font-mono text-sm">
                {{ r.url || r.brandName || '—' }}
              </p>
              <p class="text-xs text-(--ui-text-muted)">
                {{ new Date(r.createdAt).toLocaleString() }}
              </p>
            </div>
            <UBadge :color="statusColor[r.status as keyof typeof statusColor] || 'neutral'" variant="soft">
              {{ t(`history.status.${r.status}`) }}
            </UBadge>
            <span class="w-14 text-right font-mono font-semibold tabular-nums" :class="r.readinessScore === null ? 'text-(--ui-text-dimmed)' : r.readinessScore >= 75 ? 'text-(--ui-success)' : r.readinessScore >= 45 ? 'text-(--ui-warning)' : 'text-(--ui-error)'">{{ r.readinessScore ?? '—' }}</span>
          </NuxtLink>
        </li>
      </ul>
    </UCard>
  </div>
</template>
