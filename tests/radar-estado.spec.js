// Radar v3 · ticket S2: window.RadarEstado (radar-estado.js) — reglas, «Siguiendo» y «Agendar resultados».
// (1) todo setter llama a saveState(); (2) agendar no duplica y avisa si la fecha cambió; (3) el recordatorio aparece en CMDeadlines.collect;
// (4) tickers con punto se guardan normalizados; (5) tras un estado remoto viejo (S.radar = {items:[]}) los setters rellenan y los getters no escriben;
// (6) recarga real conserva regla y agendado. Tickers inventados (QZP, QZP.A, KAEL).
// radar-estado.js todavía no está en index.html (lo hace INT-1): acá se inyecta con addScriptTag junto a radar-calc.js (de donde toma normalizarTicker).
'use strict';
const path = require('path');
const { test, expect, completeLoginOverlay, waitForBoot } = require('./support/fixtures');

const RAIZ = path.join(__dirname, '..');
const idle = page => page.waitForFunction(() => !_fbSaveTid && !_fbSaveInProgress, null, { timeout: 20000 });
const NOW = new Date('2026-12-10T12:00:00-03:00').getTime();
const REGLA = { mult: 'pe', ventana: '5A', tramo: 'prom', desde: '2026-12-10' };

async function cargar(page) {
  await page.addScriptTag({ path: path.join(RAIZ, 'radar-calc.js') });
  await page.addScriptTag({ path: path.join(RAIZ, 'radar-estado.js') });
}
// Cuenta las llamadas a saveState sin dejar de ejecutar la real.
async function espiar(page) {
  await page.evaluate(() => {
    window.__guardados = 0;
    if (!window.__saveOrig) window.__saveOrig = window.saveState;
    window.saveState = function () { window.__guardados++; return window.__saveOrig.apply(this, arguments); };
  });
}
const guardados = page => page.evaluate(() => window.__guardados);
const colectar = page => page.evaluate((now) => CMDeadlines.collect(S, { now, tz: '-03:00' })
  .filter(x => String(x.id).startsWith('rd-res-')).map(x => ({ id: x.id, title: x.title, date: x.date, time: x.time })), NOW);

test.beforeEach(async ({ cmPage }) => { await cargar(cmPage); await espiar(cmPage); });

test('cada setter llama a saveState()', async ({ cmPage }) => {
  const r = await cmPage.evaluate((REGLA) => {
    const E = RadarEstado, n = () => window.__guardados, out = {};
    let a = n(); E.setRegla('KAEL', REGLA);        out.setRegla = n() - a;
    a = n();     E.borrarRegla('KAEL');            out.borrarRegla = n() - a;
    a = n();     E.toggleSiguiendo('KAEL');        out.toggleSiguiendo = n() - a;
    a = n();     E.agendar('KAEL', '2026-12-20', 'Kael'); out.agendar = n() - a;
    a = n();     E.desagendar('KAEL');             out.desagendar = n() - a;
    return out;
  }, REGLA);
  for (const k of Object.keys(r)) expect(r[k], k).toBeGreaterThanOrEqual(1);
});

test('regla: set / get / borrar y validación', async ({ cmPage }) => {
  const r = await cmPage.evaluate((REGLA) => {
    const E = RadarEstado, out = {};
    out.antes = E.regla('KAEL');
    E.setRegla('KAEL', REGLA);
    out.despues = E.regla('KAEL');
    out.enS = JSON.parse(JSON.stringify(S.radar.reglas.KAEL));
    const malo = f => { try { f(); return 'no tiró'; } catch (e) { return e.message; } };
    out.m1 = malo(() => E.setRegla('KAEL', { mult: 'xx', ventana: '5A', tramo: 'prom' }));
    out.m2 = malo(() => E.setRegla('KAEL', { mult: 'pe', ventana: '7A', tramo: 'prom' }));
    out.m3 = malo(() => E.setRegla('KAEL', { mult: 'pe', ventana: '5A', tramo: 'medio' }));
    out.m4 = malo(() => E.setRegla('KAEL', null));
    out.intacta = E.regla('KAEL');
    E.borrarRegla('KAEL');
    out.borrada = E.regla('KAEL');
    out.claveBorrada = 'KAEL' in S.radar.reglas;
    return out;
  }, REGLA);
  expect(r.antes).toBeNull();
  expect(r.despues).toEqual(REGLA);
  expect(r.enS).toEqual(REGLA);
  for (const m of [r.m1, r.m2, r.m3, r.m4]) expect(m).toBe('regla inválida');
  expect(r.intacta).toEqual(REGLA);
  expect(r.borrada).toBeNull();
  expect(r.claveBorrada).toBe(false);
});

test('regla sin «desde» recibe la fecha de hoy', async ({ cmPage }) => {
  const r = await cmPage.evaluate(() => { RadarEstado.setRegla('KAEL', { mult: 'ps', ventana: '3A', tramo: 'alto' }); return RadarEstado.regla('KAEL').desde; });
  expect(r).toMatch(/^\d{4}-\d{2}-\d{2}$/);
});

