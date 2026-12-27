// Cierre del año y arranque del siguiente — UNO POR SECCIÓN (maqueta .foreman/maqueta-cierre-anual-v2.html): una card «Cierre YYYY → YYYY+1» a ancho completo arriba de
// la card de Objetivos de cada sección (Vida, Economía, Salud, Conocimiento, IA), solo del 15/12 al 15/1 y solo si la sección tiene metas del año que se cierra o sugerencias.
// Cabecera «Reactor» + pasos «De a uno» (Anterior / Siguiente). Datos de ejemplo: 8 materias 8/8 (Conocimiento), Entrenar 200 veces 184 (Salud), Superávit $5 M con $5,1 M
// (Economía), 7:00 el 80 % con 76 % (Vida).
'use strict';
const { test, expect, waitForBoot, completeLoginOverlay } = require('./support/fixtures');

const D = (y, m, d) => new Date(y, m - 1, d, 12, 0);
const sinScrollH = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const meta = (id, text, area, extra = {}) => Object.assign({ id, text, area, why: '', link: null, done: false, milestones: [] }, extra);

const METAS = () => [
  meta('g1', '8 materias', 'conocimiento', { link: { type: 'law', modo: 'aprobadas', target: 8 } }),
  meta('g2', 'Entrenar 200 veces', 'salud', { link: { type: 'gym', metric: 'sesiones', target: 200 } }),
  meta('g3', 'Superávit $5 M', 'finanzas', { link: { type: 'finance', metric: 'superavit', target: 5000000 } }),
  meta('g4', '7:00 el 80%', 'vida', { link: { type: 'sleep', metric: 'wake_in', desde: '06:30', hasta: '07:00', target: 80 } }),
];

// hoy: el reloj fijo (por defecto 2/1/2027 = FASE ENERO: balance final + arrastre; la fase diciembre se prueba con D(2026, 12, 15)). datos: false = sin ningún dato real (todo vacío).
async function sembrar(page, { hoy = D(2027, 1, 2), metas = METAS(), datos = true, libros = 17, sesiones = 184, y1 = [], cierre, tab = 'vida' } = {}) {
  await page.clock.setFixedTime(hoy);
  await page.addStyleTag({ content: '*,*::before,*::after{transition:none!important;animation:none!important}' });
  // abrir cada pestaña ANTES de sembrar: la primera vez crea rutinas de ejemplo con sesiones que ensuciarían la cuenta
  for (const s of ['salud', 'finanzas', 'conocimiento', 'ia', 'vida']) await page.evaluate((s) => switchTab(s, document.querySelector(`.nav-btn[data-tab="${s}"]`)), s);
  await page.evaluate(({ metas, datos, libros, sesiones, y1, cierre, noches }) => {
    _cieDraft = {};   // el arranque con el reloj real (dentro de la ventana) pudo armar un borrador antes de sembrar
    S.annualGoals = { '2026': metas };
    if (y1.length) S.annualGoals['2027'] = y1;
    S.annualClosings = cierre || {};
    S.quarterlyObjectives = { activePeriod: 't4-2026', periods: [{ id: 't4-2026', label: 'T4 2026', flat: false, note: null, objectives: [] }] };
    S.routineLog = {}; S.transactions = []; S.sleepLog = {}; S.lawProgress = { years: [] }; S.libros = { items: [] };
    if (datos) {
      const dia = (n) => new Date(Date.UTC(2026, 0, 1 + n)).toISOString().slice(0, 10);
      S.routineLog = { r1: Array.from({ length: sesiones }, (_, i) => ({ date: dia(i) })) };
      S.transactions = [{ id: 't1', type: 'income', amount: 5100000, currency: 'ARS', date: '2026-06-01', category: 'Sueldo' }];
      // 6 finales en 2025 + 8 en 2026 (promedio 7 por año) y 8 materias todavía sin aprobar
      const sub = (i, done, doneAt) => ({ id: 's' + i, name: 'Materia ' + i, done, doneAt });
      S.lawProgress = { years: [{ id: 'y1', label: 'Año 1', subjects: [
        ...Array.from({ length: 6 }, (_, i) => sub(i, true, '2025-0' + (i + 1) + '-10')),
        ...Array.from({ length: 8 }, (_, i) => sub(10 + i, true, '2026-0' + (i + 1) + '-10')),
        ...Array.from({ length: 8 }, (_, i) => sub(20 + i, false)),
      ] }] };
      S.libros = { items: Array.from({ length: libros }, (_, i) => ({ id: 'l' + i, titulo: 'Libro ' + i, estado: 'leido', fin: '2026-' + String((i % 12) + 1).padStart(2, '0') + '-05' })) };
      for (let i = 0; i < noches; i++) S.sleepLog[dia(i)] = { bedtime: '23:00', waketime: '07:00' };   // 265 de 349 días (15/12) o 277 de 365 (año cerrado) → 76 %
    }
    saveState();
  }, { metas, datos, libros, sesiones, y1, cierre, noches: hoy.getFullYear() > 2026 ? 277 : 265 });
  await abrir(page, tab);
}
const abrir = async (page, sec) => {
  await page.evaluate((s) => switchTab(s, document.querySelector(`.nav-btn[data-tab="${s}"]`)), sec);
  await page.evaluate(() => renderQuarterlyObjectives());
};
const card = (page, sec = 'vida') => page.locator('#cierre-anual-' + sec);
const refrescar = (page) => page.evaluate(() => renderQuarterlyObjectives());
const paso = (page, sec, n) => card(page, sec).locator('.cax-stp button').nth(n - 1).click();
const pan = (page, sec, n) => card(page, sec).locator('.cax-pan').nth(n - 1);
const siguiente = (page, sec) => card(page, sec).locator('.cax-btn', { hasText: 'Siguiente' }).click();
const confirmar = (page, sec) => card(page, sec).locator('.cax-btn', { hasText: 'Confirmar' });
const estado = (page) => page.evaluate(() => S.annualClosings['2026']);

