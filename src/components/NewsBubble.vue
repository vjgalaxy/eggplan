<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { config } from '../data/config.ts';
import { t } from '../i18n/es.ts';
import { api } from './api.ts';
import AvatarImg from './AvatarImg.vue';
import ProductEmoji from './ProductEmoji.vue';
import { afterShown, ago, parseState, pickExample, waitMs, type BubbleExample } from './news-bubble.ts';

/**
 * Burbuja de novedades: nada más entrar (y otra vez al rato, como mucho `burbuja.maxPorSesion` veces
 * por sesión) invita a mirar los stocks con un ejemplo al azar de lo último que ha subido otra
 * familia. Si nadie ha subido nada, la invitación va sin ejemplo. Se cierra con la ×, con Escape o sola pasado un rato
 * (salvo si el ratón o el foco están en ella). No roba el foco: se anuncia con aria-live.
 * Las novedades solo se piden al servidor cuando toca enseñarla.
 */
const props = defineProps<{
  /** false en las pantallas donde molestaría (Plaza, mientras se escribe, a mitad de una propuesta…). */
  allowed: boolean;
}>();

const KEY = 'eggplan.burbuja';
const open = ref(false);
const example = ref<BubbleExample | null>(null);
const when = ref('');
let showTimer: number | undefined;
let hideTimer: number | undefined;
let held = false;

function save(value: ReturnType<typeof parseState>) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(value));
  } catch {
    // Sin almacenamiento (modo privado estricto): la burbuja simplemente no se repite.
  }
}
function load() {
  let raw: string | null = null;
  try {
    raw = sessionStorage.getItem(KEY);
  } catch {
    // Igual que arriba.
  }
  const state = parseState(raw, Date.now());
  if (raw === null) save(state);
  return state;
}

function schedule() {
  window.clearTimeout(showTimer);
  const wait = waitMs(load(), Date.now());
  if (wait === null) return;
  showTimer = window.setTimeout(tryShow, wait + 500);
}

async function tryShow() {
  // Si ahora no conviene (pestaña oculta, escribiendo, Plaza…), se vuelve a probar en un rato.
  if (!props.allowed || document.visibilityState !== 'visible') {
    showTimer = window.setTimeout(tryShow, 15_000);
    return;
  }
  const state = load();
  if (waitMs(state, Date.now()) === null) return;
  const result = await api<{ enabled: boolean; examples: BubbleExample[] }>('/api/novedades');
  // La administración la ha apagado mientras la página estaba abierta.
  if (result.ok && !result.data.enabled) return;
  const chosen = result.ok ? pickExample(result.data.examples, state.seen) : null;
  example.value = chosen;
  when.value = chosen ? ago(chosen.at, Date.now()) : '';
  save(afterShown(state, Date.now(), chosen?.id ?? null));
  open.value = true;
  startHide();
  schedule();
}

function startHide() {
  window.clearTimeout(hideTimer);
  hideTimer = window.setTimeout(() => {
    if (!held) open.value = false;
  }, config.burbuja.visibleSeg * 1000);
}
function hold(value: boolean) {
  held = value;
  if (!value && open.value) startHide();
}
function close() {
  open.value = false;
  window.clearTimeout(hideTimer);
}
function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && open.value) close();
}

// Si de repente deja de convenir (se empieza a escribir), se aparta.
watch(
  () => props.allowed,
  (allowed) => {
    if (!allowed) close();
  },
);

onMounted(() => {
  document.addEventListener('keydown', onKeydown);
  schedule();
});
onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeydown);
  window.clearTimeout(showTimer);
  window.clearTimeout(hideTimer);
});
</script>

<template>
  <div class="pointer-events-none fixed inset-x-0 z-30 flex justify-center px-3 sm:justify-end sm:px-6 burbuja-pos" aria-live="polite">
    <Transition name="burbuja">
      <aside
        v-if="open"
        class="burbuja pointer-events-auto relative w-full max-w-sm rounded-3xl border-2 border-berenjena-300 bg-white p-4 pr-12 shadow-xl"
        :aria-label="t.burbuja.etiqueta"
        @mouseenter="hold(true)"
        @mouseleave="hold(false)"
        @focusin="hold(true)"
        @focusout="hold(false)"
      >
        <button
          type="button"
          class="absolute top-1 right-1 flex h-11 w-11 items-center justify-center rounded-full text-2xl leading-none text-tinta-600 hover:bg-berenjena-50 hover:text-berenjena-800"
          :aria-label="t.burbuja.cerrar"
          @click="close"
        >
          <span aria-hidden="true">×</span>
        </button>

        <div class="flex items-start gap-3">
          <span class="shrink-0 text-4xl leading-none" aria-hidden="true">{{ t.app.emoji }}</span>
          <div class="min-w-0">
            <p class="text-lg font-bold leading-snug">{{ t.burbuja.titulo }}</p>
            <p v-if="example" class="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 leading-snug">
              <span>{{ t.burbuja.porEjemplo }}</span>
              <AvatarImg :avatar="example.avatar" :nick="example.nick" size="xs" />
              <strong>{{ example.nick }}</strong>
              <span>{{ t.burbuja.haSubido }}</span>
              <a
                :href="`/app/stocks?q=${encodeURIComponent(example.nombre)}`"
                class="font-bold text-berenjena-700 underline"
                :aria-label="t.burbuja.verProducto(example.nombre)"
              ><ProductEmoji :nombre="example.nombre" :categoria="example.categoria" :tipo="example.tipo" />{{ example.nombre }}</a>
              <span v-if="when" class="text-tinta-600">{{ when }}</span>
            </p>
            <p class="hint mt-1">{{ t.burbuja.texto }}</p>
          </div>
        </div>

        <div class="mt-3 flex flex-wrap gap-2">
          <a href="/app/stocks" class="btn-primary">{{ t.burbuja.verStocks }}</a>
          <a href="/app/plaza" class="btn-secondary">{{ t.burbuja.verPlaza }}</a>
        </div>
      </aside>
    </Transition>
  </div>
</template>

<style scoped>
/* Encima de la barra de navegación inferior. */
.burbuja-pos {
  bottom: calc(var(--nav-h, 4.5rem) + env(safe-area-inset-bottom) + 0.75rem);
}

/* Piquito de bocadillo, hacia la navegación. */
.burbuja::after {
  content: '';
  position: absolute;
  bottom: -11px;
  right: 2.5rem;
  width: 18px;
  height: 18px;
  background: white;
  border-right: 2px solid var(--color-berenjena-300);
  border-bottom: 2px solid var(--color-berenjena-300);
  transform: rotate(45deg);
}

/* Entra con un pequeño rebote, flota suave mientras está y sale hundiéndose. */
.burbuja {
  animation: burbuja-flota 3.2s ease-in-out 0.6s infinite;
}
.burbuja-enter-active {
  animation: burbuja-entra 0.55s cubic-bezier(0.34, 1.56, 0.64, 1);
}
.burbuja-leave-active {
  transition:
    opacity 0.25s ease-in,
    transform 0.25s ease-in;
}
.burbuja-leave-to {
  opacity: 0;
  transform: translateY(16px) scale(0.9);
}
@keyframes burbuja-entra {
  from {
    opacity: 0;
    transform: translateY(24px) scale(0.6);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
@keyframes burbuja-flota {
  0%,
  100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-5px);
  }
}

@media (prefers-reduced-motion: reduce) {
  .burbuja,
  .burbuja-enter-active {
    animation: none;
  }
  .burbuja-leave-active {
    transition: opacity 0.2s;
  }
  .burbuja-leave-to {
    transform: none;
  }
}
</style>
