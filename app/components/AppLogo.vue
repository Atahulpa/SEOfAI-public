<script setup lang="ts">
defineProps<{ animated?: boolean }>()
</script>

<template>
  <span class="inline-flex items-center gap-2.5 font-semibold tracking-tight">
    <span class="relative size-7 rounded-lg border border-(--ui-border-accented) bg-(--ui-bg-elevated) overflow-hidden grid place-items-center">
      <span v-if="animated" class="absolute inset-0.5 radar-sweep" />
      <svg viewBox="0 0 28 28" class="relative size-5">
        <circle cx="14" cy="14" r="10" fill="none" stroke="currentColor" stroke-opacity=".35" />
        <circle cx="14" cy="14" r="5.5" fill="none" stroke="currentColor" stroke-opacity=".35" />
        <path d="M14 14 L21.5 6.5" stroke="var(--ui-primary)" stroke-width="2" stroke-linecap="round" />
        <circle cx="14" cy="14" r="1.8" fill="var(--ui-primary)" />
        <circle cx="19" cy="17" r="1.4" fill="var(--ui-primary)" class="pulse-dot" />
      </svg>
    </span>
    <span class="text-[17px]">SEO<span class="text-primary font-mono">f</span>AI</span>
  </span>
</template>
