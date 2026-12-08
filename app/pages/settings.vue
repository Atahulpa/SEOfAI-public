<script setup lang="ts">
type Provider = 'lmstudio' | 'gemini' | 'openai' | 'openrouter' | 'custom'
interface SettingsRes {
  settings: { brain: { provider: Provider, model: string, baseUrl: string, noThink: boolean }, probes: { enabled: string[], geminiModel: string, debug: boolean, v?: number } }
  keys: { gemini: boolean, openai: boolean, openrouter: boolean }
}

const { t } = useI18n()
const toast = useToast()
useHead({ title: () => `SEOfAI — ${t('settings.title')}` })

const { data } = await useFetch<SettingsRes>('/api/settings')
const brain = reactive({ ...data.value!.settings.brain })
const probes = reactive({ ...data.value!.settings.probes, enabled: [...data.value!.settings.probes.enabled] })
const { data: probeInfo } = await useFetch<{ ais: { id: string, name: string, kind: 'api' | 'web' }[], geminiKey: boolean }>('/api/probes')
function toggleProbe(id: string, on: boolean) {
  probes.enabled = on ? [...new Set([...probes.enabled, id])] : probes.enabled.filter(x => x !== id)
}
const keys = computed(() => data.value!.keys)
const apiAis = computed(() => (probeInfo.value?.ais || []).filter(a => a.kind === 'api'))

// Clé Gemini saisie ici (stockée sur ton ordinateur, jamais réaffichée)
const geminiKeyInput = ref('')
const savingKey = ref(false)
async function saveGeminiKey(clear = false) {
  savingKey.value = true
  try {
    const res = await $fetch<{ keys: SettingsRes['keys'] }>('/api/settings/key', { method: 'POST', body: { name: 'gemini', value: clear ? '' : geminiKeyInput.value } })
    data.value = { ...data.value!, keys: res.keys }
    if (probeInfo.value) probeInfo.value = { ...probeInfo.value, geminiKey: res.keys.gemini }
    geminiKeyInput.value = ''
    toast.add({ title: t(clear ? 'settings.keyCleared' : 'settings.keySaved'), color: 'success', icon: 'i-lucide-check' })
  } finally {
    savingKey.value = false
  }
}

const providers = computed(() => (['lmstudio', 'gemini', 'openai', 'openrouter', 'custom'] as Provider[])
  .map(p => ({ label: t(`settings.providers.${p}`), value: p })))
const needsBaseUrl = computed(() => brain.provider === 'lmstudio' || brain.provider === 'custom')
const needsKey = computed(() => ['gemini', 'openai', 'openrouter'].includes(brain.provider))
const hasKey = computed(() => keys.value[brain.provider as 'gemini' | 'openai' | 'openrouter'])

const DEFAULTS: Record<Provider, { model: string, baseUrl?: string }> = {
  lmstudio: { model: 'qwen2.5-coder-7b-instruct-mlx', baseUrl: 'http://localhost:1234/v1' },
  gemini: { model: 'gemini-flash-latest' },
  openai: { model: 'gpt-4o-mini' },
  openrouter: { model: 'openrouter/auto' },
  custom: { model: '', baseUrl: 'http://localhost:11434/v1' }
}

const models = ref<string[]>([])
const modelsError = ref('')
const loadingModels = ref(false)
async function loadModels() {
  loadingModels.value = true
  modelsError.value = ''
  const res = await $fetch<{ models: string[], error?: string }>('/api/brain/models', { method: 'POST', body: { provider: brain.provider, baseUrl: brain.baseUrl } })
  models.value = res.models
  modelsError.value = res.error || ''
  loadingModels.value = false
}

let initializing = true
watch(() => brain.provider, (p) => {
  if (initializing) return
  brain.model = DEFAULTS[p].model
  if (DEFAULTS[p].baseUrl) brain.baseUrl = DEFAULTS[p].baseUrl!
  models.value = []
  testResult.value = null
  loadModels()
})
onMounted(() => { initializing = false; loadModels() })

const testing = ref(false)
const testResult = ref<{ ok: boolean, ms: number, reply?: string, error?: string } | null>(null)
async function test() {
  testing.value = true
  testResult.value = await $fetch('/api/brain/test', { method: 'POST', body: { ...brain } })
  testing.value = false
}