test.describe('cierre del año por sección', () => {
  test('aparece solo del 15/12 al 15/1 (inclusive), cerrando el año correcto; fuera de la ventana no existe en el DOM', async ({ cmPage, consoleErrors }) => {
    await sembrar(cmPage, { hoy: D(2026, 12, 14) });
    await expect(cmPage.locator('[id^="cierre-anual-"]')).toHaveCount(0);
    for (const fecha of [D(2026, 12, 15), D(2026, 12, 31), D(2027, 1, 1), D(2027, 1, 15)]) {
      await cmPage.clock.setFixedTime(fecha); await refrescar(cmPage);
      await expect(card(cmPage)).toBeVisible();
      await expect(card(cmPage).locator('.cax-cie-k')).toHaveText('Cierre del año · Vida');
      await expect(card(cmPage).locator('.cax-cie-yr')).toContainText('2026');
      await expect(card(cmPage).locator('.cax-cie-yr')).toContainText('2027');
    }
    await cmPage.clock.setFixedTime(D(2027, 1, 16)); await refrescar(cmPage);
    await expect(cmPage.locator('[id^="cierre-anual-"]')).toHaveCount(0);
    await cmPage.clock.setFixedTime(D(2026, 12, 14)); await refrescar(cmPage);
    await expect(cmPage.locator('[id^="cierre-anual-"]')).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
  });

  test('una card por sección con metas o sugerencias; IA (sin nada) no tiene; a ANCHO COMPLETO y arriba de la card de Objetivos', async ({ cmPage }, info) => {
    test.skip(info.project.name !== 'chromium-desktop', 'mide un ancho de escritorio (> 900 px): en el celular (390) la card ocupa el ancho de la pantalla');
    await sembrar(cmPage);
    for (const sec of ['vida', 'finanzas', 'salud', 'conocimiento']) {
      await abrir(cmPage, sec);
      await expect(card(cmPage, sec)).toBeVisible();
      await expect(card(cmPage, sec).locator('.cax-cie-k')).toHaveText('Cierre del año · ' + { vida: 'Vida', finanzas: 'Economía', salud: 'Salud', conocimiento: 'Conocimiento' }[sec]);
      const r = await cmPage.evaluate((s) => {
        const c = document.getElementById('cierre-anual-' + s), sig = c.nextElementSibling, w = document.getElementById('qobj-wrap-' + s), ref = w.closest('.fin-cols') || w;
        const bc = c.getBoundingClientRect(), br = ref.getBoundingClientRect();
        return { ancho: Math.round(bc.width), ref: Math.round(br.width), arriba: bc.bottom <= br.top + 1, sigOk: sig === ref };
      }, sec);
      expect(r.sigOk).toBe(true);
      expect(r.arriba).toBe(true);
      expect(Math.abs(r.ancho - r.ref)).toBeLessThanOrEqual(2);   // mismo ancho que la fila de la sección (no media columna)
      expect(r.ancho).toBeGreaterThan(900);
    }
    await abrir(cmPage, 'ia');
    await expect(card(cmPage, 'ia')).toHaveCount(0);
  });

  test('Vida no muestra las metas de las otras secciones (ni sus sugerencias)', async ({ cmPage }) => {
    await sembrar(cmPage);
    await paso(cmPage, 'vida', 1);
    await expect(pan(cmPage, 'vida', 1).locator('.cax-mrow')).toHaveCount(1);
    await expect(pan(cmPage, 'vida', 1)).toContainText('7:00 el 80%');
    for (const ajena of ['Superávit', 'Entrenar', 'materias', 'Recibirme', 'Leer']) await expect(card(cmPage, 'vida')).not.toContainText(ajena);
    // una meta «General» sí es de Vida, con su marca
    await cmPage.evaluate(() => { S.annualGoals['2026'].push({ id: 'gg', text: 'Cuidar la salud', area: 'general', why: '', link: null, done: false, milestones: [] }); renderQuarterlyObjectives(); });
    await expect(pan(cmPage, 'vida', 1).locator('.cax-mrow')).toHaveCount(2);
    await expect(pan(cmPage, 'vida', 1).locator('.cax-chip')).toHaveText('General');
    await abrir(cmPage, 'salud');
    await expect(card(cmPage, 'salud')).not.toContainText('Cuidar la salud');
  });

  test('paso 1 · balance: una fila por meta con medidor, estado y el número final («de X»); lograda en verde con ✓, no lograda con lo alcanzado', async ({ cmPage }) => {
    await sembrar(cmPage, { tab: 'conocimiento' });
    const m1 = pan(cmPage, 'conocimiento', 1).locator('.cax-mrow').first();
    await expect(m1).toContainText('8 materias'); await expect(m1.locator('.cax-mv b')).toHaveText('8'); await expect(m1.locator('.cax-mv small')).toHaveText('de 8');
    await expect(m1.locator('.cax-ms-l .cax-ok')).toHaveText('Lograda ✓'); await expect(m1.locator('.cax-gz .cax-ck')).toBeVisible();
    await abrir(cmPage, 'salud');
    const m2 = pan(cmPage, 'salud', 1).locator('.cax-mrow').first();
    await expect(m2.locator('.cax-mn')).toHaveText('Entrenar 200 veces'); await expect(m2.locator('.cax-mv b')).toHaveText('184'); await expect(m2.locator('.cax-mv small')).toHaveText('de 200');
    await expect(m2.locator('.cax-ms-l .cax-no')).toHaveText('No conseguida · 92%');
    expect(await m2.locator('.cax-gz .cax-sg').count()).toBe(26);
    await abrir(cmPage, 'finanzas');
    const m3 = pan(cmPage, 'finanzas', 1).locator('.cax-mrow').first();
    await expect(m3.locator('.cax-mv b')).toHaveText('$5,1 M'); await expect(m3.locator('.cax-mv small')).toHaveText('de $5 M'); await expect(m3.locator('.cax-ms-l .cax-ok')).toBeVisible();
    await abrir(cmPage, 'vida');
    const m4 = pan(cmPage, 'vida', 1).locator('.cax-mrow').first();
    await expect(m4.locator('.cax-mv b')).toHaveText('76%'); await expect(m4.locator('.cax-ms-l .cax-no')).toContainText('No conseguida');
  });

  test('de a uno: Anterior / Siguiente navegan los 3 pasos, el indicador dice «paso N de 3», solo se ve el paso activo y Confirmar aparece recién en el 3', async ({ cmPage }) => {
    await sembrar(cmPage);
    const c = card(cmPage, 'vida');
    await expect(c.locator('.cax-pn')).toHaveText('paso 1 de 3');
    await expect(c.locator('.cax-pan.cax-act')).toHaveCount(1);
    await expect(pan(cmPage, 'vida', 1)).toBeVisible(); await expect(pan(cmPage, 'vida', 2)).toBeHidden(); await expect(pan(cmPage, 'vida', 3)).toBeHidden();
    await expect(c.locator('.cax-btn', { hasText: 'Anterior' })).toBeDisabled();
    await expect(confirmar(cmPage, 'vida')).toHaveCount(0);
    await siguiente(cmPage, 'vida');
    await expect(c.locator('.cax-pn')).toHaveText('paso 2 de 3');
    await expect(pan(cmPage, 'vida', 2)).toBeVisible(); await expect(pan(cmPage, 'vida', 1)).toBeHidden();
    await expect(pan(cmPage, 'vida', 2).locator('input[inputmode=decimal]:not([data-monto])')).toHaveValue('80');
    await expect(confirmar(cmPage, 'vida')).toHaveCount(0);
    await siguiente(cmPage, 'vida');
    await expect(c.locator('.cax-pn')).toHaveText('paso 3 de 3');
    await expect(pan(cmPage, 'vida', 3)).toBeVisible();
    await expect(confirmar(cmPage, 'vida')).toHaveText('Confirmar 1 meta');
    await expect(c.locator('.cax-btn', { hasText: 'Siguiente' })).toHaveCount(0);
    await c.locator('.cax-btn', { hasText: 'Anterior' }).click();
    await expect(c.locator('.cax-pn')).toHaveText('paso 2 de 3');
    await paso(cmPage, 'vida', 1);   // los nodos del indicador también navegan
    await expect(c.locator('.cax-pn')).toHaveText('paso 1 de 3');
    await expect(c.locator('.cax-stp button.cax-cur')).toHaveCount(1);
  });

  test('sin metas del año: lo dice, arranca en el paso 3 con las sugerencias de SU sección y no hay card donde no hay nada', async ({ cmPage }) => {
    await sembrar(cmPage, { metas: [], sesiones: 171, tab: 'salud' });
    await expect(card(cmPage, 'salud').locator('.cax-pn')).toHaveText('paso 3 de 3');
    await paso(cmPage, 'salud', 1);
    await expect(pan(cmPage, 'salud', 1)).toContainText('No cargaste metas para 2026');
    await abrir(cmPage, 'vida');
    await expect(card(cmPage, 'vida')).toHaveCount(0);   // Vida no tiene metas ni sugerencias
    await sembrar(cmPage, { metas: [], datos: false });
    await expect(cmPage.locator('[id^="cierre-anual-"]')).toHaveCount(0);   // sin metas ni datos no hay nada que cerrar
  });

  test('paso 2 · arrastrar: la no lograda con objetivo sugerido con datos reales (200 → 190), editable con su barra, y se puede quitar', async ({ cmPage }) => {
    await sembrar(cmPage, { tab: 'salud' });
    await siguiente(cmPage, 'salud');
    const fila = pan(cmPage, 'salud', 2).locator('.cax-drow');
    await expect(fila).toHaveCount(1);
    await expect(fila).toContainText('Entrenar 200 veces'); await expect(fila).toContainText('Hiciste 184'); await expect(fila).toContainText('200 →');
    await expect(fila.locator('input[inputmode=decimal]:not([data-monto])')).toHaveValue('190');
    await expect(fila.locator('.cax-cbx input')).toBeChecked();
    // la casilla es chica y va a la derecha
    const pos = await fila.evaluate((f) => { const a = f.getBoundingClientRect(), b = f.querySelector('.cax-cbx input').getBoundingClientRect(); return { derecha: b.left > a.left + a.width * 0.75, chica: b.width <= 20 }; });
    expect(pos).toEqual({ derecha: true, chica: true });
    // al tipear, el marcador nuevo de la barra se mueve (sin redibujar el campo)
    const antes = await fila.locator('.cax-mk.cax-new').evaluate((e) => e.style.left);
    await fila.locator('input[inputmode=decimal]:not([data-monto])').fill('185');
    expect(await fila.locator('.cax-mk.cax-new').evaluate((e) => e.style.left)).not.toBe(antes);
    await expect(fila.locator('input[inputmode=decimal]:not([data-monto])')).toBeFocused();
    // campo de texto (no numérico): la coma decimal no se pierde aunque el navegador esté en inglés
    await fila.locator('input[inputmode=decimal]:not([data-monto])').fill('185,5');
    expect(await cmPage.evaluate(() => Object.values(_cieDraft.salud.drag).map((d) => d.val))).toEqual([185.5]);
    await fila.locator('.cax-cbx input').uncheck();
    await expect(pan(cmPage, 'salud', 2).locator('.cax-drow')).toHaveClass(/cax-off/);
    await siguiente(cmPage, 'salud');
    await expect(confirmar(cmPage, 'salud')).toHaveText('Confirmar 0 metas'); await expect(confirmar(cmPage, 'salud')).toBeDisabled();
  });

  test('paso 3 · sugerencias de cada sección con el dato real y la curva del año; el botón cuenta arrastradas + elegidas', async ({ cmPage }) => {
    await sembrar(cmPage, { tab: 'conocimiento' });
    await paso(cmPage, 'conocimiento', 3);
    const sugs = pan(cmPage, 'conocimiento', 3).locator('.cax-sug');
    await expect(sugs).toHaveCount(2);
    await expect(sugs.nth(0)).toContainText('Recibirme: 8 materias'); await expect(sugs.nth(0)).toContainText('Llevás 7 por año en promedio');
    await expect(sugs.nth(1)).toContainText('Leer 20 libros'); await expect(sugs.nth(1)).toContainText('En 2026 leíste 17');
    await expect(sugs.nth(1).locator('svg.cax-spk path.cax-ln')).toHaveCount(1);
    await expect(confirmar(cmPage, 'conocimiento')).toHaveText('Confirmar 2 metas');
    await abrir(cmPage, 'finanzas'); await paso(cmPage, 'finanzas', 3);
    const s = pan(cmPage, 'finanzas', 3).locator('.cax-sug');
    await expect(s).toHaveCount(1);
    await expect(s).toContainText('Superávit $6 M'); await expect(s).toContainText('Tu superávit de 2026 fue $5,1 M');
    await expect(confirmar(cmPage, 'finanzas')).toHaveText('Confirmar 1 meta');
  });

  test('sugerencias solo con datos y por sección: sin libros ni estudio no sugiere libros ni horas; con sesiones y sin meta de gym, Salud sugiere «entrenaste N veces → ¿M?»', async ({ cmPage }) => {
    await sembrar(cmPage, { metas: [], libros: 0, sesiones: 171, tab: 'salud' });
    await paso(cmPage, 'salud', 3);
    await expect(pan(cmPage, 'salud', 3).locator('.cax-sug').filter({ hasText: 'Entrenar 190 veces' })).toContainText('Entrenaste 171 veces → ¿190?');
    await abrir(cmPage, 'conocimiento'); await paso(cmPage, 'conocimiento', 3);
    await expect(card(cmPage, 'conocimiento').locator('.cax-sug').filter({ hasText: 'Leer' })).toHaveCount(0);
    await expect(card(cmPage, 'conocimiento').locator('.cax-sug').filter({ hasText: 'Estudiar' })).toHaveCount(0);
    await expect(card(cmPage, 'conocimiento').locator('.cax-sug').filter({ hasText: 'Entrenar' })).toHaveCount(0);   // la de gym es de Salud
  });

  test('nada se crea sin confirmar; confirmar en una sección crea en el año nuevo con el número editado, el texto actualizado y fromId, y muestra el «Listo»', async ({ cmPage, consoleErrors }) => {
    await sembrar(cmPage, { tab: 'salud' });
    await siguiente(cmPage, 'salud');
    await pan(cmPage, 'salud', 2).locator('input[inputmode=decimal]:not([data-monto])').fill('185');
    expect(await cmPage.evaluate(() => (S.annualGoals['2027'] || []).length)).toBe(0);
    await siguiente(cmPage, 'salud');
    await confirmar(cmPage, 'salud').click();
    const r = await cmPage.evaluate(() => ({ y1: S.annualGoals['2027'], c: S.annualClosings['2026'], y0: S.annualGoals['2026'].length }));
    expect(r.y0).toBe(4);   // el año cerrado queda intacto (historial)
    expect(r.y1.map(g => g.text)).toEqual(['Entrenar 185 veces']);
    expect(r.y1[0]).toMatchObject({ area: 'salud', done: false, milestones: [], fromId: 'g2', link: { type: 'gym', metric: 'sesiones', target: 185 } });
    expect(r.y1[0].id).toBeTruthy(); expect(r.y1[0].id).not.toBe('g2');
    expect(r.c.secciones.salud).toMatchObject({ paso: 3, creadas: 1 }); expect(r.c.secciones.salud.confirmadoAt).toBeTruthy();
    await expect(card(cmPage, 'salud')).toContainText('Listo: creaste 1 meta para 2027');
    await expect(card(cmPage, 'salud').locator('.cax-nl .cax-tag')).toHaveText('arrastrada');
    expect(consoleErrors).toEqual([]);
  });

  test('confirmar en Economía NO cierra Salud (ni las demás): cada sección guarda su propio estado', async ({ cmPage }) => {
    await sembrar(cmPage, { tab: 'finanzas' });
    await paso(cmPage, 'finanzas', 3);
    await confirmar(cmPage, 'finanzas').click();
    await expect(card(cmPage, 'finanzas')).toContainText('Listo: creaste 1 meta para 2027');
    const e = await estado(cmPage);
    expect(Object.keys(e.secciones)).toEqual(['finanzas']);
    expect(e.confirmadoAt).toBeUndefined();   // nada a nivel año
    for (const sec of ['salud', 'conocimiento', 'vida']) {
      await abrir(cmPage, sec);
      await expect(card(cmPage, sec)).toBeVisible();
      await expect(card(cmPage, sec)).not.toContainText('Listo: creaste');
      await expect(card(cmPage, sec).locator('.cax-pn')).toHaveText('paso 1 de 3');
    }
    // y descartar en una sección tampoco toca a las otras
    await card(cmPage, 'vida').locator('.cax-cie-x').click();
    await expect(card(cmPage, 'vida')).toHaveCount(0);
    expect(await cmPage.evaluate(() => S.annualClosings['2026'].secciones.vida.descartado)).toBe(true);
    await abrir(cmPage, 'salud'); await expect(card(cmPage, 'salud')).toBeVisible();
  });

  test('estado VIEJO a nivel año (sin «secciones») sigue valiendo para todas las secciones: descartado = ninguna card; confirmado = «Listo» en cada una', async ({ cmPage }) => {
    await sembrar(cmPage, { hoy: D(2027, 1, 2), cierre: { '2026': { paso: 2, descartado: true } } });
    await expect(cmPage.locator('[id^="cierre-anual-"]')).toHaveCount(0);
    await sembrar(cmPage, { hoy: D(2027, 1, 2), cierre: { '2026': { paso: 3, confirmadoAt: '2027-01-02T12:00:00.000Z', creadas: 2 } } });
    for (const sec of ['vida', 'salud', 'finanzas', 'conocimiento']) {
      await abrir(cmPage, sec);
      await expect(card(cmPage, sec)).toContainText('Listo: creaste 2 metas para 2027');
    }
    // un estado viejo de diciembre (con fase) no tapa enero en ninguna sección
    await sembrar(cmPage, { hoy: D(2027, 1, 2), cierre: { '2026': { paso: 1, descartado: true, fase: 'dic' } } });
    await expect(card(cmPage, 'vida')).toBeVisible();
    await abrir(cmPage, 'salud'); await expect(card(cmPage, 'salud')).toBeVisible();
    // tocar una sección parte de una copia del estado viejo y no pierde la fase
    await card(cmPage, 'salud').locator('.cax-btn', { hasText: 'Siguiente' }).click();
    expect(await cmPage.evaluate(() => S.annualClosings['2026'].secciones.salud)).toMatchObject({ descartado: true, fase: 'dic', paso: 2 });
  });

  test('deshacer saca las metas creadas de esa sección y devuelve el ritual al estado de antes', async ({ cmPage }) => {
    await sembrar(cmPage, { tab: 'conocimiento' });
    await paso(cmPage, 'conocimiento', 3);
    await confirmar(cmPage, 'conocimiento').click();
    expect(await cmPage.evaluate(() => S.annualGoals['2027'].length)).toBe(2);
    await cmPage.evaluate(() => CMUndo.deshacerUltimo());
    expect(await cmPage.evaluate(() => ({ n: S.annualGoals['2027'].length, c: (S.annualClosings['2026'].secciones || {}).conocimiento }))).toEqual({ n: 0, c: { paso: 3, llevadas: {} } });   // vuelve a como estaba antes de confirmar (solo el paso al que llegaste)
    await expect(card(cmPage, 'conocimiento').locator('.cax-pan.cax-act')).toBeVisible();
    await paso(cmPage, 'conocimiento', 3);
    await expect(confirmar(cmPage, 'conocimiento')).toHaveText('Confirmar 2 metas');
  });

  test('sin tope de metas por año: con 4 ya creadas en otras secciones entran todas las sugerencias (se pasa de 5), sin aviso de máximo y con contador «N metas»', async ({ cmPage }) => {
    const ya = ['a', 'b', 'c', 'd'].map((x, i) => meta('y' + x, 'Ya cargada ' + x, ['finanzas', 'salud', 'vida', 'finanzas'][i]));
    await sembrar(cmPage, { y1: ya, tab: 'conocimiento' });
    await paso(cmPage, 'conocimiento', 3);
    const btn = confirmar(cmPage, 'conocimiento');
    // el borrador arranca con las dos sugerencias tildadas: 4 + 2 = 6 metas
    await expect(btn).toHaveText('Confirmar 2 metas'); await expect(btn).toBeEnabled();
    await expect(card(cmPage, 'conocimiento').locator('.cax-sug input:checked')).toHaveCount(2);
    await expect(card(cmPage, 'conocimiento').locator('.cax-foot .cax-slot.cax-otro')).toHaveCount(4);
    await expect(card(cmPage, 'conocimiento').locator('.cax-foot .cax-slot.cax-sel')).toHaveCount(2);
    await expect(card(cmPage, 'conocimiento').locator('.cax-foot .cax-ck')).toHaveText('2027 · 6 metas');
    await expect(card(cmPage, 'conocimiento').locator('.cax-aviso, .cax-slot.cax-over')).toHaveCount(0);
    await expect(card(cmPage, 'conocimiento')).not.toContainText('máximo');
    await btn.click();
    expect(await cmPage.evaluate(() => S.annualGoals['2027'].length)).toBe(6);
    // con 6 cargadas, otra sección sigue pudiendo confirmar
    await abrir(cmPage, 'vida'); await paso(cmPage, 'vida', 3);
    await expect(card(cmPage, 'vida').locator('.cax-aviso')).toHaveCount(0);
    await expect(card(cmPage, 'vida')).not.toContainText('máximo');
  });

  test('descartar (✕) saca solo la card de esa sección y no vuelve en ese ciclo, tampoco tras recargar', async ({ cmPage }) => {
    await sembrar(cmPage, { tab: 'salud' });
    await card(cmPage, 'salud').locator('.cax-cie-x').click();
    await expect(card(cmPage, 'salud')).toHaveCount(0);
    expect(await cmPage.evaluate(() => S.annualClosings['2026'].secciones.salud.descartado)).toBe(true);
    await cmPage.clock.setFixedTime(D(2027, 1, 2));
    await cmPage.reload(); await waitForBoot(cmPage); await completeLoginOverlay(cmPage);
    await abrir(cmPage, 'salud');
    expect(await cmPage.evaluate(() => S.annualClosings['2026'].secciones.salud.descartado)).toBe(true);
    await expect(card(cmPage, 'salud')).toHaveCount(0);
    await abrir(cmPage, 'finanzas'); await expect(card(cmPage, 'finanzas')).toBeVisible();
  });

  test('el paso persiste tras recargar (hasta donde llegaste)', async ({ cmPage }) => {
    await sembrar(cmPage, { tab: 'finanzas' });
    await paso(cmPage, 'finanzas', 3);
    await expect(card(cmPage, 'finanzas').locator('.cax-pn')).toHaveText('paso 3 de 3');
    await cmPage.clock.setFixedTime(D(2027, 1, 2));
    await cmPage.reload(); await waitForBoot(cmPage); await completeLoginOverlay(cmPage);
    expect(await cmPage.evaluate(() => S.annualClosings['2026'].secciones.finanzas.paso)).toBe(3);
  });

  test('el texto de las metas se escapa (no se ejecuta HTML)', async ({ cmPage }) => {
    const xss = '<img src=x onerror="window.__xss=1">Meta';
    await sembrar(cmPage, { metas: [meta('x1', xss, 'vida', { link: { type: 'gym', metric: 'sesiones', target: 200 } })] });
    await expect(card(cmPage).locator('img')).toHaveCount(0);
    await expect(pan(cmPage, 'vida', 1)).toContainText('<img src=x');
    expect(await cmPage.evaluate(() => window.__xss)).toBeUndefined();
  });

  test('sin scroll horizontal con la card abierta, a 1280 y a 390', async ({ cmPage }) => {
    await sembrar(cmPage);
    await expect(card(cmPage)).toBeVisible();
    expect(await sinScrollH(cmPage)).toBe(true);
    await cmPage.setViewportSize({ width: 390, height: 844 });
    for (const sec of ['vida', 'salud', 'finanzas', 'conocimiento']) {
      await abrir(cmPage, sec);
      for (const n of [1, 2, 3]) {
        await paso(cmPage, sec, n);
        expect(await sinScrollH(cmPage)).toBe(true);
        const caja = await card(cmPage, sec).boundingBox();
        expect(caja.x + caja.width).toBeLessThanOrEqual(391);
      }
    }
  });

  test('la Revisión semanal ofrece el acceso durante la ventana y lleva a la card de Vida (o a la primera sección que tenga)', async ({ cmPage }) => {
    await sembrar(cmPage, { hoy: D(2026, 12, 15), tab: 'finanzas' });
    await cmPage.evaluate(() => abrirRevisionSemanalVista());
    const b = cmPage.locator('#ov-revision-semana [data-a="cierre-anual"]:visible').first();
    await expect(b).toContainText('Cerrar el año 2026 y armar el 2027');
    await b.click();
    await expect(cmPage.locator('#ov-revision-semana')).not.toHaveClass(/show/);
    await expect(card(cmPage, 'vida')).toBeVisible();
    // si Vida no tiene nada, va a la primera que tenga
    await sembrar(cmPage, { hoy: D(2026, 12, 15), metas: [meta('g2', 'Entrenar 200 veces', 'salud', { link: { type: 'gym', metric: 'sesiones', target: 200 } })], datos: false, tab: 'finanzas' });
    await cmPage.evaluate(() => cierreAnualIr());
    await expect(card(cmPage, 'salud')).toBeVisible();
    // y se le puede pedir una sección
    await cmPage.evaluate(() => cierreAnualIr('finanzas'));
    await expect(card(cmPage, 'salud')).toBeVisible();   // Economía no tiene metas: cae en la que sí
    // fuera de la ventana no hay acceso
    await cmPage.clock.setFixedTime(D(2026, 12, 1));
    await cmPage.evaluate(() => abrirRevisionSemanalVista());
    await expect(cmPage.locator('#ov-revision-semana [data-a="cierre-anual"]')).toHaveCount(0);
  });

  test('el movimiento propio se apaga con «reducir movimiento»: sin animaciones en la card', async ({ cmPage }) => {
    await cmPage.emulateMedia({ reducedMotion: 'reduce' });
    await sembrar(cmPage);
    await cmPage.evaluate(() => document.querySelectorAll('style').forEach((s) => { if (/animation:none!important/.test(s.textContent)) s.remove(); }));   // sacar el apagado global del test
    const anim = await card(cmPage).evaluate((c) => [...c.querySelectorAll('*')].filter((e) => { const a = getComputedStyle(e).animationName; return a && a !== 'none'; }).length);
    expect(anim).toBe(0);
  });

  // ── FASE DICIEMBRE (15/12–31/12: el año NO terminó) vs FASE ENERO (1/1–15/1: balance final) ──
  const DIC = D(2026, 12, 15), ENE = D(2027, 1, 2);
  const METAS_C = () => [
    meta('s1', '7:00 el 80%', 'salud', { link: { type: 'sleep', metric: 'wake_in', desde: '06:30', hasta: '07:00', target: 80 } }),
    meta('g3', 'Superávit $5 M', 'finanzas', { link: { type: 'finance', metric: 'superavit', target: 5000000 } }),
  ];
  const conSuperavit = (page, monto) => page.evaluate((m) => { S.transactions[0].amount = m; renderQuarterlyObjectives(); }, monto);

  test('fase diciembre: lo que no llegó es «En curso · NN%» con lo que falta (no «No conseguida»); el paso 2 queda bloqueado hasta el 1/1 y sin campos', async ({ cmPage, consoleErrors }) => {
    await sembrar(cmPage, { hoy: DIC, metas: METAS_C(), sesiones: 196, tab: 'finanzas' });
    await conSuperavit(cmPage, 4800000);
    await expect(card(cmPage, 'finanzas').locator('.cax-cie-fase')).toContainText('Diciembre');
    const f = pan(cmPage, 'finanzas', 1).locator('.cax-mrow').first();
    await expect(f.locator('.cax-ms-l .cax-run')).toHaveText('En curso · 96%');
    await expect(f.locator('.cax-ms-l .cax-fl')).toHaveText('te faltan $200 k');
    await expect(card(cmPage, 'finanzas')).not.toContainText('No conseguida');
    await expect(card(cmPage, 'finanzas').locator('.cax-hero .cax-rxc')).toContainText('días al 1/1');
    await siguiente(cmPage, 'finanzas');
    await expect(pan(cmPage, 'finanzas', 2).locator('input')).toHaveCount(0);
    await expect(pan(cmPage, 'finanzas', 2).locator('.cax-drow')).toHaveCount(0);
    await expect(pan(cmPage, 'finanzas', 2)).toContainText('Se habilita el 1/1');
    await expect(pan(cmPage, 'finanzas', 2)).toContainText('Lo que no llegue al 31/12 lo vas a poder pasar a 2027 desde el 1/1');
    await abrir(cmPage, 'salud');
    await expect(pan(cmPage, 'salud', 1).locator('.cax-ms-l .cax-run')).toContainText('En curso');
    expect(consoleErrors).toEqual([]);
  });

  test('fase diciembre, varias mediciones: «En curso · NN%» y «Falta: …» (no «No llegó»); en enero el mismo dato es «No conseguida · NN%» con «No llegó: …»', async ({ cmPage }) => {
    const multi = meta('m9', 'Año completo', 'salud', { links: [
      { id: 'k1', type: 'gym', metric: 'sesiones', target: 200 },
      { id: 'k2', type: 'finance', metric: 'superavit', target: 5000000 },
    ] });
    await sembrar(cmPage, { hoy: DIC, metas: [multi], sesiones: 196, tab: 'salud' });
    const fila = () => pan(cmPage, 'salud', 1).locator('.cax-mrow').first();
    await expect(fila().locator('.cax-ms-l .cax-run')).toHaveText('En curso · 99%');   // promedio: 98% (196/200) y 100% (superávit $5,1 M)
    await expect(fila().locator('.cax-fl')).toContainText('Falta: ');
    await expect(fila().locator('.cax-med')).toHaveCount(2);
    await expect(fila()).not.toContainText('No llegó'); await expect(fila()).not.toContainText('No conseguida');
    await cmPage.clock.setFixedTime(ENE); await refrescar(cmPage);
    await expect(fila().locator('.cax-ms-l .cax-no')).toHaveText(/^No conseguida · /);
    await expect(fila().locator('.cax-fl')).toContainText('No llegó: ');
    await siguiente(cmPage, 'salud');
    await expect(pan(cmPage, 'salud', 2).locator('.cax-drow input[type=checkbox]')).toHaveCount(1);
  });

  test('fase enero con las mismas metas: «No conseguida» y el paso 2 propone arrastrar con casillas a la derecha; el medidor y el reactor existen', async ({ cmPage }) => {
    await sembrar(cmPage, { hoy: ENE, metas: METAS_C(), sesiones: 196, tab: 'finanzas' });
    await conSuperavit(cmPage, 4800000);
    await expect(pan(cmPage, 'finanzas', 1).locator('.cax-ms-l .cax-no')).toContainText('No conseguida');
    await expect(card(cmPage, 'finanzas')).not.toContainText('En curso');
    await expect(card(cmPage, 'finanzas').locator('.cax-cie-fase')).toContainText('Enero');
    await expect(card(cmPage, 'finanzas').locator('canvas')).toHaveCount(1);
    await siguiente(cmPage, 'finanzas');
    await expect(pan(cmPage, 'finanzas', 2).locator('.cax-drow input[type=checkbox]')).toHaveCount(1);
    await expect(pan(cmPage, 'finanzas', 2)).not.toContainText('Se habilita el 1/1');
    await expect(pan(cmPage, 'finanzas', 2).locator('input[data-monto]')).toHaveValue('5');   // lo hecho ($4,8 M) redondeado hacia arriba al próximo número limpio, sin pasar el objetivo
  });

  test('fase diciembre: «Confirmar N metas» crea solo las sugerencias tildadas (nada arrastrado); el cierre de esa sección queda marcado como de diciembre', async ({ cmPage }) => {
    await sembrar(cmPage, { hoy: DIC, metas: METAS_C(), sesiones: 196, tab: 'salud' });
    await paso(cmPage, 'salud', 3);
    const n = await card(cmPage, 'salud').locator('.cax-sug input:checked').count();
    expect(n).toBeGreaterThan(0);
    await expect(confirmar(cmPage, 'salud')).toHaveText('Confirmar ' + n + (n === 1 ? ' meta' : ' metas'));
    await confirmar(cmPage, 'salud').click();
    const r = await cmPage.evaluate(() => ({ y1: S.annualGoals['2027'], c: S.annualClosings['2026'].secciones.salud }));
    expect(r.y1).toHaveLength(n);
    expect(r.y1.every(g => !g.fromId && g.sugKey)).toBe(true);
    expect(r.c.confirmadoAt).toBeTruthy(); expect(r.c.fase).toBe('dic');
    await expect(card(cmPage, 'salud')).toContainText('Listo: creaste ' + n);
  });

  test('continuidad dic → ene (por sección): confirmar en diciembre y el 1/1 la card vuelve UNA vez con el balance final y el arrastre; lo ya creado no se repite; confirmar en enero la cierra', async ({ cmPage }) => {
    await sembrar(cmPage, { hoy: DIC, metas: METAS_C(), sesiones: 196, tab: 'salud' });
    await paso(cmPage, 'salud', 3);
    await confirmar(cmPage, 'salud').click();
    const creadasDic = await cmPage.evaluate(() => S.annualGoals['2027'].map(g => g.sugKey));
    await expect(card(cmPage, 'salud')).toContainText('Listo: creaste');
    await cmPage.clock.setFixedTime(ENE); await refrescar(cmPage);
    await expect(card(cmPage, 'salud')).toBeVisible();
    await expect(card(cmPage, 'salud')).not.toContainText('Listo: creaste');
    await expect(pan(cmPage, 'salud', 1).locator('.cax-ms-l .cax-no')).toBeVisible();
    await expect(card(cmPage, 'salud').locator('.cax-pn')).toHaveText('paso 1 de 3');
    await siguiente(cmPage, 'salud');
    await expect(pan(cmPage, 'salud', 2).locator('.cax-drow input[type=checkbox]')).toHaveCount(1);
    await siguiente(cmPage, 'salud');
    for (const k of creadasDic) await expect(card(cmPage, 'salud').locator('.cax-sug[data-sug="' + k + '"]')).toHaveCount(0);
    await expect(confirmar(cmPage, 'salud')).toHaveText('Confirmar 1 meta');
    await confirmar(cmPage, 'salud').click();
    const r = await cmPage.evaluate(() => ({ y1: S.annualGoals['2027'].map(g => ({ f: g.fromId, k: g.sugKey })), c: S.annualClosings['2026'].secciones.salud }));
    expect(r.y1.filter(g => g.f).map(g => g.f)).toEqual(['s1']);
    expect(r.y1).toHaveLength(creadasDic.length + 1);
    expect(r.c.fase).toBe('ene'); expect(r.c.creadas).toBe(creadasDic.length + 1);
    await expect(card(cmPage, 'salud')).toContainText('Listo: creaste ' + (creadasDic.length + 1));
    // un confirmar de enero cierra todo: re-render lo sigue mostrando como hecho, y «Listo» lo saca
    await refrescar(cmPage);
    await expect(card(cmPage, 'salud')).toContainText('Listo: creaste');
    await card(cmPage, 'salud').locator('.cax-btn', { hasText: 'Listo' }).click();
    await expect(card(cmPage, 'salud')).toHaveCount(0);
  });

  test('deshacer el confirmar de enero vuelve al estado de diciembre (la card sigue con el arrastre)', async ({ cmPage }) => {
    await sembrar(cmPage, { hoy: DIC, metas: METAS_C(), sesiones: 196, tab: 'salud' });
    await paso(cmPage, 'salud', 3);
    await confirmar(cmPage, 'salud').click();
    const dicAt = await cmPage.evaluate(() => S.annualClosings['2026'].secciones.salud.confirmadoAt);
    await cmPage.clock.setFixedTime(ENE); await refrescar(cmPage);
    await paso(cmPage, 'salud', 3);
    await confirmar(cmPage, 'salud').click();
    await expect(card(cmPage, 'salud')).toContainText('Listo: creaste');
    await cmPage.evaluate(() => CMUndo.deshacerUltimo());
    expect(await cmPage.evaluate(() => ({ f: S.annualClosings['2026'].secciones.salud.fase, at: S.annualClosings['2026'].secciones.salud.confirmadoAt }))).toEqual({ f: 'dic', at: dicAt });
    await expect(card(cmPage, 'salud')).not.toContainText('Listo: creaste');
    await paso(cmPage, 'salud', 2);   // vuelve en el paso al que habías llegado
    await expect(pan(cmPage, 'salud', 2).locator('.cax-drow input[type=checkbox]')).toHaveCount(1);
  });

  test('continuidad: descartar (✕) en diciembre no tapa el arrastre de enero; un descartar o confirmar en enero cierra todo', async ({ cmPage }) => {
    await sembrar(cmPage, { hoy: DIC, metas: METAS_C(), sesiones: 196, tab: 'salud' });
    await card(cmPage, 'salud').locator('.cax-cie-x').click();
    await expect(card(cmPage, 'salud')).toHaveCount(0);
    expect(await cmPage.evaluate(() => S.annualClosings['2026'].secciones.salud)).toMatchObject({ descartado: true, fase: 'dic' });
    await cmPage.clock.setFixedTime(ENE); await refrescar(cmPage);
    await expect(card(cmPage, 'salud')).toBeVisible();
    await siguiente(cmPage, 'salud');
    await expect(pan(cmPage, 'salud', 2).locator('.cax-drow input[type=checkbox]')).toHaveCount(1);
    // confirmar en enero después de descartar en diciembre: muestra el «listo» (el descarte de diciembre no lo esconde)
    await siguiente(cmPage, 'salud');
    await confirmar(cmPage, 'salud').click();
    await expect(card(cmPage, 'salud')).toContainText('Listo: creaste');
    expect(await cmPage.evaluate(() => S.annualGoals['2027'].filter(g => g.fromId).length)).toBe(1);
    await card(cmPage, 'salud').locator('.cax-btn', { hasText: 'Listo' }).click();
    await expect(card(cmPage, 'salud')).toHaveCount(0);
    // y descartar en enero (tras descartar en diciembre) lo cierra de verdad
    await sembrar(cmPage, { hoy: DIC, metas: METAS_C(), sesiones: 196, tab: 'salud' });
    await card(cmPage, 'salud').locator('.cax-cie-x').click();
    await cmPage.clock.setFixedTime(ENE); await refrescar(cmPage);
    await card(cmPage, 'salud').locator('.cax-cie-x').click();
    await expect(card(cmPage, 'salud')).toHaveCount(0);
    await refrescar(cmPage);
    await expect(card(cmPage, 'salud')).toHaveCount(0);
  });
});
