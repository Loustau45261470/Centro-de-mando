// Cierre del año y arranque del siguiente (M4 de la maqueta de metas anuales): card «✦ Cierre YYYY → YYYY+1» en Vida, arriba de la Brújula,
// solo del 15/12 al 15/1. Datos de ejemplo = los de la maqueta (8 materias 8/8, Entrenar 200 veces 184, Superávit $5 M con $5,1 M, 7:00 el 80% con 76%).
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
async function sembrar(page, { hoy = D(2027, 1, 2), metas = METAS(), datos = true, libros = 17, sesiones = 184, y1 = [], cierre } = {}) {
  await page.clock.setFixedTime(hoy);
  await page.addStyleTag({ content: '*,*::before,*::after{transition:none!important;animation:none!important}' });
  await page.evaluate(({ metas, datos, libros, sesiones, y1, cierre, noches }) => {
    _cieDraft = null;   // el arranque con el reloj real (dentro de la ventana) pudo armar un borrador vacío antes de sembrar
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
  await page.evaluate(() => switchTab('vida', document.querySelector('.nav-btn[data-tab="vida"]')));
  await page.evaluate(() => renderQuarterlyObjectives());
}
const card = (page) => page.locator('#cierre-anual');
const refrescar = (page) => page.evaluate(() => renderQuarterlyObjectives());

test.describe('cierre del año', () => {
  test('aparece solo del 15/12 al 15/1 (inclusive), cerrando el año correcto; fuera de la ventana no existe en el DOM', async ({ cmPage, consoleErrors }) => {
    await sembrar(cmPage, { hoy: D(2026, 12, 14) });
    await expect(card(cmPage)).toHaveCount(0);
    const casos = [[D(2026, 12, 15), '2026 → 2027'], [D(2026, 12, 31), '2026 → 2027'], [D(2027, 1, 1), '2026 → 2027'], [D(2027, 1, 15), '2026 → 2027']];
    for (const [fecha, txt] of casos) {
      await cmPage.clock.setFixedTime(fecha); await refrescar(cmPage);
      await expect(card(cmPage)).toBeVisible();
      await expect(card(cmPage).locator('.brj-ttl')).toContainText('✦ Cierre ' + txt);
    }
    await cmPage.clock.setFixedTime(D(2027, 1, 16)); await refrescar(cmPage);
    await expect(card(cmPage)).toHaveCount(0);
    await cmPage.clock.setFixedTime(D(2026, 12, 14)); await refrescar(cmPage);
    await expect(card(cmPage)).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
  });

  test('queda arriba de la Brújula, en Vida', async ({ cmPage }) => {
    await sembrar(cmPage);
    const orden = await cmPage.evaluate(() => document.getElementById('cierre-anual').nextElementSibling.id);
    expect(orden).toBe('brujula-anual');
    await expect(card(cmPage).locator('.brj-ttl em')).toHaveText('paso 1 de 3');
  });

  test('paso 1 · balance: una línea por meta con el número final; logradas en verde con ✓, no logradas en rojo con lo alcanzado', async ({ cmPage }) => {
    await sembrar(cmPage);
    const lns = card(cmPage).locator('.cie-stp').nth(0).locator('.cie-ln');
    await expect(lns).toHaveCount(4);
    await expect(lns.nth(0)).toContainText('8 materias'); await expect(lns.nth(0).locator('em')).toHaveText('8 / 8 ✓'); await expect(lns.nth(0).locator('em')).toHaveClass(/ok/);
    await expect(lns.nth(1)).toContainText('Entrenar 200 veces'); await expect(lns.nth(1).locator('em')).toHaveText('184'); await expect(lns.nth(1).locator('em')).toHaveClass(/no/);
    await expect(lns.nth(2).locator('em')).toHaveText('$5,1 M ✓'); await expect(lns.nth(2).locator('em')).toHaveClass(/ok/);
    await expect(lns.nth(3).locator('em')).toHaveText('76%'); await expect(lns.nth(3).locator('em')).toHaveClass(/no/);
  });

  test('sin metas del año: lo dice y no inventa nada; el indicador va directo al paso 3', async ({ cmPage }) => {
    await sembrar(cmPage, { metas: [], datos: false });
    await expect(card(cmPage).locator('.cie-stp').nth(0)).toContainText('No cargaste metas para 2026');
    await expect(card(cmPage).locator('.brj-ttl em')).toHaveText('paso 3 de 3');
    await expect(card(cmPage).locator('.cie-sug')).toHaveCount(0);
    await expect(card(cmPage).locator('.cie-btn')).toBeDisabled();
  });

  test('paso 2 · arrastrar: las no logradas con objetivo sugerido con datos reales (200 → 190, 80% → 80%) y se pueden quitar', async ({ cmPage }) => {
    await sembrar(cmPage);
    const lns = card(cmPage).locator('.cie-stp').nth(1).locator('.cie-ln');
    await expect(lns).toHaveCount(2);
    await expect(lns.nth(0)).toContainText('Entrenar 200 veces'); await expect(lns.nth(0).locator('em')).toContainText('200 →');
    await expect(lns.nth(0).locator('input.cie-in')).toHaveValue('190');
    await expect(lns.nth(1).locator('input.cie-in')).toHaveValue('80');
    await expect(lns.nth(1).locator('em')).toContainText('80% →');
    await expect(card(cmPage).locator('.cie-stp').nth(1)).toContainText('Las lograste: quedan en el historial del año.');
    await lns.nth(1).locator('input.cie-cb').uncheck();
    await expect(card(cmPage).locator('.cie-stp').nth(1).locator('.cie-ln').nth(1)).toHaveClass(/off/);
    await expect(card(cmPage).locator('.cie-btn')).toHaveText('Confirmar 4 metas');
  });

  test('paso 3 · sugerencias con el dato real de cada una; el botón cuenta arrastradas + elegidas (5 con los datos de la maqueta)', async ({ cmPage }) => {
    await sembrar(cmPage);
    const sugs = card(cmPage).locator('.cie-sug');
    await expect(sugs).toHaveCount(3);
    await expect(sugs.nth(0)).toContainText('Recibirme: 8 materias'); await expect(sugs.nth(0)).toContainText('Llevás 7 por año en promedio');
    await expect(sugs.nth(1)).toContainText('Leer 20 libros'); await expect(sugs.nth(1)).toContainText('En 2026 leíste 17');
    await expect(sugs.nth(2)).toContainText('Superávit $6 M'); await expect(sugs.nth(2)).toContainText('Tu superávit de 2026 fue $5,1 M');
    await expect(card(cmPage).locator('.cie-btn')).toHaveText('Confirmar 5 metas');
  });

  test('sugerencias solo con datos: sin libros ni estudio no sugiere libros ni horas; con sesiones sin meta de gym sugiere «entrenaste N veces → ¿M?»', async ({ cmPage }) => {
    await sembrar(cmPage, { metas: [], libros: 0, sesiones: 171 });
    const sugs = card(cmPage).locator('.cie-sug');
    await expect(sugs.filter({ hasText: 'Leer' })).toHaveCount(0);
    await expect(sugs.filter({ hasText: 'Estudiar' })).toHaveCount(0);
    await expect(sugs.filter({ hasText: 'Entrenar 190 veces' })).toContainText('Entrenaste 171 veces → ¿190?');
    // sin ningún dato: ninguna sugerencia
    await sembrar(cmPage, { metas: [], datos: false });
    await expect(card(cmPage).locator('.cie-sug')).toHaveCount(0);
    await expect(card(cmPage)).toContainText('No hay datos de 2026 para sugerir metas.');
  });

  test('nada se crea sin confirmar; confirmar crea en el año nuevo con el número editado, el texto actualizado y fromId', async ({ cmPage, consoleErrors }) => {
    await sembrar(cmPage);
    const entrenar = card(cmPage).locator('.cie-stp').nth(1).locator('.cie-ln').nth(0).locator('input.cie-in');
    await entrenar.fill('185');
    await card(cmPage).locator('.cie-sug').nth(1).locator('input.cie-cb').uncheck();   // sin libros
    expect(await cmPage.evaluate(() => (S.annualGoals['2027'] || []).length)).toBe(0);
    await card(cmPage).locator('.cie-btn').click();
    const r = await cmPage.evaluate(() => ({ y1: S.annualGoals['2027'], c: S.annualClosings['2026'], y0: S.annualGoals['2026'].length }));
    expect(r.y0).toBe(4);   // el año cerrado queda intacto (historial)
    expect(r.y1.map(g => g.text)).toEqual(['Entrenar 185 veces', '7:00 el 80%', 'Recibirme: 8 materias', 'Superávit $6 M']);
    const e = r.y1[0];
    expect(e).toMatchObject({ area: 'salud', done: false, milestones: [], fromId: 'g2', link: { type: 'gym', metric: 'sesiones', target: 185 } });
    expect(e.id).toBeTruthy(); expect(e.id).not.toBe('g2');
    expect(r.y1[1]).toMatchObject({ fromId: 'g4', link: { type: 'sleep', metric: 'wake_in', target: 80 } });
    expect(r.y1[2]).toMatchObject({ area: 'conocimiento', link: { type: 'law', modo: 'aprobadas', target: 8 } }); expect(r.y1[2].fromId).toBeUndefined();
    expect(r.c).toMatchObject({ paso: 3, creadas: 4 }); expect(r.c.confirmadoAt).toBeTruthy();
    await expect(card(cmPage)).toContainText('Listo: creaste 4 metas para 2027.');
    expect(consoleErrors).toEqual([]);
  });

  test('deshacer saca las metas creadas y devuelve el ritual al estado de antes', async ({ cmPage }) => {
    await sembrar(cmPage);
    await card(cmPage).locator('.cie-btn').click();
    expect(await cmPage.evaluate(() => S.annualGoals['2027'].length)).toBe(5);
    await cmPage.evaluate(() => CMUndo.deshacerUltimo());
    expect(await cmPage.evaluate(() => ({ n: S.annualGoals['2027'].length, c: !!S.annualClosings['2026'].confirmadoAt }))).toEqual({ n: 0, c: false });
    await expect(card(cmPage).locator('.cie-btn')).toHaveText('Confirmar 5 metas');
  });

  test('tope de 5 por año (contando las que ya hay): se pasa → botón deshabilitado con el motivo; sacando alguna se puede confirmar', async ({ cmPage }) => {
    const ya = ['a', 'b', 'c'].map((x) => meta('y' + x, 'Ya cargada ' + x, 'vida'));
    await sembrar(cmPage, { y1: ya });
    const btn = card(cmPage).locator('.cie-btn');
    // el borrador arranca respetando el cupo (5 − 3 = 2): las 2 arrastradas entran y las sugerencias quedan sin tildar
    await expect(btn).toHaveText('Confirmar 2 metas'); await expect(btn).toBeEnabled();
    await expect(card(cmPage).locator('.cie-sug input.cie-cb:checked')).toHaveCount(0);
    await card(cmPage).locator('.cie-sug').nth(0).locator('input.cie-cb').check();
    await expect(card(cmPage).locator('.cie-aviso')).toHaveText('Son 3 y el máximo es 5 por año (ya tenés 3 en 2027). Sacá 1.');
    await expect(btn).toBeDisabled();
    await card(cmPage).locator('.cie-stp').nth(1).locator('.cie-ln').nth(1).locator('input.cie-cb').uncheck();
    await expect(card(cmPage).locator('.cie-aviso')).toHaveCount(0);
    await expect(btn).toBeEnabled();
    await btn.click();
    expect(await cmPage.evaluate(() => S.annualGoals['2027'].length)).toBe(5);
  });

  test('descartar (✕) desaparece y no vuelve en ese ciclo, tampoco tras recargar', async ({ cmPage }) => {
    await sembrar(cmPage);
    await card(cmPage).locator('.cie-x').click();
    await expect(card(cmPage)).toHaveCount(0);
    expect(await cmPage.evaluate(() => S.annualClosings['2026'].descartado)).toBe(true);
    await cmPage.clock.setFixedTime(D(2027, 1, 2));
    await cmPage.reload(); await waitForBoot(cmPage); await completeLoginOverlay(cmPage);
    await cmPage.evaluate(() => switchTab('vida', document.querySelector('.nav-btn[data-tab="vida"]')));
    await cmPage.evaluate(() => renderQuarterlyObjectives());
    expect(await cmPage.evaluate(() => S.annualClosings['2026'].descartado)).toBe(true);
    await expect(card(cmPage)).toHaveCount(0);
  });

  test('el indicador de paso persiste tras recargar', async ({ cmPage }) => {
    await sembrar(cmPage);
    await card(cmPage).locator('.cie-sug').nth(0).locator('input.cie-cb').uncheck();
    await expect(card(cmPage).locator('.brj-ttl em')).toHaveText('paso 3 de 3');
    await cmPage.clock.setFixedTime(D(2027, 1, 2));
    await cmPage.reload(); await waitForBoot(cmPage); await completeLoginOverlay(cmPage);
    expect(await cmPage.evaluate(() => S.annualClosings['2026'].paso)).toBe(3);
  });

  test('el texto de las metas se escapa (no se ejecuta HTML)', async ({ cmPage }) => {
    const xss = '<img src=x onerror="window.__xss=1">Meta';
    await sembrar(cmPage, { metas: [meta('x1', xss, 'vida', { link: { type: 'gym', metric: 'sesiones', target: 200 } })] });
    await expect(card(cmPage).locator('img')).toHaveCount(0);
    await expect(card(cmPage).locator('.cie-stp').nth(0)).toContainText('<img src=x');
    expect(await cmPage.evaluate(() => window.__xss)).toBeUndefined();
  });

  test('sin scroll horizontal con la card abierta', async ({ cmPage }) => {
    await sembrar(cmPage);
    await expect(card(cmPage)).toBeVisible();
    expect(await sinScrollH(cmPage)).toBe(true);
    const caja = await card(cmPage).boundingBox();
    expect(caja.x + caja.width).toBeLessThanOrEqual((await cmPage.viewportSize()).width + 1);
  });

  test('la Revisión semanal ofrece el acceso durante la ventana y lleva a la card', async ({ cmPage }) => {
    await sembrar(cmPage, { hoy: D(2026, 12, 15) });
    await cmPage.evaluate(() => abrirRevisionSemanalVista());
    const b = cmPage.locator('#ov-revision-semana [data-a="cierre-anual"]:visible').first();
    await expect(b).toContainText('Cerrar el año 2026 y armar el 2027');
    await b.click();
    await expect(cmPage.locator('#ov-revision-semana')).not.toHaveClass(/show/);
    await expect(card(cmPage)).toBeVisible();
    // fuera de la ventana no hay acceso
    await cmPage.clock.setFixedTime(D(2026, 12, 1));
    await cmPage.evaluate(() => abrirRevisionSemanalVista());
    await expect(cmPage.locator('#ov-revision-semana [data-a="cierre-anual"]')).toHaveCount(0);
  });

  // ── FASE DICIEMBRE (15/12–31/12: el año NO terminó) vs FASE ENERO (1/1–15/1: balance final) ──
  const DIC = D(2026, 12, 15), ENE = D(2027, 1, 2);
  const METAS_98 = () => [
    meta('g2', 'Entrenar 200 veces', 'salud', { link: { type: 'gym', metric: 'sesiones', target: 200 } }),
    meta('g3', 'Superávit $5 M', 'finanzas', { link: { type: 'finance', metric: 'superavit', target: 5000000 } }),
  ];
  const col = (page, n) => card(page).locator('.cie-stp').nth(n);
  const conSuperavit = (page, monto) => page.evaluate((m) => { S.transactions[0].amount = m; renderQuarterlyObjectives(); }, monto);

  test('fase diciembre: lo que no llegó es «En curso · NN%» con lo que falta (clase neutra, no la roja); la columna 2 no propone nada', async ({ cmPage, consoleErrors }) => {
    await sembrar(cmPage, { hoy: DIC, metas: METAS_98(), sesiones: 196 });
    await conSuperavit(cmPage, 4800000);
    const lns = col(cmPage, 0).locator('.cie-ln');
    await expect(lns).toHaveCount(2);
    await expect(lns.nth(0).locator('em')).toHaveText('En curso · 98%'); await expect(lns.nth(0).locator('em')).toHaveClass(/curso/); await expect(lns.nth(0).locator('em')).not.toHaveClass(/\bno\b/);
    await expect(lns.nth(0).locator('.cie-falla')).toHaveText('faltan 4 sesiones');
    await expect(lns.nth(1).locator('em')).toHaveText('En curso · 96%');
    await expect(lns.nth(1).locator('.cie-falla')).toHaveText('te faltan $200 k');
    await expect(col(cmPage, 0)).not.toContainText('No conseguida');
    await expect(col(cmPage, 1).locator('input')).toHaveCount(0);
    await expect(col(cmPage, 1).locator('.cie-ln')).toHaveCount(0);
    await expect(col(cmPage, 1)).toContainText('Lo que no llegue al 31/12 lo vas a poder pasar a 2027 desde el 1/1.');
    expect(consoleErrors).toEqual([]);
  });

  test('fase diciembre, varias mediciones: «En curso · NN%» y «Falta: …» (no «No llegó»); en enero el mismo dato es «No conseguida · NN%» con «No llegó: …»', async ({ cmPage }) => {
    const multi = meta('m9', 'Año completo', 'salud', { links: [
      { id: 'k1', type: 'gym', metric: 'sesiones', target: 200 },
      { id: 'k2', type: 'finance', metric: 'superavit', target: 5000000 },
    ] });
    await sembrar(cmPage, { hoy: DIC, metas: [multi], sesiones: 196 });
    await expect(col(cmPage, 0).locator('.cie-ln em')).toHaveText('En curso · 99%');   // promedio: 98% (196/200) y 100% (superávit $5,1 M)
    await expect(col(cmPage, 0).locator('.cie-falla')).toContainText('Falta: ');
    await expect(col(cmPage, 0)).not.toContainText('No llegó'); await expect(col(cmPage, 0)).not.toContainText('No conseguida');
    await expect(col(cmPage, 1).locator('input')).toHaveCount(0);
    await cmPage.clock.setFixedTime(ENE); await refrescar(cmPage);
    await expect(col(cmPage, 0).locator('.cie-ln em')).toHaveText(/^No conseguida · /);
    await expect(col(cmPage, 0).locator('.cie-falla')).toContainText('No llegó: ');
    await expect(col(cmPage, 1).locator('input.cie-cb')).toHaveCount(1);
  });

  test('fase enero con las mismas metas: «No conseguida» (rojo) y la columna 2 propone arrastrar con casillas', async ({ cmPage }) => {
    await sembrar(cmPage, { hoy: ENE, metas: METAS_98(), sesiones: 196 });
    await conSuperavit(cmPage, 4800000);
    await expect(col(cmPage, 0).locator('.cie-ln em').nth(0)).toHaveClass(/\bno\b/);
    await expect(col(cmPage, 0)).not.toContainText('En curso');
    await expect(col(cmPage, 1).locator('input.cie-cb')).toHaveCount(2);
    await expect(col(cmPage, 1)).not.toContainText('desde el 1/1');
  });

  test('fase diciembre: «Confirmar N metas» crea solo las sugerencias tildadas (nada arrastrado); el cierre queda marcado como de diciembre', async ({ cmPage }) => {
    await sembrar(cmPage, { hoy: DIC, metas: METAS_98(), sesiones: 196 });
    await conSuperavit(cmPage, 4800000);
    const n = await card(cmPage).locator('.cie-sug input.cie-cb:checked').count();
    expect(n).toBeGreaterThan(0);
    await expect(card(cmPage).locator('.cie-btn')).toHaveText('Confirmar ' + n + (n === 1 ? ' meta' : ' metas'));
    await card(cmPage).locator('.cie-btn').click();
    const r = await cmPage.evaluate(() => ({ y1: S.annualGoals['2027'], c: S.annualClosings['2026'] }));
    expect(r.y1).toHaveLength(n);
    expect(r.y1.every(g => !g.fromId && g.sugKey)).toBe(true);
    expect(r.c.confirmadoAt).toBeTruthy(); expect(r.c.fase).toBe('dic');
    await expect(card(cmPage)).toContainText('Listo: creaste ' + n);
  });

  test('continuidad dic → ene: confirmar en diciembre y el 1/1 la card vuelve UNA vez con el balance final y el arrastre; las sugerencias ya creadas no se repiten; confirmar en enero la cierra', async ({ cmPage }) => {
    await sembrar(cmPage, { hoy: DIC, metas: METAS_98(), sesiones: 196 });
    await conSuperavit(cmPage, 4800000);
    await card(cmPage).locator('.cie-btn').click();
    const creadasDic = await cmPage.evaluate(() => S.annualGoals['2027'].map(g => g.sugKey));
    await expect(card(cmPage)).toContainText('Listo: creaste');
    await cmPage.clock.setFixedTime(ENE); await refrescar(cmPage);
    await expect(card(cmPage)).toBeVisible();
    await expect(card(cmPage)).not.toContainText('Listo: creaste');
    await expect(col(cmPage, 0).locator('.cie-ln em').nth(0)).toHaveClass(/\bno\b/);
    await expect(col(cmPage, 1).locator('input.cie-cb')).toHaveCount(2);
    await expect(card(cmPage).locator('.brj-ttl em')).toHaveText('paso 1 de 3');
    for (const k of creadasDic) await expect(card(cmPage).locator('.cie-sug[data-sug="' + k + '"]')).toHaveCount(0);
    await expect(card(cmPage).locator('.cie-btn')).toHaveText('Confirmar 2 metas');
    await card(cmPage).locator('.cie-btn').click();
    const r = await cmPage.evaluate(() => ({ y1: S.annualGoals['2027'].map(g => ({ t: g.text, f: g.fromId, k: g.sugKey })), c: S.annualClosings['2026'] }));
    expect(r.y1.filter(g => g.f).map(g => g.f).sort()).toEqual(['g2', 'g3']);
    expect(r.y1).toHaveLength(creadasDic.length + 2);
    expect(r.c.fase).toBe('ene'); expect(r.c.creadas).toBe(creadasDic.length + 2);
    await expect(card(cmPage)).toContainText('Listo: creaste ' + (creadasDic.length + 2));
    // un confirmar de enero cierra todo: re-render y recarga lo siguen mostrando como hecho, y ✕ lo saca
    await refrescar(cmPage);
    await expect(card(cmPage)).toContainText('Listo: creaste');
    await card(cmPage).locator('.cie-btn').click();
    await expect(card(cmPage)).toHaveCount(0);
  });

  test('deshacer el confirmar de enero vuelve al estado de diciembre (la card sigue con el arrastre)', async ({ cmPage }) => {
    await sembrar(cmPage, { hoy: DIC, metas: METAS_98(), sesiones: 196 });
    await conSuperavit(cmPage, 4800000);
    await card(cmPage).locator('.cie-btn').click();
    const dicAt = await cmPage.evaluate(() => S.annualClosings['2026'].confirmadoAt);
    await cmPage.clock.setFixedTime(ENE); await refrescar(cmPage);
    await card(cmPage).locator('.cie-btn').click();
    await expect(card(cmPage)).toContainText('Listo: creaste');
    await cmPage.evaluate(() => CMUndo.deshacerUltimo());
    expect(await cmPage.evaluate(() => ({ f: S.annualClosings['2026'].fase, at: S.annualClosings['2026'].confirmadoAt }))).toEqual({ f: 'dic', at: dicAt });
    await expect(card(cmPage)).not.toContainText('Listo: creaste');
    await expect(col(cmPage, 1).locator('input.cie-cb')).toHaveCount(2);
  });

  test('continuidad: descartar (✕) en diciembre no tapa el arrastre de enero; un descartar o confirmar en enero cierra todo', async ({ cmPage }) => {
    await sembrar(cmPage, { hoy: DIC, metas: METAS_98(), sesiones: 196 });
    await conSuperavit(cmPage, 4800000);
    await card(cmPage).locator('.cie-x').click();
    await expect(card(cmPage)).toHaveCount(0);
    expect(await cmPage.evaluate(() => S.annualClosings['2026'])).toMatchObject({ descartado: true, fase: 'dic' });
    await cmPage.clock.setFixedTime(ENE); await refrescar(cmPage);
    await expect(card(cmPage)).toBeVisible();
    await expect(col(cmPage, 1).locator('input.cie-cb')).toHaveCount(2);
    // confirmar en enero después de descartar en diciembre: muestra el «listo» (el descarte de diciembre no lo esconde)
    await card(cmPage).locator('.cie-btn').click();
    await expect(card(cmPage)).toContainText('Listo: creaste');
    expect(await cmPage.evaluate(() => S.annualGoals['2027'].filter(g => g.fromId).length)).toBe(2);
    await card(cmPage).locator('.cie-btn').click();
    await expect(card(cmPage)).toHaveCount(0);
    // y descartar en enero (tras descartar en diciembre) lo cierra de verdad
    await sembrar(cmPage, { hoy: DIC, metas: METAS_98(), sesiones: 196 });
    await conSuperavit(cmPage, 4800000);
    await card(cmPage).locator('.cie-x').click();
    await cmPage.clock.setFixedTime(ENE); await refrescar(cmPage);
    await card(cmPage).locator('.cie-x').click();
    await expect(card(cmPage)).toHaveCount(0);
    await refrescar(cmPage);
    await expect(card(cmPage)).toHaveCount(0);
  });

  test('estados viejos (sin «fase»): descartado:true o confirmado = cerrado también en enero', async ({ cmPage }) => {
    await sembrar(cmPage, { hoy: ENE, cierre: { '2026': { paso: 2, descartado: true } } });
    await expect(card(cmPage)).toHaveCount(0);
    await sembrar(cmPage, { hoy: ENE, cierre: { '2026': { paso: 3, confirmadoAt: '2027-01-02T12:00:00.000Z', creadas: 2 } } });
    await expect(card(cmPage)).toContainText('Listo: creaste 2 metas para 2027.');
  });
});
