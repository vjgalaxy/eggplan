<script setup lang="ts">
import { computed, ref } from 'vue';
import { config } from '../data/config.ts';
import { t } from '../i18n/es.ts';
import { api } from './api.ts';

/** Buzón de sugerencias de las familias: escribir y enviar. Solo las lee la administración. */
const text = ref('');
const busy = ref(false);
const error = ref('');
const sent = ref(false);

const max = config.sugerencias.maxCaracteres;
const length = computed(() => [...text.value.trim()].length);
const canSend = computed(() => !busy.value && length.value > 0 && length.value <= max);

async function send() {
  if (!canSend.value) return;
  busy.value = true;
  error.value = '';
  sent.value = false;
  const result = await api('/api/me/sugerencias', { body: { cuerpo: text.value } });
  busy.value = false;
  if (result.ok) {
    text.value = '';
    sent.value = true;
  } else {
    error.value = result.data.message ?? t.comun.errorGenerico;
  }
}
</script>

<template>
  <form class="card space-y-4" novalidate @submit.prevent="send">
    <p>{{ t.sugerencias.intro }}</p>
    <div>
      <label class="label" for="suggestion">{{ t.sugerencias.escribir }}</label>
      <textarea id="suggestion" v-model="text" class="input" rows="6" aria-describedby="suggestion-count" @input="sent = false"></textarea>
      <p id="suggestion-count" class="mt-1 text-right" :class="length > max ? 'font-semibold text-peligro-700' : 'hint'">
        {{ t.sugerencias.caracteres(length, max) }}
      </p>
    </div>
    <p v-if="error" class="alert-error" role="alert">{{ error }}</p>
    <p v-if="sent" class="alert-ok" role="status">{{ t.sugerencias.enviada }}</p>
    <button type="submit" class="btn-primary w-full sm:w-auto" :disabled="!canSend">
      {{ busy ? t.sugerencias.enviando : t.sugerencias.enviar }}
    </button>
  </form>
</template>