test('siguiendo: toggle devuelve el estado nuevo y borra la clave al quitar', async ({ cmPage }) => {
  const r = await cmPage.evaluate(() => {
    const E = RadarEstado, out = {};
    out.ini = E.siguiendo('KAEL');
    out.t1 = E.toggleSiguiendo('KAEL'); out.s1 = E.siguiendo('KAEL'); out.desde = S.radar.siguiendo.KAEL.desde;
    out.t2 = E.toggleSiguiendo('KAEL'); out.s2 = E.siguiendo('KAEL'); out.clave = 'KAEL' in S.radar.siguiendo;
    return out;
  });
  expect(r.ini).toBe(false);
  expect(r.t1).toBe(true); expect(r.s1).toBe(true); expect(r.desde).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(r.t2).toBe(false); expect(r.s2).toBe(false); expect(r.clave).toBe(false);
});

test('ticker con punto se guarda normalizado (QZP.A → QZP-A) en reglas, siguiendo y agendar', async ({ cmPage }) => {
  const r = await cmPage.evaluate((REGLA) => {
    const E = RadarEstado;
    E.setRegla('qzp.a', REGLA); E.toggleSiguiendo('QZP.A'); const ag = E.agendar('QZP.A', '2026-12-20', 'Qzp A');
    return { reglas: Object.keys(S.radar.reglas), sig: Object.keys(S.radar.siguiendo), id: ag.id,
      porPunto: E.regla('QZP.A'), porGuion: E.regla('QZP-A'), sigPunto: E.siguiendo('qzp.a'), ag: E.agendado('QZP.A') };
  }, REGLA);
  expect(r.reglas).toEqual(['QZP-A']);
  expect(r.sig).toEqual(['QZP-A']);
  expect(r.id).toBe('rd-res-QZP-A-2026-12-20');
  expect(r.porPunto).toEqual(REGLA); expect(r.porGuion).toEqual(REGLA);
  expect(r.sigPunto).toBe(true);
  expect(r.ag.fecha).toBe('2026-12-20');
});

test('ticker inválido: los setters tiran, los getters devuelven vacío', async ({ cmPage }) => {
  const r = await cmPage.evaluate((REGLA) => {
    const E = RadarEstado, malo = f => { try { f(); return 'no tiró'; } catch (e) { return e.message; } };
    return { s: malo(() => E.setRegla('1 2', REGLA)), a: malo(() => E.agendar('', '2026-12-20', 'x')),
      g: [E.regla('1 2'), E.siguiendo(''), E.agendado('')] };
  }, REGLA);
  expect(r.s).toBe('ticker inválido'); expect(r.a).toBe('ticker inválido');
  expect(r.g).toEqual([null, false, null]);
});

test('agendar: forma del recordatorio y aparece en CMDeadlines.collect', async ({ cmPage }) => {
  const r = await cmPage.evaluate(() => { RadarEstado.agendar('KAEL', '2026-12-20', 'Kael Corp'); return JSON.parse(JSON.stringify(S.reminders.finanzas.filter(x => x.id.startsWith('rd-res-')))); });
  expect(r).toEqual([{ id: 'rd-res-KAEL-2026-12-20', title: 'Resultados de Kael Corp', datetime: '2026-12-20T09:00', priority: 'medium', origen: 'radar' }]);
  expect(await colectar(cmPage)).toEqual([{ id: 'rd-res-KAEL-2026-12-20', title: 'Resultados de Kael Corp', date: '2026-12-20', time: '09:00' }]);
});

test('agendar dos veces la misma fecha: un solo recordatorio; fecha distinta: lo actualiza y cambio:true', async ({ cmPage }) => {
  const r = await cmPage.evaluate(() => {
    const E = RadarEstado, n = () => S.reminders.finanzas.filter(x => x.id.startsWith('rd-res-KAEL-')).map(x => x.id), out = {};
    E.agendar('KAEL', '2026-12-20', 'Kael'); E.agendar('KAEL', '2026-12-20', 'Kael');
    out.dos = n(); out.ag1 = E.agendado('KAEL', '2026-12-20');
    out.cambio = E.agendado('KAEL', '2027-01-05');           // la fecha de la ficha cambió
    E.agendar('KAEL', '2027-01-05', 'Kael');
    out.tras = n(); out.ag2 = E.agendado('KAEL', '2027-01-05');
    out.sinFecha = E.agendado('KAEL');
    out.otro = E.agendado('ZORV', '2027-01-05');
    return out;
  });
  expect(r.dos).toEqual(['rd-res-KAEL-2026-12-20']);
  expect(r.ag1).toEqual({ id: 'rd-res-KAEL-2026-12-20', fecha: '2026-12-20', cambio: false });
  expect(r.cambio).toEqual({ id: 'rd-res-KAEL-2026-12-20', fecha: '2026-12-20', cambio: true });
  expect(r.tras).toEqual(['rd-res-KAEL-2027-01-05']);
  expect(r.ag2).toEqual({ id: 'rd-res-KAEL-2027-01-05', fecha: '2027-01-05', cambio: false });
  expect(r.sinFecha.cambio).toBe(false);
  expect(r.otro).toBeNull();
  expect((await colectar(cmPage)).map(x => x.id)).toEqual(['rd-res-KAEL-2027-01-05']);
});

