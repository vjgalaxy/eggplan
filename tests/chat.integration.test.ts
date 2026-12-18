import { beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../src/lib/db/index.ts';
import { makeTestDb } from './helpers/test-db.ts';
import { config } from '../src/data/config.ts';
import { deleteChatMessage, listMessages, postChatMessage, purgeOldMessages } from '../src/lib/chat/chat.ts';
import { announceStockItem, announceWant } from '../src/lib/chat/notices.ts';
import { categorias, catalogo } from '../src/data/catalogo.ts';
import { loadCatalog } from '../src/lib/catalog/loader.ts';
import { addCustomArticle } from '../src/lib/stock/stock.ts';
import { createWant } from '../src/lib/stock/wants.ts';
import { getSettings, setBubbleEnabled } from '../src/lib/settings.ts';
import { startAdaptivePolling, startVisiblePolling, type PollerEnv } from '../src/components/poller.ts';

let db: Db;
let admin: { id: number; role: 'admin' };
let ana: { id: number; role: 'member' };
let beto: { id: number; role: 'member' };

async function user(seat: number | null, nick: string, role: 'member' | 'admin'): Promise<number> {
  const { rows } = await db.query<{ id: number }>(`INSERT INTO users (seat, nick, role, status) VALUES ($1, $2, $3, 'activo') RETURNING id`, [seat, nick, role]);
  return rows[0]?.id as number;
}

/** Envejece todos los mensajes para que no salte el límite de frecuencia entre envíos de un test. */
const age = (seconds = 120) => db.query(`UPDATE chat_messages SET created_at = created_at - ($1::int * interval '1 second')`, [seconds]);

async function say(who: { id: number; role: 'member' | 'admin' }, text: string): Promise<number> {
  const result = await postChatMessage(db, who, text);
  if (!result.ok) throw new Error(`no se pudo enviar: ${result.code}`);
  await age(3);
  return result.value.message.id;
}

beforeEach(async () => {
  db = await makeTestDb();
  admin = { id: await user(null, 'admin', 'admin'), role: 'admin' };
  ana = { id: await user(1, 'Peliqueiro', 'member'), role: 'member' };
  beto = { id: await user(2, 'Cigarrón', 'member'), role: 'member' };
});

describe('enviar y leer', () => {
  it('publica y devuelve los mensajes en orden, con nick y avatar', async () => {
    await say(ana, 'Bos días!');
    await say(beto, '¿Alguien tiene leña?');
    const page = await listMessages(db);
    expect(page.messages.map((m) => [m.nick, m.cuerpo, m.kind])).toEqual([
      ['Peliqueiro', 'Bos días!', 'mensaje'],
      ['Cigarrón', '¿Alguien tiene leña?', 'mensaje'],
    ]);
    expect(page.hasMore).toBe(false);
  });

  it('los textos se guardan tal cual: se escapan al mostrarlos, nunca se interpretan como HTML', async () => {
    await say(ana, '<img src=x onerror=alert(1)> & <b>hola</b>');
    expect((await listMessages(db)).messages[0]?.cuerpo).toBe('<img src=x onerror=alert(1)> & <b>hola</b>');
  });

  it('valida longitud: vacío no, más de 500 caracteres no (contando letras, no bytes)', async () => {
    expect(await postChatMessage(db, ana, '   ')).toEqual({ ok: false, code: 'empty' });
    expect(await postChatMessage(db, ana, 'x'.repeat(config.chat.maxCaracteres + 1))).toEqual({ ok: false, code: 'too_long' });
    expect((await postChatMessage(db, ana, 'ñ'.repeat(config.chat.maxCaracteres))).ok).toBe(true);
  });

  it('el sondeo con `since` devuelve solo lo nuevo', async () => {
    const first = await say(ana, 'uno');
    await say(beto, 'dos');
    await say(ana, 'tres');
    const page = await listMessages(db, { since: first });
    expect(page.messages.map((m) => m.cuerpo)).toEqual(['dos', 'tres']);
    expect((await listMessages(db, { since: page.messages[1]?.id })).messages).toEqual([]);
  });

  it('muestra los últimos N y permite «cargar anteriores»', async () => {
    for (let i = 0; i < 7; i += 1) await say(i % 2 ? ana : beto, `m${i}`);
    const last = await listMessages(db, { limit: 3 });
    expect(last.messages.map((m) => m.cuerpo)).toEqual(['m4', 'm5', 'm6']);
    expect(last.hasMore).toBe(true);
    const older = await listMessages(db, { before: last.messages[0]?.id, limit: 3 });
    expect(older.messages.map((m) => m.cuerpo)).toEqual(['m1', 'm2', 'm3']);
    expect(older.hasMore).toBe(true);
    const oldest = await listMessages(db, { before: older.messages[0]?.id, limit: 3 });
    expect(oldest.messages.map((m) => m.cuerpo)).toEqual(['m0']);
    expect(oldest.hasMore).toBe(false);
  });

  it('los mensajes de la administración son anuncios y quedan auditados', async () => {
    await say(admin, 'El sábado hay mercado en la plaza del pueblo.');
    const [message] = (await listMessages(db)).messages;
    expect(message).toMatchObject({ kind: 'anuncio', nick: 'admin' });
    const { rows } = await db.query<{ accion: string }>('SELECT accion FROM admin_audit');
    expect(rows.map((r) => r.accion)).toEqual(['plaza_anuncio_publicado']);
  });

  it('una plaza bloqueada no puede escribir', async () => {
    await db.query(`UPDATE users SET status = 'bloqueado' WHERE id = $1`, [ana.id]);
    expect(await postChatMessage(db, ana, 'hola')).toEqual({ ok: false, code: 'blocked' });
  });
});

describe('límites de frecuencia', () => {
  it('como mucho un mensaje cada 2 segundos', async () => {
    expect((await postChatMessage(db, ana, 'uno')).ok).toBe(true);
    expect(await postChatMessage(db, ana, 'dos')).toMatchObject({ ok: false, code: 'too_fast' });
    // Otra persona no se ve afectada.
    expect((await postChatMessage(db, beto, 'hola')).ok).toBe(true);
    await age(3);
    expect((await postChatMessage(db, ana, 'dos')).ok).toBe(true);
  });

  it('como mucho 20 por minuto', async () => {
    for (let i = 0; i < config.chat.maxPorMinuto; i += 1) {
      await db.query(`INSERT INTO chat_messages (user_id, cuerpo, created_at) VALUES ($1, $2, now() - interval '30 seconds')`, [ana.id, `m${i}`]);
    }
    expect(await postChatMessage(db, ana, 'uno más')).toMatchObject({ ok: false, code: 'too_many' });
    await db.query(`UPDATE chat_messages SET created_at = now() - interval '61 seconds'`);
    expect((await postChatMessage(db, ana, 'ya puedo')).ok).toBe(true);
  });

  it('dos envíos simultáneos no se saltan el límite', async () => {
    const results = await Promise.all([postChatMessage(db, ana, 'a'), postChatMessage(db, ana, 'b')]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
  });
});

describe('borrar y moderar', () => {
  it('cada persona borra los suyos, no los de otras; el texto desaparece', async () => {
    const id = await say(ana, 'me he equivocado');
    expect(await deleteChatMessage(db, beto, id)).toEqual({ ok: false, code: 'forbidden' });
    expect(await deleteChatMessage(db, ana, id)).toEqual({ ok: true });
    const [message] = (await listMessages(db)).messages;
    expect(message).toMatchObject({ id, deleted: true, deletedByAdmin: false, cuerpo: null });
    const { rows } = await db.query<{ cuerpo: string | null }>('SELECT cuerpo FROM chat_messages WHERE id = $1', [id]);
    expect(rows[0]?.cuerpo).toBeNull();
    expect(await deleteChatMessage(db, ana, id)).toEqual({ ok: false, code: 'not_found' });
  });

  it('la administración borra cualquier mensaje y queda auditado (sin el texto)', async () => {
    const id = await say(beto, 'mensaje inapropiado');
    expect(await deleteChatMessage(db, admin, id)).toEqual({ ok: true });
    expect((await listMessages(db)).messages[0]).toMatchObject({ deleted: true, deletedByAdmin: true });
    const { rows } = await db.query<{ accion: string; objetivo: string; payload: Record<string, unknown> }>('SELECT accion, objetivo, payload FROM admin_audit');
    expect(rows).toEqual([{ accion: 'plaza_mensaje_borrado', objetivo: 'Cigarrón', payload: { mensajeId: id } }]);
  });

  it('el sondeo informa de los borrados para quitarlos de la pantalla', async () => {
    const id = await say(ana, 'uno');
    const before = await listMessages(db);
    await deleteChatMessage(db, ana, id);
    const next = await listMessages(db, { since: id, deletedSince: before.now });
    expect(next.deletedIds).toEqual([id]);
  });
});

describe('responder a un mensaje', () => {
  it('la respuesta lleva el nick y un extracto corto del original', async () => {
    const original = await say(ana, '¿Alguien tiene leña de roble seca? La necesito para el fin de semana, que viene frío y no me queda casi nada.');
    const result = await postChatMessage(db, beto, 'Yo tengo, pásate mañana', original);
    expect(result.ok).toBe(true);
    const reply = (await listMessages(db)).messages.at(-1);
    expect(reply?.replyTo).toMatchObject({ id: original, nick: 'Peliqueiro', deleted: false });
    expect(reply?.replyTo?.extracto).toHaveLength(80);
    expect(reply?.replyTo?.extracto?.startsWith('¿Alguien tiene leña')).toBe(true);
    // Un mensaje normal no responde a nada.
    expect((await listMessages(db)).messages[0]?.replyTo).toBeNull();
  });

  it('no se puede responder a un mensaje inexistente, borrado o caducado', async () => {
    expect(await postChatMessage(db, beto, 'hola', 999_999)).toEqual({ ok: false, code: 'reply_not_found' });
    const borrado = await say(ana, 'me equivoqué');
    await deleteChatMessage(db, ana, borrado);
    expect(await postChatMessage(db, beto, '¿qué decías?', borrado)).toEqual({ ok: false, code: 'reply_not_found' });
    await db.query(`INSERT INTO chat_messages (user_id, cuerpo, created_at) VALUES ($1, 'antiguo', now() - interval '91 days')`, [ana.id]);
    const { rows } = await db.query<{ id: number }>(`SELECT id FROM chat_messages WHERE cuerpo = 'antiguo'`);
    expect(await postChatMessage(db, beto, 'respondo tarde', rows[0]?.id)).toEqual({ ok: false, code: 'reply_not_found' });
  });

  it('si después se borra el original, la cita lo indica y ya no muestra su texto', async () => {
    const original = await say(ana, 'texto que luego borro');
    await postChatMessage(db, beto, 'te respondo', original);
    await deleteChatMessage(db, ana, original);
    const reply = (await listMessages(db)).messages.at(-1);
    expect(reply?.replyTo).toEqual({ id: original, nick: 'Peliqueiro', extracto: null, deleted: true });
  });
});

describe('retención', () => {
  it('borra lo anterior a 90 días, al publicar y al limpiar', async () => {
    await db.query(`INSERT INTO chat_messages (user_id, cuerpo, created_at) VALUES ($1, 'viejo', now() - interval '91 days')`, [ana.id]);
    await db.query(`INSERT INTO chat_messages (user_id, cuerpo, created_at) VALUES ($1, 'reciente', now() - interval '89 days')`, [ana.id]);
    // Aunque no se haya limpiado todavía, lo caducado ya no se muestra.
    expect((await listMessages(db)).messages.map((m) => m.cuerpo)).toEqual(['reciente']);
    await say(beto, 'nuevo'); // limpieza oportunista
    const { rows } = await db.query<{ cuerpo: string }>('SELECT cuerpo FROM chat_messages ORDER BY id');
    expect(rows.map((r) => r.cuerpo)).toEqual(['reciente', 'nuevo']);
    expect(await purgeOldMessages(db)).toBe(0);
  });
});

describe('sondeo solo con la pestaña visible', () => {
  function fakeEnv(visible: boolean) {
    const state = {
      visible,
      handlers: [] as (() => void)[],
      timers: new Set<number>(),
      next: 1,
      clock: 0,
      timeouts: new Map<number, { fn: () => void; ms: number }>(),
    };
    const env: PollerEnv = {
      isVisible: () => state.visible,
      onVisibilityChange(handler) {
        state.handlers.push(handler);
        return () => (state.handlers = state.handlers.filter((h) => h !== handler));
      },
      setInterval() {
        const id = state.next++;
        state.timers.add(id);
        return id;
      },
      clearInterval(handle) {
        state.timers.delete(handle as number);
      },
      setTimeout(fn, ms) {
        const id = state.next++;
        state.timeouts.set(id, { fn, ms });
        return id;
      },
      clearTimeout(handle) {
        state.timeouts.delete(handle as number);
      },
      now: () => state.clock,
    };
    const setVisible = (v: boolean) => {
      state.visible = v;
      state.handlers.forEach((h) => h());
    };
    /** Ejecuta el temporizador pendiente (solo hay uno: el sondeo adaptativo nunca solapa consultas). */
    const fire = async () => {
      const [id, entry] = [...state.timeouts.entries()][0] ?? [];
      if (id === undefined || !entry) throw new Error('no hay temporizador pendiente');
      state.timeouts.delete(id);
      state.clock += entry.ms;
      entry.fn();
      await new Promise((r) => setTimeout(r, 0));
    };
    const pendingMs = () => [...state.timeouts.values()][0]?.ms;
    return { env, state, setVisible, fire, pendingMs };
  }

  const opts = { fastMs: 3_000, slowMs: 15_000, idleAfterMs: 120_000 };

  it('adaptativo: rápido mientras hay actividad, espaciado en calma, y vuelve a rápido al haber movimiento', async () => {
    const { env, fire, pendingMs } = fakeEnv(true);
    let news = false;
    let runs = 0;
    const poller = startAdaptivePolling(() => {
      runs += 1;
      return news;
    }, opts, env);
    expect(pendingMs()).toBe(3_000);
    // 2 minutos sin novedades → pasa a cada 15 s.
    for (let i = 0; i < 40; i += 1) await fire();
    expect(pendingMs()).toBe(15_000);
    // Llega algo nuevo → vuelve a cada 3 s.
    news = true;
    await fire();
    expect(pendingMs()).toBe(3_000);
    news = false;
    // Escribir o desplazarse en calma también lo acelera sin esperar al turno lento.
    for (let i = 0; i < 41; i += 1) await fire();
    expect(pendingMs()).toBe(15_000);
    poller.active();
    expect(pendingMs()).toBe(3_000);
    expect(runs).toBeGreaterThan(80);
    poller.stop();
  });

  it('adaptativo: poke() consulta en el acto; con la pestaña oculta no consulta nada', async () => {
    const { env, state, setVisible, pendingMs } = fakeEnv(true);
    let runs = 0;
    const poller = startAdaptivePolling(() => {
      runs += 1;
      return false;
    }, opts, env);
    poller.poke();
    await new Promise((r) => setTimeout(r, 0));
    expect(runs).toBe(1);
    setVisible(false);
    expect(state.timeouts.size).toBe(0);
    setVisible(true);
    await new Promise((r) => setTimeout(r, 0));
    expect(runs).toBe(2); // al volver, se pone al día en el acto
    expect(pendingMs()).toBe(3_000);
    poller.stop();
    expect(state.timeouts.size).toBe(0);
    expect(state.handlers).toHaveLength(0);
  });

  it('se detiene al ocultar la pestaña y se reanuda (consultando en el acto) al volver', () => {
    const { env, state, setVisible } = fakeEnv(true);
    let runs = 0;
    const stop = startVisiblePolling(() => (runs += 1), 12_000, env);
    expect(state.timers.size).toBe(1);
    setVisible(false);
    expect(state.timers.size).toBe(0);
    setVisible(true);
    expect(runs).toBe(1);
    expect(state.timers.size).toBe(1);
    stop();
    expect(state.timers.size).toBe(0);
    expect(state.handlers).toHaveLength(0);
  });

  it('si la pestaña empieza oculta, no sondea hasta que se vea', () => {
    const { env, state, setVisible } = fakeEnv(false);
    startVisiblePolling(() => {}, 12_000, env);
    expect(state.timers.size).toBe(0);
    setVisible(true);
    expect(state.timers.size).toBe(1);
  });
});

describe('avisos automáticos', () => {
  beforeEach(() => loadCatalog(db, categorias, catalogo));

  async function addToStock(who: { id: number }, nombre: string) {
    const added = await addCustomArticle(db, who.id, { nombre, tipo: 'bien', categoria: 'otros', unidad: 'unidad', cantidad: 1, valueCb: 100 });
    if (!added.ok) throw new Error(added.code);
    await announceStockItem(db, who.id, added.value.id);
  }
  async function search(who: { id: number }, textoLibre: string) {
    const made = await createWant(db, who.id, { textoLibre });
    if (!made.ok) throw new Error(made.code);
    await announceWant(db, who.id, made.id);
  }
  const lines = async () => (await listMessages(db)).messages.map((m) => [m.nick, m.kind, m.avisoTipo, m.cuerpo]);

  it('anuncia lo nuevo del stock y de «Se busca»', async () => {
    await addToStock(ana, 'Cesto grande');
    await search(beto, 'Leña');
    expect(await lines()).toEqual([
      ['Peliqueiro', 'aviso', 'stock', 'ha añadido a su stock: Cesto grande'],
      ['Cigarrón', 'aviso', 'busca', 'está buscando: Leña'],
    ]);
  });

  it('agrupa las altas seguidas y quien ya tenía la Plaza abierta recibe el cambio', async () => {
    await addToStock(ana, 'Cesto grande');
    const before = await listMessages(db);
    await addToStock(ana, 'Jabón de casa');
    const poll = await listMessages(db, { since: before.messages[0]!.id, deletedSince: before.now });
    expect(poll.messages).toEqual([]);
    expect(poll.updated.map((m) => m.cuerpo)).toEqual(['ha añadido a su stock: Cesto grande, Jabón de casa']);
  });

  it('no agrupa si alguien ha escrito después, si ha pasado el plazo o si es de otro tipo', async () => {
    await addToStock(ana, 'Uno');
    await say(beto, '¡Qué bien!');
    await addToStock(ana, 'Dos');
    await age((config.chat.agruparAvisosMin + 1) * 60);
    await addToStock(ana, 'Tres');
    await search(ana, 'Leña');
    expect((await listMessages(db)).messages).toHaveLength(5);
  });

  it('resume las listas largas sin pasarse del tamaño de un mensaje', async () => {
    for (let i = 0; i < 12; i += 1) await addToStock(ana, `Producto con un nombre bastante largo número ${i}`);
    const [only, ...others] = (await listMessages(db)).messages;
    expect(others).toEqual([]);
    expect(only?.cuerpo).toMatch(/ y \d+ más$/);
    expect([...only!.cuerpo!].length).toBeLessThanOrEqual(config.chat.maxCaracteres);
  });

  it('no cuentan para el límite de mensajes y la familia puede borrarlos', async () => {
    await addToStock(ana, 'Cesto grande');
    const id = (await listMessages(db)).messages[0]!.id;
    expect((await postChatMessage(db, ana, 'Pasad a verlo')).ok).toBe(true);
    expect(await deleteChatMessage(db, ana, id)).toEqual({ ok: true });
    const { rows } = await db.query<{ aviso_nombres: string[] | null }>('SELECT aviso_nombres FROM chat_messages WHERE id = $1', [id]);
    expect(rows[0]?.aviso_nombres).toBeNull();
  });
});

describe('ajuste de la burbuja de novedades', () => {
  it('está activada por defecto; la administración la apaga y la enciende, y queda en la auditoría', async () => {
    expect(await getSettings(db)).toEqual({ burbujaNovedades: true });
    await setBubbleEnabled(db, admin.id, false);
    expect(await getSettings(db)).toEqual({ burbujaNovedades: false });
    await setBubbleEnabled(db, admin.id, true);
    expect(await getSettings(db)).toEqual({ burbujaNovedades: true });
    const { rows } = await db.query<{ accion: string }>(`SELECT accion FROM admin_audit WHERE accion LIKE 'burbuja_%' ORDER BY id`);
    expect(rows.map((r) => r.accion)).toEqual(['burbuja_desactivada', 'burbuja_activada']);
  });
});
