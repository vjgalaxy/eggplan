<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { config } from '../data/config.ts';
import { t } from '../i18n/es.ts';
import { api, go } from './api.ts';
import AvatarImg from './AvatarImg.vue';
import MyStockView from './MyStockView.vue';
import NewsBubble from './NewsBubble.vue';
import PasswordForm from './PasswordForm.vue';
import PlazaChat from './PlazaChat.vue';
import StocksView from './StocksView.vue';
import SuggestionBox from './SuggestionBox.vue';
import TradeComposer from './TradeComposer.vue';
import TradeDetail from './TradeDetail.vue';
import TruequesView from './TruequesView.vue';
import { startVisiblePolling } from './poller.ts';

/**
 * Área de miembros (/app): navegación (5 elementos + menú del avatar), bienvenida, Ajustes,
 * Stocks (con «Se busca») y Mi stock. Trueques y Plaza llegan en las fases siguientes.
 */
const props = defineProps<{
  userId: number;
  nick: string;
  avatar: string | null;
  avatars: string[];
  pathname: string;
  /** Cadena de consulta de la URL (p. ej. «?con=3&articulo=12»), para abrir una propuesta ya empezada. */
  search: string;
  minPasswordLength: number;
  /** La administración puede apagar la burbuja de novedades. */
  bubbleEnabled: boolean;
}>();

// Lo guardado (lo que se ve en la cabecera) y el borrador de Ajustes, que no se aplica hasta guardar.
const currentNick = ref(props.nick);
const currentAvatar = ref(props.avatar);
const draftNick = ref(props.nick);
const draftAvatar = ref(props.avatar);
const menuOpen = ref(false);
const saving = ref(false);
const profileMessage = ref('');
const profileError = ref('');
const nickChanged = computed(() => draftNick.value.trim() !== currentNick.value);
const avatarChanged = computed(() => draftAvatar.value !== currentAvatar.value);
const dirty = computed(() => nickChanged.value || avatarChanged.value);

/** Navegación inferior: tres secciones. El inicio está en el logo; la Plaza, en el menú y en los puntos donde es útil. */
const items = [
  { key: 'stocks', href: '/app/stocks', label: t.nav.stocks },
  { key: 'mi-stock', href: '/app/mi-stock', label: t.nav.miStock },
  { key: 'trueques', href: '/app/trueques', label: t.nav.trueques },
] as const;

const path = computed(() => props.pathname.replace(/\/+$/, ''));
const query = computed(() => new URLSearchParams(props.search));
const numberParam = (name: string): number | undefined => {
  const n = Number(query.value.get(name));
  return Number.isInteger(n) && n > 0 ? n : undefined;
};
const tradeId = computed(() => {
  const match = /^\/app\/trueques\/(\d+)$/.exec(path.value);
  return match ? Number(match[1]) : undefined;
});

const view = computed(() => {
  if (path.value === '/app/ajustes') return 'ajustes';
  if (path.value === '/app/trueques/nuevo') return 'trueque-nuevo';
  if (tradeId.value !== undefined) return 'trueque-detalle';
  if (path.value === '/app/plaza') return 'plaza';
  if (path.value === '/app/sugerencias') return 'sugerencias';
  return items.find((i) => i.href === path.value)?.key ?? 'inicio';
});

/** Pantallas donde la burbuja de novedades molestaría: la Plaza ya las muestra, y el resto son tareas a medias. */
const bubbleAllowed = computed(
  () => !typing.value && !menuOpen.value && !['plaza', 'trueque-nuevo', 'ajustes', 'sugerencias'].includes(view.value),
);

/** Elemento de la navegación inferior que se marca como actual. */
const activeNav = computed(() => (view.value === 'trueque-nuevo' || view.value === 'trueque-detalle' ? 'trueques' : view.value));

const title = computed(() => {
  if (view.value === 'ajustes') return t.ajustes.titulo;
  if (view.value === 'trueque-nuevo') return numberParam('contra') === undefined ? t.trueques.nuevaTitulo : t.trueques.contraTitulo;
  if (view.value === 'trueque-detalle') return t.trueques.titulo;
  if (view.value === 'plaza') return t.plaza.titulo;
  if (view.value === 'sugerencias') return t.sugerencias.titulo;
  if (view.value === 'inicio') return t.nav.inicio;
  return items.find((i) => i.key === view.value)?.label ?? t.nav.inicio;
});