test('desagendar borra solo los del ticker (QZP no toca QZP-A) y no toca otros recordatorios', async ({ cmPage }) => {
  const r = await cmPage.evaluate(() => {
    const E = RadarEstado;
    S.reminders.finanzas.push({ id: 'otro-1', title: 'Pagar algo', datetime: '2026-12-15T10:00', priority: 'low' });
    E.agendar('QZP', '2026-12-20', 'Qzp'); E.agendar('QZP.A', '2026-12-21', 'Qzp A');
    const out = { ambos: S.reminders.finanzas.map(x => x.id).sort(), aQ: E.agendado('QZP').fecha, aQA: E.agendado('QZP-A').fecha };
    E.agendar('QZP', '2026-12-22', 'Qzp');                  // reemplaza solo el de QZP
    out.trasReemplazo = S.reminders.finanzas.map(x => x.id).sort();
    E.desagendar('QZP');
    out.trasDesagendar = S.reminders.finanzas.map(x => x.id).sort();
    out.qa = E.agendado('QZP-A'); out.q = E.agendado('QZP');
    return out;
  });
  expect(r.ambos).toEqual(['otro-1', 'rd-res-QZP-2026-12-20', 'rd-res-QZP-A-2026-12-21']);
  expect([r.aQ, r.aQA]).toEqual(['2026-12-20', '2026-12-21']);
  expect(r.trasReemplazo).toEqual(['otro-1', 'rd-res-QZP-2026-12-22', 'rd-res-QZP-A-2026-12-21']);
  expect(r.trasDesagendar).toEqual(['otro-1', 'rd-res-QZP-A-2026-12-21']);
  expect(r.qa.fecha).toBe('2026-12-21'); expect(r.q).toBeNull();
});

test('estado remoto viejo (S.radar = {items}, sin reminders.finanzas): los getters no escriben y los setters rellenan sin perder items', async ({ cmPage }) => {
  const r = await cmPage.evaluate((REGLA) => {
    const E = RadarEstado, out = {};
    S.radar = { items: [{ id: 'it-viejo' }] }; S.reminders = {};
    const antes = JSON.stringify([S.radar, S.reminders]);
    E.regla('KAEL'); E.siguiendo('KAEL'); E.agendado('KAEL', '2026-12-20');
    out.getterNoEscribe = JSON.stringify([S.radar, S.reminders]) === antes;
    E.setRegla('KAEL', REGLA);
    out.r = JSON.parse(JSON.stringify(S.radar));
    S.radar = { items: [] }; E.toggleSiguiendo('KAEL');
    out.s = JSON.parse(JSON.stringify(S.radar));
    S.radar = { items: [] }; E.borrarRegla('KAEL');
    out.b = JSON.parse(JSON.stringify(S.radar));
    S.radar = { items: [] }; S.reminders = {}; E.agendar('KAEL', '2026-12-20', 'Kael');
    out.a = JSON.parse(JSON.stringify(S.reminders.finanzas.map(x => x.id)));
    S.reminders = {}; E.desagendar('KAEL'); out.d = JSON.parse(JSON.stringify(S.reminders));
    return out;
  }, REGLA);
  expect(r.getterNoEscribe).toBe(true);
  expect(r.r).toEqual({ items: [{ id: 'it-viejo' }], reglas: { KAEL: REGLA } });
  expect(r.s.items).toEqual([]); expect(Object.keys(r.s.siguiendo)).toEqual(['KAEL']);
  expect(r.b).toEqual({ items: [], reglas: {} });
  expect(r.a).toEqual(['rd-res-KAEL-2026-12-20']);
  expect(r.d).toEqual({ finanzas: [] });
});

test('recarga real: la regla, «siguiendo» y lo agendado se conservan', async ({ cmPage }) => {
  await idle(cmPage);
  await cmPage.evaluate((REGLA) => { RadarEstado.setRegla('KAEL', REGLA); RadarEstado.toggleSiguiendo('KAEL'); RadarEstado.agendar('KAEL', '2026-12-20', 'Kael'); }, REGLA);
  await idle(cmPage);
  await cmPage.reload(); await waitForBoot(cmPage); await completeLoginOverlay(cmPage);
  await cargar(cmPage);
  const r = await cmPage.evaluate(() => ({ regla: RadarEstado.regla('KAEL'), sig: RadarEstado.siguiendo('KAEL'), ag: RadarEstado.agendado('KAEL', '2026-12-20') }));
  expect(r.regla).toEqual(REGLA);
  expect(r.sig).toBe(true);
  expect(r.ag).toEqual({ id: 'rd-res-KAEL-2026-12-20', fecha: '2026-12-20', cambio: false });
  expect((await colectar(cmPage)).map(x => x.id)).toEqual(['rd-res-KAEL-2026-12-20']);
});
