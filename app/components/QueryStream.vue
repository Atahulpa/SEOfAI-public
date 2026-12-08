<script setup lang="ts">
/**
 * Terminal animé : illustre ce que SEOfAI capture (les recherches cachées des IA).
 * Exemple illustratif, signalé comme tel à l'écran.
 */
const { t, locale } = useI18n()

type Line = { kind: 'prompt' | 'search' | 'result' | 'miss', ai?: string, text: string }

const SCRIPTS: Record<string, Line[]> = {
  fr: [
    { kind: 'prompt', text: 'Quelle est la meilleure formation photo en ligne ?' },
    { kind: 'search', ai: 'chatgpt', text: 'formation photographie en ligne avis 2026' },
    { kind: 'search', ai: 'chatgpt', text: 'cours photo débutant certifiant comparatif' },
    { kind: 'search', ai: 'gemini', text: 'meilleurs cours de photo en ligne France' },
    { kind: 'search', ai: 'perplexity', text: 'apprendre la photo seul vidéo exercices' },
    { kind: 'result', text: '14 sources lues · 3 marques recommandées' },
    { kind: 'miss', text: 'votre-site.fr absent — 2 requêtes non couvertes' }
  ],
  en: [
    { kind: 'prompt', text: 'What is the best online photography course?' },
    { kind: 'search', ai: 'chatgpt', text: 'online photography course reviews 2026' },
    { kind: 'search', ai: 'chatgpt', text: 'beginner photography certificate comparison' },
    { kind: 'search', ai: 'gemini', text: 'best online photo classes for beginners' },
    { kind: 'search', ai: 'perplexity', text: 'learn photography alone video exercises' },
    { kind: 'result', text: '14 sources read · 3 brands recommended' },
    { kind: 'miss', text: 'your-site.com missing — 2 queries not covered' }
  ]
}

const lines = computed(() => SCRIPTS[locale.value] || SCRIPTS.en!)
const shown = ref(0)
const typed = ref('')
let timer: ReturnType<typeof setTimeout> | undefined

function step() {
  const all = lines.value
  if (shown.value >= all.length) {
    timer = setTimeout(() => { shown.value = 0; typed.value = ''; step() }, 3200)
    return
  }
  const full = all[shown.value]!.text
  if (typed.value.length < full.length) {
    typed.value = full.slice(0, typed.value.length + 2)
    timer = setTimeout(step, 22)
  } else {
    shown.value++
    typed.value = ''
    timer = setTimeout(step, shown.value === 1 ? 700 : 420)
  }
}
onMounted(() => {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { shown.value = lines.value.length; return }
  step()
})
onBeforeUnmount(() => clearTimeout(timer))
watch(locale, () => { clearTimeout(timer); shown.value = 0; typed.value = ''; step() })

const aiColor: Record<string, string> = { chatgpt: 'text-(--ui-color-primary-400)', gemini: 'text-sky-400', perplexity: 'text-violet-400' }
const visible = computed(() => lines.value.slice(0, shown.value + 1).map((l, i) => ({ ...l, text: i === shown.value ? typed.value : l.text, typing: i === shown.value })))
</script>

<template>
  <div class="panel panel-corners overflow-hidden text-left">
    <div class="flex items-center gap-2 px-4 h-10 border-b border-(--ui-border)">
      <span class="size-2.5 rounded-full bg-(--ui-border-accented)" />
      <span class="size-2.5 rounded-full bg-(--ui-border-accented)" />
      <span class="size-2.5 rounded-full bg-(--ui-border-accented)" />
      <span class="eyebrow ml-2">{{ t('home.stream.title') }}</span>
      <span class="ml-auto inline-flex items-center gap-1.5 eyebrow text-(--ui-error)">
        <span class="size-1.5 rounded-full bg-(--ui-error) pulse-dot" /> live
      </span>
    </div>
    <div class="p-4 sm:p-5 font-mono text-[12.5px] leading-6 min-h-[232px]">
      <div v-for="(l, i) in visible" :key="i" class="flex gap-2 whitespace-pre-wrap break-words">
        <template v-if="l.kind === 'prompt'">
          <span class="text-(--ui-text-dimmed) shrink-0">user ›</span>
          <span class="text-(--ui-text-highlighted)">“{{ l.text }}<span v-if="l.typing" class="caret">▍</span>”</span>
        </template>
        <template v-else-if="l.kind === 'search'">
          <span :class="aiColor[l.ai!]" class="shrink-0 w-[86px]">{{ l.ai }}</span>
          <span class="text-(--ui-text-dimmed) shrink-0">→</span><span class="text-(--ui-text)">{{ l.text }}<span v-if="l.typing" class="caret">▍</span></span>
        </template>
        <template v-else-if="l.kind === 'result'">
          <span class="text-(--ui-success) shrink-0">✓</span><span class="text-(--ui-text-muted)">{{ l.text }}</span>
        </template>
        <template v-else>
          <span class="text-(--ui-warning) shrink-0">!</span><span class="text-(--ui-warning)">{{ l.text }}</span>
        </template>
      </div>
    </div>
    <div class="px-4 py-2 border-t border-(--ui-border) eyebrow !normal-case !tracking-normal">
      {{ t('home.stream.caption') }}
    </div>
  </div>
</template>