// Contador de avisos sin leer: consulta ligera cada 10 s, solo con la pestaña visible.
const unread = ref(0);
async function refreshUnread() {
  const result = await api<{ unread: number }>('/api/me/avisos?count=1');
  if (result.ok) unread.value = result.data.unread;
}
let stopUnread: (() => void) | undefined;

/*
 * Teclado del móvil. Se publica el alto visible real (`--vvh`, de visualViewport) para que la Plaza
 * se ajuste encima del teclado; mientras se escribe se oculta la barra inferior (si no, el
 * teclado la empuja encima del campo), y el campo con el foco se desplaza al centro de la pantalla.
 */
const typing = ref(false);
const isField = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || (el.tagName === 'INPUT' && !['checkbox', 'radio', 'button', 'submit'].includes((el as HTMLInputElement).type)));
function updateViewport() {
  const vv = window.visualViewport;
  document.documentElement.style.setProperty('--vvh', `${vv ? vv.height : window.innerHeight}px`);
}
function onFocusIn(event: FocusEvent) {
  if (!isField(event.target)) return;
  typing.value = true;
  const el = event.target as HTMLElement;
  // Tras abrirse el teclado (tarda un poco), se lleva el campo a la vista. La Plaza ya se ajusta sola.
  window.setTimeout(() => {
    if (document.activeElement === el && !el.closest('.plaza')) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, 350);
}
function onFocusOut(event: FocusEvent) {
  if (isField(event.target) && !isField(event.relatedTarget)) typing.value = false;
}

function avatarName(file: string): string {
  return file.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
}

function clearProfileStatus() {
  profileMessage.value = '';
  profileError.value = '';
}

function pickAvatar(file: string) {
  clearProfileStatus();
  draftAvatar.value = file;
}

async function saveProfile() {
  if (!dirty.value || saving.value) return;
  clearProfileStatus();
  saving.value = true;
  // Solo se envía lo que ha cambiado.
  const result = await api<{ nick: string; avatar: string | null }>('/api/me/perfil', {
    body: {
      ...(nickChanged.value ? { nick: draftNick.value } : {}),
      ...(avatarChanged.value ? { avatar: draftAvatar.value } : {}),
    },
  });
  saving.value = false;
  if (!result.ok) {
    profileError.value = result.data.message ?? t.comun.errorGenerico;
    return;
  }
  currentNick.value = draftNick.value = result.data.nick;
  currentAvatar.value = draftAvatar.value = result.data.avatar;
  profileMessage.value = t.ajustes.guardado;
}

async function logout() {
  const result = await api('/api/auth/logout', { body: {} });
  go(result.data.redirect ?? '/');
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') menuOpen.value = false;
}
onMounted(() => {
  document.addEventListener('keydown', onKeydown);
  document.addEventListener('focusin', onFocusIn);
  document.addEventListener('focusout', onFocusOut);
  updateViewport();
  window.visualViewport?.addEventListener('resize', updateViewport);
  window.addEventListener('resize', updateViewport);
  void refreshUnread();
  // Solo con la pestaña visible; al volver a ella, se actualiza en el acto.
  stopUnread = startVisiblePolling(() => void refreshUnread(), config.avisos.pollingMs);
});
onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeydown);
  document.removeEventListener('focusin', onFocusIn);
  document.removeEventListener('focusout', onFocusOut);
  window.visualViewport?.removeEventListener('resize', updateViewport);
  window.removeEventListener('resize', updateViewport);
  stopUnread?.();
});
</script>

