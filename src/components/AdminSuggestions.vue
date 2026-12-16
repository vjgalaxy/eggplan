<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { t } from '../i18n/es.ts';
import { formatDate } from '../lib/format.ts';
import type { SuggestionView } from '../lib/suggestions.ts';
import { api } from './api.ts';
import AvatarImg from './AvatarImg.vue';

/** Buzón de sugerencias visto por la administración. */
const emit = defineEmits<{ count: [n: number] }>();

const items = ref<SuggestionView[]>([]);
const loading = ref(true);
const error = ref('');

const publishCount = () => emit('count', items.value.filter((i) => !i.read).length);

async function load() {
  const result = await api<{ items: SuggestionView[] }>('/api/admin/sugerencias');
  loading.value = false;
  if (result.ok) {
    items.value = result.data.items;
    publishCount();
  } else {
    error.value = result.data.message ?? t.comun.errorGenerico;
  }
}

async function toggleRead(item: SuggestionView) {
  error.value = '';
  const result = await api(`/api/admin/sugerencias/${item.id}`, { body: { read: !item.read } });
  if (!result.ok) {
    error.value = result.data.message ?? t.comun.errorGenerico;
    return;
  }
  item.read = !item.read;
  publishCount();
}

onMounted(load);
</script>

<template>
  <section class="space-y-5 print:hidden">
    <div>
      <h1 class="mb-1">{{ t.sugerencias.titulo }}</h1>
      <p class="hint">{{ t.sugerencias.adminAyuda }}</p>
    </div>
    <p v-if="error" class="alert-error" role="alert">{{ error }}</p>

    <p v-if="loading">{{ t.comun.cargando }}</p>
    <p v-else-if="items.length === 0" class="card text-center">{{ t.sugerencias.adminVacio }}</p>

    <ul v-else class="space-y-4">
      <li v-for="item in items" :key="item.id" class="card space-y-3" :class="item.read ? '' : 'border-2 border-berenjena-300!'">
        <div class="flex items-center gap-3">
          <AvatarImg :avatar="item.avatar" :nick="item.nick" size="sm" />
          <p class="flex-1">
            <span class="font-bold">{{ item.nick }}</span>
            <span class="hint"> · {{ formatDate(item.createdAt) }}</span>
          </p>
          <span v-if="!item.read" class="rounded-full bg-berenjena-700 px-3 py-1 text-sm font-bold text-white">{{ t.sugerencias.adminNueva }}</span>
        </div>
        <p class="break-words whitespace-pre-wrap">{{ item.cuerpo }}</p>
        <button type="button" class="btn-secondary" @click="toggleRead(item)">
          {{ item.read ? t.sugerencias.adminMarcarSinLeer : t.sugerencias.adminMarcarLeida }}
        </button>
      </li>
    </ul>
  </section>
</template>
