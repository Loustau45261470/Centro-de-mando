// S2 (21/12): aviso de espacio al 60 %, medición mensual del tamaño del documento (S._espacioHist), proyección en «Diagnóstico»
// y conteo de datos (_dataMetric) que incluye los hábitos archivados. Datos INVENTADOS; solo tamaños, nunca contenido.
'use strict';
const { test, expect, waitForBoot, completeLoginOverlay } = require('./support/fixtures');

const LIMITE = 1048576;
// medirEscrito() mide lo ESCRITO con _estadoZ (gzip+base64): se simula devolviendo un texto de largo fijo = pct del límite.
const simularPct = (page, pct) => page.evaluate((p) => { window._estadoZ = async () => 'x'.repeat(Math.round(p * 1048576)); }, pct);
const mesActual = (page) => page.evaluate(() => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); });

test.describe('Espacio: aviso, medición mensual y proyección', () => {
  test('aviso al 60 %: con lo escrito al 61 % aparece el cartel; al 59 % no (y se retira)', async ({ cmPage: page, consoleErrors }) => {
    expect(await page.evaluate(() => CMArchivo.AVISO)).toBe(0.6);
    await simularPct(page, 0.61);
    expect(await page.evaluate(async () => (await CMArchivo.medirEscrito()).pct)).toBeCloseTo(0.61, 3);
    await page.evaluate(() => CMArchivo.revisarUmbral());
    const b = page.locator('#archivo-banner.abierto');
    await expect(b).toBeVisible();
    await expect(b).toContainText('61%');
    await expect(b).toContainText('siguen guardados');
    await expect(b).not.toContainText('Archivar');
    await expect(b.locator('button')).toHaveCount(1);

    await simularPct(page, 0.59);
    expect(await page.evaluate(async () => (await CMArchivo.medirEscrito()).pct)).toBeCloseTo(0.59, 3);
    await page.evaluate(() => CMArchivo.revisarUmbral());
    await expect(page.locator('#archivo-banner.abierto')).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
  });

  test('el punto del mes se agrega una sola vez, también tras recargar; solo guarda tamaños y nombres de claves', async ({ cmPage: page, consoleErrors }) => {
    const mes = await mesActual(page);
    const r1 = await page.evaluate(async () => {
      S._espacioHist = [];
      const a = await CMArchivo.medirMes();
      const b = await CMArchivo.medirMes();
      return { a, b, hist: JSON.parse(JSON.stringify(S._espacioHist)) };
    });
    expect(r1.a).toBe(true);
    expect(r1.b).toBe(false);
    expect(r1.hist).toHaveLength(1);
    const p = r1.hist[0];
    expect(p.m).toBe(mes);
    expect(typeof p.z).toBe('number'); expect(typeof p.crudo).toBe('number');
    expect(Object.keys(p).sort()).toEqual(['crudo', 'm', 'top', 'z']);
    const claves = Object.keys(p.top);
    expect(claves.length).toBeGreaterThan(0); expect(claves.length).toBeLessThanOrEqual(8);
    claves.forEach((k) => expect(typeof p.top[k]).toBe('number'));   // solo bytes por clave, ningún contenido

    // recarga: se marca el punto con un valor centinela y se verifica que no se agrega ni se reemplaza otro
    await page.evaluate(() => { S._espacioHist[0].z = 123; saveState(); });
    await expect.poll(() => page.evaluate(() => localStorage.getItem('lifedash_v2') || ''), { timeout: 8000 }).toContain('"_espacioHist"');
    await page.reload();
    await waitForBoot(page);
    await completeLoginOverlay(page);
    const r2 = await page.evaluate(async (m) => {
      const antes = (S._espacioHist || []).filter((x) => x.m === m).map((x) => x.z);
      const again = await CMArchivo.medirMes();
      return { antes, again, despues: (S._espacioHist || []).filter((x) => x.m === m).map((x) => x.z) };
    }, mes);
    expect(r2.antes, 'el punto sobrevivió a la recarga').toEqual([123]);
    expect(r2.again).toBe(false);
    expect(r2.despues).toEqual([123]);
    expect(consoleErrors).toEqual([]);
  });

  test('máximo 36 puntos: el más viejo sale', async ({ cmPage: page }) => {
    const mes = await mesActual(page);
    const r = await page.evaluate(async () => {
      const pts = [];
      for (let i = 0; i < 36; i++) { const y = 2023 + Math.floor(i / 12), m = (i % 12) + 1; pts.push({ m: y + '-' + String(m).padStart(2, '0'), z: 1000 + i, crudo: 2000, top: {} }); }
      S._espacioHist = pts;
      const ok = await CMArchivo.medirMes();
      return { ok, n: S._espacioHist.length, primero: S._espacioHist[0].m, ultimo: S._espacioHist[S._espacioHist.length - 1].m };
    });
    expect(r.ok).toBe(true);
    expect(r.n).toBe(36);
    expect(r.primero).toBe('2023-02');
    expect(r.ultimo).toBe(mes);
  });

  test('proyeccion(): 3 puntos de crecimiento lineal dan el ritmo y los meses esperados; con menos de 2 puntos, null', async ({ cmPage: page }) => {
    const r = await page.evaluate(() => {
      S._espacioHist = [];
      const vacio = CMArchivo.proyeccion();
      S._espacioHist = [{ m: '2026-10', z: 400000, crudo: 1, top: {} }];
      const uno = CMArchivo.proyeccion();
      S._espacioHist = [
        { m: '2026-08', z: 300000, crudo: 1, top: {} },
        { m: '2026-09', z: 350000, crudo: 1, top: {} },
        { m: '2026-10', z: 400000, crudo: 1, top: {} },
      ];
      const lineal = CMArchivo.proyeccion();
      S._espacioHist = [{ m: '2026-09', z: 400000, crudo: 1, top: {} }, { m: '2026-10', z: 400000, crudo: 1, top: {} }];
      const plano = CMArchivo.proyeccion();
      S._espacioHist = [{ m: '2026-10', z: 700000, crudo: 1, top: {} }, { m: '2026-12', z: 800000, crudo: 1, top: {} }];   // ya pasó el 60 %
      const pasado = CMArchivo.proyeccion();
      return { vacio, uno, lineal, plano, pasado };
    });
    expect(r.vacio).toBeNull();
    expect(r.uno).toBeNull();
    expect(r.lineal.ritmoMes).toBe(50000);
    expect(r.lineal.mesesAl60).toBeCloseTo((0.6 * LIMITE - 400000) / 50000, 1);   // 4,6
    expect(r.lineal.mesesAlTope).toBe(10);                                          // (900000 - 400000) / 50000
    expect(r.plano.ritmoMes).toBe(0);
    expect(r.plano.mesesAl60).toBeNull();
    expect(r.plano.mesesAlTope).toBeNull();
    expect(r.pasado.ritmoMes).toBe(50000);
    expect(r.pasado.mesesAl60).toBe(0);
    expect(r.pasado.mesesAlTope).toBe(2);
  });

  test('«Diagnóstico»: una línea simple con el %, el ritmo y los meses al tope; sin puntos suficientes lo dice', async ({ cmPage: page, consoleErrors }) => {
    await simularPct(page, 0.4);
    await page.evaluate(() => { S._espacioHist = []; CMSyncDiag.open(); });
    const linea = page.locator('#sdiag-overlay .sdiag-espacio');
    await expect(linea).toContainText('40 %');
    await expect(linea).toContainText('sin datos suficientes todavía');

    await page.evaluate(() => {
      S._espacioHist = [{ m: '2026-08', z: 300000, crudo: 1, top: {} }, { m: '2026-09', z: 350000, crudo: 1, top: {} }, { m: '2026-10', z: 400000, crudo: 1, top: {} }];
      CMSyncDiag.close(); CMSyncDiag.open();
    });
    await expect(linea).toHaveText('40 % · crece ~49 KB/mes · tope en ~10 meses');
    await expect(page.locator('#sdiag-overlay .sdiag-resumen dt', { hasText: 'Espacio en la nube' })).toHaveCount(1);
    expect(consoleErrors).toEqual([]);
  });
});

