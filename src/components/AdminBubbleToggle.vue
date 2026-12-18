<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { t } from '../i18n/es.ts';
import type { AppSettings } from '../lib/settings.ts';
import { api } from './api.ts';

/** Casilla para activar o desactivar la burbuja de novedades de todas las familias. Se guarda al marcarla. */
const enabled = ref<boolean | null>(null);
const busy = ref(false);
const error = ref('');
const saved = ref(false);

onMounted(async () => {
  const result = await api<{ settings: AppSettings }>('/api/admin/ajustes');
  if (result.ok) enabled.value = result.data.settings.burbujaNovedades;
  else error.value = result.data.message ?? t.comun.errorGenerico;
});

async function toggle(event: Event) {
  const want = (event.target as HTMLInputElement).checked;
  busy.value = true;
  error.value = '';
  saved.value = false;
  const result = await api<{ settings: AppSettings }>('/api/admin/ajustes', { body: { burbujaNovedades: want } });
  busy.value = false;
  if (result.ok) {
    enabled.value = result.data.settings.burbujaNovedades;
    saved.value = true;
  } else {
    error.value = result.data.message ?? t.comun.errorGenerico;
  }
}
</script>

<template>
  <div class="rounded-xl border-2 border-berenjena-100 bg-white px-4 py-2">
    <label class="flex min-h-11 cursor-pointer items-center gap-3 font-semibold">
      <input
        type="checkbox"
        class="h-6 w-6 shrink-0 accent-berenjena-700"
        :checked="enabled === true"
        :disabled="enabled === null || busy"
        aria-describedby="bubble-help"
        @change="toggle"
      />
      <span>{{ t.burbuja.adminCasilla }}</span>
      <span v-if="saved" class="font-normal text-hoja-700" role="status">{{ t.burbuja.adminGuardado }}</span>
    </label>
    <p id="bubble-help" class="hint">{{ t.burbuja.adminAyuda }}</p>
    <p v-if="error" class="alert-error mt-2" role="alert">{{ error }}</p>
  </div>
</template>
