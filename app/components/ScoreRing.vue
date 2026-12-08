<script setup lang="ts">
const props = defineProps<{ score: number }>()
const r = 52
const c = 2 * Math.PI * r
const color = computed(() => props.score >= 75 ? 'var(--ui-success)' : props.score >= 45 ? 'var(--ui-warning)' : 'var(--ui-error)')
</script>

<template>
  <div class="relative size-40 shrink-0" :style="{ filter: `drop-shadow(0 0 18px color-mix(in oklab, ${color} 35%, transparent))` }">
    <svg viewBox="0 0 120 120" class="size-full -rotate-90">
      <circle cx="60" cy="60" :r="r" fill="none" stroke="var(--ui-bg-accented)" stroke-width="8" />
      <circle
        cx="60"
        cy="60"
        :r="r"
        fill="none"
        :stroke="color"
        stroke-width="8"
        stroke-linecap="round"
        :stroke-dasharray="c"
        :stroke-dashoffset="c * (1 - score / 100)"
        style="transition: stroke-dashoffset .8s ease"
      />
    </svg>
    <div class="absolute inset-0 flex flex-col items-center justify-center">
      <span class="text-5xl font-semibold tracking-tight font-mono">{{ score }}</span>
      <span class="text-xs font-mono text-(--ui-text-dimmed)">/ 100</span>
    </div>
  </div>
</template>