test.describe('Conteo de datos con hábitos archivados', () => {
  test('_dataMetric y _dgCount no cambian al archivar un hábito (los días archivados se siguen contando)', async ({ cmPage: page }) => {
    const r = await page.evaluate(() => {
      S.habitosArchivados = { vida: [], finanzas: [], salud: [], conocimiento: [], ia: [] };
      S.habitTrackers = {
        vida: [
          { id: 'ha', name: 'Meditar', emoji: '🧘', days: { '2026-12-10': 'done', '2026-12-11': 'done', '2026-12-12': 'partial' } },
          { id: 'hb', name: 'Leer', emoji: '📖', days: { '2026-12-14': 'done', '2026-12-15': 'done', '2026-12-16': 'done', '2026-12-18': 'missed' } },
        ],
        finanzas: [], salud: [], conocimiento: [], ia: [],
      };
      const antes = _dataMetric(S), cntAntes = _dgCount('habitTrackers', S.habitTrackers);
      const ok = habitArchivar('vida', 'hb');
      return {
        ok, antes, despues: _dataMetric(S),
        enTrackers: _dgCount('habitTrackers', S.habitTrackers), enArchivados: _dgCount('habitosArchivados', S.habitosArchivados), cntAntes,
        sinClave: _dataMetric({ habitTrackers: S.habitTrackers }),   // un estado viejo sin habitosArchivados sigue contando
        nulo: _dgCount('habitosArchivados', undefined),
      };
    });
    expect(r.ok).toBe(true);
    expect(r.antes).toBeGreaterThanOrEqual(7);
    expect(r.despues).toBe(r.antes);
    expect(r.cntAntes).toBe(7);
    expect(r.enTrackers).toBe(3);
    expect(r.enArchivados).toBe(4);
    expect(r.sinClave).toBe(3);
    expect(r.nulo).toBe(0);
  });

  test('al arrancar la medición del mes NO cambia S sola: queda en espera y entra con el próximo guardado', async ({ cmPage: page, consoleErrors }) => {
    const m = await mesActual(page);
    const t0 = await page.evaluate(() => JSON.stringify(S));
    // la medición del arranque corre ~2,5-3,5 s después de que el estado está listo: se espera a que haya corrido
    await page.waitForTimeout(6000);
    const r = await page.evaluate((mes) => ({ punto: (S._espacioHist || []).some(x => x.m === mes) }), m);
    expect(await page.evaluate((a) => JSON.stringify(S) === a, t0), 'S no cambió sola tras arrancar').toBe(true);
    expect(r.punto, 'el punto del mes todavía no está en S').toBe(false);
    await page.evaluate(() => { S.notas = [...(S.notas || []), { id: 'n-esp', categoria: 'x', titulo: 'x', texto: 'x', fecha: '2026-12-21' }]; saveState(); });
    await expect.poll(() => page.evaluate((mes) => (S._espacioHist || []).filter(x => x.m === mes).length, m), { timeout: 8000 }).toBe(1);
    await expect.poll(() => page.evaluate(() => localStorage.getItem('lifedash_v2') || ''), { timeout: 8000 }).toContain('"_espacioHist"');
    expect(consoleErrors).toEqual([]);
  });
});