const saving = ref(false)
async function save() {
  saving.value = true
  try {
    data.value = await $fetch<SettingsRes>('/api/settings', { method: 'PUT', body: { brain: { ...brain }, probes: { ...probes } } })
    toast.add({ title: t('settings.saved'), color: 'success', icon: 'i-lucide-check' })
  } catch (e: any) {
    toast.add({ title: e?.data?.statusMessage || 'Error', color: 'error' })
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="space-y-6 max-w-3xl">
    <div class="space-y-2">
      <p class="eyebrow">
        {{ t('settings.eyebrow') }}
      </p>
      <h1 class="text-3xl font-semibold tracking-tight">
        {{ t('settings.title') }}
      </h1>
    </div>

    <UCard :ui="{ body: 'space-y-5' }">
      <template #header>
        <h2 class="font-semibold flex items-center gap-2">
          <UIcon name="i-lucide-brain" class="text-primary" /> {{ t('settings.brain') }}
        </h2>
        <p class="text-sm text-(--ui-text-muted) mt-1">
          {{ t('settings.brainHint') }}
        </p>
      </template>

      <UFormField :label="t('settings.provider')">
        <USelect v-model="brain.provider" :items="providers" class="w-full" />
      </UFormField>

      <UAlert v-if="needsKey" :color="hasKey ? 'success' : 'warning'" variant="soft" :icon="hasKey ? 'i-lucide-key-round' : 'i-lucide-triangle-alert'" :title="hasKey ? t('settings.keyOk') : t('settings.keyMissing')" />

      <UFormField v-if="needsBaseUrl" :label="t('settings.baseUrl')">
        <UInput v-model="brain.baseUrl" class="w-full" @change="loadModels" />
      </UFormField>

      <UFormField :label="t('settings.model')" :error="modelsError || undefined">
        <div class="flex gap-2">
          <UInputMenu v-if="models.length" v-model="brain.model" :items="models" create-item class="flex-1" @create="(v: string) => brain.model = v" />
          <UInput v-else v-model="brain.model" class="flex-1" />
          <UButton icon="i-lucide-refresh-cw" color="neutral" variant="outline" :loading="loadingModels" :aria-label="t('settings.refreshModels')" @click="loadModels" />
        </div>
      </UFormField>

      <USwitch v-model="brain.noThink" :label="t('settings.noThink')" :description="t('settings.noThinkHint')" />

      <div class="flex flex-wrap gap-2">
        <UButton icon="i-lucide-plug-zap" color="neutral" variant="outline" :loading="testing" @click="test">
          {{ t('settings.test') }}
        </UButton>
        <UButton icon="i-lucide-save" :loading="saving" @click="save">
          {{ t('settings.save') }}
        </UButton>
      </div>
      <UAlert
        v-if="testResult"
        :color="testResult.ok ? 'success' : 'error'"
        variant="soft"
        :title="testResult.ok ? t('settings.testOk', { ms: testResult.ms, reply: testResult.reply }) : t('settings.testFail', { error: testResult.error })"
        class="break-all"
      />
    </UCard>

    <UCard :ui="{ body: 'space-y-4' }">
      <template #header>
        <h2 class="font-semibold flex items-center gap-2">
          <UIcon name="i-lucide-radar" class="text-primary" /> {{ t('settings.probes') }}
        </h2>
        <p class="text-sm text-(--ui-text-muted) mt-1">
          {{ t('settings.probesHint') }}
        </p>
      </template>
      <!-- Gemini : API officielle gratuite (recommandé) -->
      <div v-for="a in apiAis" :key="a.id" class="rounded-lg border border-(--ui-border) p-4 space-y-4">
        <div class="flex flex-wrap items-center gap-3">
          <USwitch :model-value="probes.enabled.includes(a.id)" @update:model-value="(v: boolean) => toggleProbe(a.id, v)" />
          <div class="min-w-0">
            <p class="font-medium">
              {{ a.name }}
              <UBadge color="primary" variant="subtle" size="sm" class="ml-1">
                {{ t('settings.recommended') }}
              </UBadge>
            </p>
            <p class="text-xs text-(--ui-text-muted)">
              {{ t(`settings.aiNotes.${a.id}`) }}
            </p>
          </div>
          <UBadge class="ml-auto" :color="probeInfo?.geminiKey ? 'success' : 'warning'" variant="subtle">
            {{ probeInfo?.geminiKey ? t('settings.keyOk') : t('settings.keyMissingShort') }}
          </UBadge>
        </div>
        <UFormField :label="t('settings.geminiKey')" :help="t('settings.geminiKeyHelp')">
          <div class="flex flex-wrap gap-2">
            <UInput v-model="geminiKeyInput" type="password" autocomplete="off" :placeholder="probeInfo?.geminiKey ? '••••••••••••' : 'AIza…'" class="flex-1 min-w-56 font-mono" />
            <UButton :loading="savingKey" :disabled="!geminiKeyInput" icon="i-lucide-key-round" @click="saveGeminiKey()">
              {{ t('settings.saveKey') }}
            </UButton>
            <UButton v-if="probeInfo?.geminiKey" variant="ghost" color="neutral" icon="i-lucide-trash-2" :aria-label="t('settings.clearKey')" @click="saveGeminiKey(true)" />
          </div>
        </UFormField>
        <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener" class="text-sm text-primary inline-flex items-center gap-1 hover:underline">
          {{ t('settings.getGeminiKey') }} <UIcon name="i-lucide-arrow-up-right" class="size-3.5" />
        </a>
        <UFormField :label="t('settings.geminiModel')" :help="t('settings.geminiModelHelp')">
          <UInput v-model="probes.geminiModel" class="w-full sm:w-72 font-mono" />
        </UFormField>
      </div>

      <UButton icon="i-lucide-save" :loading="saving" @click="save">
        {{ t('settings.save') }}
      </UButton>
    </UCard>
  </div>
</template>