<template>
  <div class="flex min-h-screen flex-col" :style="{ '--nav-h': typing ? '0px' : '4.5rem' }">
    <header class="sticky top-0 z-20 border-b border-berenjena-100 bg-white">
      <div class="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-2">
        <a href="/app" class="flex min-h-12 items-center text-xl font-extrabold text-berenjena-700" :aria-label="t.nav.irInicio" :aria-current="view === 'inicio' ? 'page' : undefined"><span aria-hidden="true" class="mr-1.5">{{ t.app.emoji }}</span>{{ t.app.nombre }}</a>
        <div class="relative">
          <button
            type="button"
            class="flex min-h-12 items-center gap-2 rounded-xl px-2 hover:bg-berenjena-50"
            :aria-expanded="menuOpen"
            aria-haspopup="menu"
            :aria-label="t.nav.menuUsuario"
            @click="menuOpen = !menuOpen"
          >
            <AvatarImg :avatar="currentAvatar" :nick="currentNick" size="sm" />
            <span class="font-semibold">{{ currentNick }}</span>
          </button>
          <div
            v-if="menuOpen"
            role="menu"
            class="absolute right-0 mt-2 w-48 rounded-xl border border-berenjena-100 bg-white p-1 shadow-lg"
          >
            <a role="menuitem" href="/app/plaza" class="flex min-h-12 items-center rounded-lg px-3 font-semibold hover:bg-berenjena-50">
              {{ t.plaza.titulo }}
            </a>
            <a role="menuitem" href="/app/ajustes" class="flex min-h-12 items-center rounded-lg px-3 font-semibold hover:bg-berenjena-50">
              {{ t.nav.ajustes }}
            </a>
            <a role="menuitem" href="/app/sugerencias" class="flex min-h-12 items-center rounded-lg px-3 font-semibold hover:bg-berenjena-50">
              {{ t.sugerencias.menu }}
            </a>
            <button role="menuitem" type="button" class="flex min-h-12 w-full items-center rounded-lg px-3 text-left font-semibold hover:bg-berenjena-50" @click="logout">
              {{ t.nav.salir }}
            </button>
          </div>
        </div>
      </div>
    </header>

    <main class="mx-auto w-full max-w-4xl flex-1 px-4 pt-6" :class="typing ? 'pb-6' : view === 'plaza' ? 'pb-20' : 'pb-28'">
      <h1 :class="view === 'plaza' ? 'mb-3' : 'mb-5'">{{ title }}</h1>

      <!-- Inicio: bienvenida y explicación de la unidad de cuenta -->
      <section v-if="view === 'inicio'" class="space-y-5">
        <div class="card">
          <h2 class="mb-2">{{ t.inicio.bienvenida(currentNick) }}</h2>
          <p>{{ t.inicio.queEs }}</p>
        </div>
        <div class="card border-berenjena-200 bg-berenjena-50">
          <h2 class="mb-2">{{ t.inicio.berenjenaTitulo }}</h2>
          <p>{{ t.inicio.berenjenaTexto }}</p>
          <p class="hint mt-2">{{ t.inicio.ejemplo }}</p>
        </div>
        <div class="card">
          <h2 class="mb-2">{{ t.plaza.titulo }}</h2>
          <p class="mb-4">{{ t.plaza.enlaces.inicioTexto }}</p>
          <a href="/app/plaza" class="btn-primary">{{ t.plaza.enlaces.ir }}</a>
        </div>
        <div class="card">
          <h2 class="mb-2">{{ t.inicio.proximosPasos }}</h2>
          <ul class="list-disc space-y-1 pl-6">
            <li v-for="paso in t.inicio.pasos" :key="paso">{{ paso }}</li>
          </ul>
        </div>
        <div class="card">
          <h2 class="mb-2">{{ t.sugerencias.titulo }}</h2>
          <p class="mb-4">{{ t.sugerencias.inicioTexto }}</p>
          <a href="/app/sugerencias" class="btn-secondary">{{ t.sugerencias.ir }}</a>
        </div>
      </section>

      <!-- Ajustes -->
      <section v-else-if="view === 'ajustes'" class="space-y-6">
        <form class="card" novalidate @submit.prevent="saveProfile">
          <h2 class="mb-4">{{ t.ajustes.perfilTitulo }}</h2>
          <label class="label" for="profile-nick">{{ t.ajustes.nick }}</label>
          <input
            id="profile-nick"
            v-model="draftNick"
            class="input"
            type="text"
            maxlength="20"
            autocomplete="off"
            autocapitalize="words"
            spellcheck="false"
            aria-describedby="profile-nick-help"
            @input="clearProfileStatus"
          />
          <p id="profile-nick-help" class="hint mt-1 mb-5">{{ t.ajustes.nickAyuda }}</p>
          <h3 class="label">{{ t.ajustes.avatarTitulo }}</h3>
          <p class="hint mb-4">{{ t.ajustes.avatarAyuda }}</p>
          <ul class="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5">
            <li v-for="file in avatars" :key="file">
              <button
                type="button"
                class="flex min-h-12 w-full items-center justify-center rounded-2xl border-2 p-1"
                :class="file === draftAvatar ? 'border-berenjena-700 bg-berenjena-100' : 'border-transparent hover:border-berenjena-200'"
                :aria-pressed="file === draftAvatar"
                :aria-label="t.ajustes.avatarOpcion(avatarName(file))"
                @click="pickAvatar(file)"
              >
                <AvatarImg :avatar="file" :nick="avatarName(file)" size="lg" />
              </button>
            </li>
          </ul>
          <p v-if="profileError" class="alert-error mt-4" role="alert">{{ profileError }}</p>
          <p v-if="profileMessage" class="alert-ok mt-4" role="status">{{ profileMessage }}</p>
          <p v-if="dirty" class="hint mt-4" role="status">{{ t.ajustes.sinGuardar }}</p>
          <button type="submit" class="btn-primary mt-4 w-full sm:w-auto" :disabled="!dirty || saving">
            {{ saving ? t.ajustes.guardando : t.ajustes.guardar }}
          </button>
        </form>

        <div class="card">
          <h2 class="mb-4">{{ t.clave.tituloVoluntario }}</h2>
          <PasswordForm :nick="currentNick" :forced="false" :min-length="minPasswordLength" />
        </div>
      </section>

      <StocksView v-else-if="view === 'stocks'" :my-id="userId" :start-tab="query.get('tab')" :start-query="query.get('q')" />
      <MyStockView v-else-if="view === 'mi-stock'" :nick="currentNick" :avatar="currentAvatar" />
      <TruequesView v-else-if="view === 'trueques'" @unread="unread = $event" />
      <TradeComposer
        v-else-if="view === 'trueque-nuevo'"
        :my-id="userId"
        :pre-family="numberParam('con')"
        :pre-item="numberParam('articulo')"
        :counter-of="numberParam('contra')"
      />
      <TradeDetail v-else-if="view === 'trueque-detalle' && tradeId !== undefined" :trade-id="tradeId" />
      <PlazaChat v-else-if="view === 'plaza'" :my-id="userId" />
      <SuggestionBox v-else-if="view === 'sugerencias'" />

      <!-- Secciones de fases posteriores -->
      <section v-else class="card text-center">
        <p class="text-lg">{{ t.comun.proximamente }}</p>
        <a href="/app" class="btn-primary mt-4">{{ t.errores.irInicio }}</a>
      </section>
    </main>

    <NewsBubble v-if="bubbleEnabled" :allowed="bubbleAllowed" />

    <!-- Navegación inferior: tres secciones, siempre con palabras. Se oculta mientras se escribe
         para que el teclado del móvil no la ponga encima del campo. -->
    <!-- Geometría fija: alto fijo, columnas iguales, una sola línea y el contador superpuesto (absolute),
         para que nada cambie de tamaño al pulsar, al cargar la página o al llegar avisos. -->
    <nav v-show="!typing" class="fixed inset-x-0 bottom-0 z-20 border-t border-berenjena-100 bg-white pb-[env(safe-area-inset-bottom)]" :aria-label="t.nav.principal">
      <ul class="mx-auto grid max-w-4xl grid-cols-3">
        <li v-for="item in items" :key="item.key" class="min-w-0">
          <a
            :href="item.href"
            class="relative flex h-14 items-center justify-center px-1 text-center text-sm font-bold whitespace-nowrap select-none [-webkit-tap-highlight-color:transparent]"
            :class="activeNav === item.key ? 'bg-berenjena-100 text-berenjena-800' : 'text-tinta-600 hover:bg-berenjena-50'"
            :aria-current="activeNav === item.key ? 'page' : undefined"
          >
            <span class="relative">
              {{ item.label }}
              <span
                v-if="item.key === 'trueques' && unread > 0"
                class="absolute -top-3 left-full ml-0.5 inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-peligro-700 px-1.5 text-sm font-bold text-white"
                aria-hidden="true"
              >
                {{ unread > 99 ? '99+' : unread }}
              </span>
              <span v-if="item.key === 'trueques' && unread > 0" class="sr-only">, {{ t.avisos.sinLeer(unread) }}</span>
            </span>
          </a>
        </li>
      </ul>
    </nav>
  </div>
</template>
