<script setup lang="ts">
type Mode = 'url' | 'brand' | 'text'

const { t, locale } = useI18n()
const localePath = useLocalePath()

const mode = ref<Mode>('url')
const showOptions = ref(false)
const loading = ref(false)
const error = ref('')

const form = reactive({
  url: '',
  brandName: '',
  description: '',
  inputText: '',
  targetQueries: '',
  competitors: '',
  location: ''
})

const modes = computed(() => [
  { value: 'url' as Mode, label: t('form.modes.url'), icon: 'i-lucide-globe', pro: false },
  { value: 'brand' as Mode, label: t('form.modes.brand'), icon: 'i-lucide-building-2', pro: true },
  { value: 'text' as Mode, label: t('form.modes.text'), icon: 'i-lucide-file-text', pro: true }
])

const lines = (s: string) => s.split('\n').map(x => x.trim()).filter(Boolean)

async function submit() {
  error.value = ''
  loading.value = true
  try {
    const res = await $fetch<{ id: string }>('/api/analyses', {
      method: 'POST',
      body: {
        mode: mode.value,
        url: mode.value === 'url' ? form.url : undefined,
        brandName: form.brandName || undefined,
        description: form.description || undefined,
        inputText: mode.value === 'text' ? form.inputText : undefined,
        targetQueries: lines(form.targetQueries),
        competitors: lines(form.competitors),
        location: form.location || undefined,
        locale: locale.value
      }
    })
    await navigateTo(localePath(`/analyses/${res.id}`))
  } catch (e: any) {
    const code = e?.data?.statusMessage || e?.statusMessage
    const known = ['url_required', 'url_invalid', 'brand_required', 'text_required']
    error.value = known.includes(code) ? t(`form.errors.${code}`) : t('form.errors.generic')
    if (code === 'url_invalid' && e?.data?.message) error.value += ` (${e.data.message})`
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="panel panel-corners p-2 sm:p-2.5 text-left shadow-2xl shadow-black/20">
    <!-- Choix du mode -->
    <div class="flex flex-wrap items-center gap-1 p-1">
      <button
        v-for="m in modes"
        :key="m.value"
        type="button"
        class="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors"
        :class="mode === m.value ? 'bg-(--ui-bg-accented) text-(--ui-text-highlighted)' : 'text-(--ui-text-muted) hover:text-(--ui-text-highlighted)'"
        @click="mode = m.value"
      >
        <UIcon :name="m.icon" class="size-3.5" />
        {{ m.label }}
        <span v-if="m.pro" class="font-mono text-[9px] uppercase tracking-wider rounded px-1 py-px border border-(--ui-primary)/40 text-primary">{{ t('form.pro') }}</span>
      </button>
    </div>

    <form class="space-y-3" @submit.prevent="submit">
      <!-- Mode URL : barre de commande -->
      <div v-if="mode === 'url'" class="flex flex-col sm:flex-row gap-2 rounded-lg bg-(--ui-bg) border border-(--ui-border) p-1.5 focus-within:border-(--ui-primary)/60 transition-colors">
        <div class="flex items-center flex-1 min-w-0">
          <span class="pl-2.5 pr-1 font-mono text-sm text-(--ui-text-dimmed) select-none">https://</span>
          <input
            v-model="form.url"
            :placeholder="t('form.urlPlaceholder')"
            :aria-label="t('form.url')"
            class="flex-1 min-w-0 bg-transparent outline-none font-mono text-base py-2.5 placeholder:text-(--ui-text-dimmed)"
            autocomplete="url"
            spellcheck="false"
            autofocus
          >
        </div>
        <UButton type="submit" size="lg" :loading="loading" trailing-icon="i-lucide-arrow-right" class="justify-center px-5">
          {{ t('form.submit') }}
        </UButton>
      </div>

      <div v-else class="space-y-3 p-1.5">
        <template v-if="mode === 'brand'">
          <UFormField :label="t('form.brandName')" required>
            <UInput v-model="form.brandName" size="lg" class="w-full" />
          </UFormField>
          <UFormField :label="t('form.description')" required>
            <UTextarea v-model="form.description" :placeholder="t('form.descriptionPlaceholder')" :rows="3" class="w-full" />
          </UFormField>
        </template>
        <UFormField v-if="mode === 'text'" :label="t('form.text')" required>
          <UTextarea v-model="form.inputText" :placeholder="t('form.textPlaceholder')" :rows="8" class="w-full font-mono text-sm" />
        </UFormField>
      </div>

      <div class="px-1.5 pb-1">
        <button
          type="button"
          class="inline-flex items-center gap-1 text-xs text-(--ui-text-muted) hover:text-(--ui-text-highlighted)"
          @click="showOptions = !showOptions"
        >
          <UIcon :name="showOptions ? 'i-lucide-minus' : 'i-lucide-plus'" class="size-3.5" />
          {{ t('form.optional') }}
        </button>
        <div v-if="showOptions" class="grid sm:grid-cols-2 gap-4 mt-3">
          <UFormField v-if="mode !== 'brand'" :label="t('form.optionalDescription')" class="sm:col-span-2">
            <UTextarea v-model="form.description" :placeholder="t('form.descriptionPlaceholder')" :rows="2" class="w-full" />
          </UFormField>
          <UFormField :label="t('form.targetQueries')" :hint="t('form.targetQueriesHint')" class="sm:col-span-2">
            <UTextarea v-model="form.targetQueries" :rows="3" class="w-full" />
          </UFormField>
          <UFormField :label="t('form.competitors')" :hint="t('form.competitorsHint')">
            <UTextarea v-model="form.competitors" :rows="3" class="w-full" />
          </UFormField>
          <UFormField :label="t('form.location')">
            <UInput v-model="form.location" :placeholder="t('form.locationPlaceholder')" icon="i-lucide-map-pin" class="w-full" />
          </UFormField>
        </div>
      </div>

      <UAlert v-if="error" color="error" variant="soft" icon="i-lucide-circle-alert" :title="error" class="mx-1.5" />

      <div v-if="mode !== 'url'" class="px-1.5 pb-1.5">
        <UButton type="submit" size="lg" block :loading="loading" trailing-icon="i-lucide-arrow-right">
          {{ t('form.submit') }}
        </UButton>
      </div>
    </form>
  </div>
</template>
