// Caja negra (caja-negra.js): copias locales de recuperación en IndexedDB + «Enviar a Claude» por copia en el diagnóstico.
// Es solo respaldo: ningún test cambia lógica de sync; (e) comprueba que un IndexedDB roto no estorba al guardado normal.
'use strict';
const { test, expect } = require('./support/fixtures');

const MIN = 60 * 1000, HORA = 60 * MIN;

async function limpiar(page) {
  await page.evaluate(async () => { await CMCajaNegra.esperar(); await CMCajaNegra.vaciar(); CMCajaNegra._reset(); });
}

async function abrirPorPaleta(page) {
  await page.keyboard.press('Control+k');
  await page.fill('#cmdk-input', 'Diagnóstico de sincronización');
  await expect(page.locator('.cmdk-item .ci-lbl', { hasText: /^Diagnóstico de sincronización$/ })).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.locator('#sdiag-overlay.open')).toBeVisible();
}

test.describe('caja negra: copias locales de recuperación', () => {
  test('(a) un apply remoto deja una copia con el estado ANTERIOR (con lo que la nube no tenía)', async ({ cmPage, consoleErrors }) => {
    await limpiar(cmPage);
    const r = await cmPage.evaluate(async () => {
      S.notas = [...(S.notas || []), { id: 'n-caja-a', categoria: 'aprendizaje', titulo: 'Solo local', texto: 'no está en la nube', fecha: '2026-12-14' }];
      const nube = JSON.parse(JSON.stringify(_lastSyncedState));   // la nube no tiene la nota
      _applyRemoteState(JSON.stringify(nube), Date.now());
      const despues = (S.notas || []).some(n => n.id === 'n-caja-a');
      await CMCajaNegra.esperar();
      const l = await CMCajaNegra.listar();
      const m = l.find(x => x.motivo === 'remoto');
      return { despues, motivos: l.map(x => x.motivo), copia: m ? JSON.parse(await CMCajaNegra.texto(m.id)) : null };
    });
    expect(r.despues, 'el apply pisó la nota local').toBe(false);
    expect(r.motivos).toContain('remoto');
    expect(r.copia.notas.some(n => n.id === 'n-caja-a'), 'la copia es la de ANTES del apply').toBe(true);
    expect(consoleErrors).toEqual([]);
  });

  test('(b) la copia periódica respeta los 3 min y no se repite sin cambios', async ({ cmPage, consoleErrors }) => {
    await limpiar(cmPage);
    const cuenta = () => cmPage.evaluate(async () => { await CMCajaNegra.esperar(); return (await CMCajaNegra.listar()).filter(m => m.motivo === 'periodica').length; });
    const paso = (t, nota) => cmPage.evaluate(([ts, id]) => {
      CMCajaNegra._ahora = () => ts;
      if (id) S.notas = [...(S.notas || []), { id, categoria: 'aprendizaje', titulo: 't', texto: id, fecha: '2026-12-14' }];
      saveState();
    }, [t, nota]);
    const T0 = Date.now() + 10 * HORA;
    await paso(T0, 'n-caja-b1');
    expect(await cuenta(), 'primer cambio: copia').toBe(1);
    await paso(T0 + 1 * MIN, 'n-caja-b2');
    expect(await cuenta(), 'a 1 min: todavía no').toBe(1);
    await paso(T0 + 4 * MIN, null);
    expect(await cuenta(), 'a los 4 min con cambios pendientes: copia').toBe(2);
    await paso(T0 + 8 * MIN, null);
    expect(await cuenta(), 'sin cambios desde la última: no se repite').toBe(2);
    const ultima = await cmPage.evaluate(async () => { const l = await CMCajaNegra.listar(); return JSON.parse(await CMCajaNegra.texto(l[0].id)).notas.map(n => n.id); });
    expect(ultima).toEqual(expect.arrayContaining(['n-caja-b1', 'n-caja-b2']));
    expect(consoleErrors).toEqual([]);
  });

  test('(c) retención: con 90 copias quedan 80 (las de más de 72 h salen; las últimas 80 se conservan)', async ({ cmPage, consoleErrors }) => {
    test.setTimeout(120000);   // 90 escrituras reales en IndexedDB (~0,3 s cada una en el navegador de prueba)
    await limpiar(cmPage);
    const r = await cmPage.evaluate(async () => {
      const base = Date.now();
      for (let i = 0; i < 90; i++) {
        CMCajaNegra._ahora = () => base + i * 2 * 3600 * 1000;
        await CMCajaNegra.antes('prueba', { i });
      }
      await CMCajaNegra.esperar();
      const l = await CMCajaNegra.listar();
      return { n: l.length, nueva: l[0].ts - base, vieja: l[l.length - 1].ts - base };
    });
    expect(r.n).toBe(80);
    expect(r.nueva).toBe(89 * 2 * HORA);
    expect(r.vieja).toBe(10 * 2 * HORA);
    expect(consoleErrors).toEqual([]);
  });

  test('(d) «Enviar a Claude» de una copia escribe rescate_<ts> con contenido que se descomprime al estado copiado', async ({ cmPage, consoleErrors }) => {
    await limpiar(cmPage);
    const previo = await cmPage.evaluate(async () => {
      S.notas = [...(S.notas || []), { id: 'n-caja-d', categoria: 'aprendizaje', titulo: 'Se va a pisar', texto: 'caja negra d', fecha: '2026-12-14' }];
      const antes = JSON.stringify(S);
      _applyRemoteState(JSON.stringify(JSON.parse(JSON.stringify(_lastSyncedState))), Date.now());
      await CMCajaNegra.esperar();
      return antes;
    });
    await abrirPorPaleta(cmPage);
    const fila = cmPage.locator('.sdiag-copia-fila').first();
    await expect(fila).toContainText('antes de recibir cambios de la nube');
    await fila.locator('.sdiag-copia-enviar').click();
    await expect(cmPage.locator('.sdiag-msg')).toContainText('Copia enviada');
    const r = await cmPage.evaluate(async () => {
      const q = await _db.collection('appdata').get();
      const d = q.docs.filter(x => x.id.startsWith('rescate_'));
      if (!d.length) return { n: 0 };
      const data = d[0].data();
      const bin = atob(data.z), bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const texto = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
      return { n: d.length, id: d[0].id, data: { dev: data.dev, t: data.t, motivo: data.motivo }, texto, z: data.z.length };
    });
    expect(r.n).toBe(1);
    expect(r.id).toBe('rescate_' + r.data.t);
    expect(r.data.motivo).toBe('remoto');
    expect(typeof r.data.dev).toBe('string');
    expect(r.z).toBeLessThan(900000);
    expect(r.texto, 'la copia enviada es el estado de ANTES del apply').toBe(previo);
    expect(JSON.parse(r.texto).notas.some(n => n.id === 'n-caja-d')).toBe(true);
    expect(consoleErrors).toEqual([]);
  });

  test('(e) si IndexedDB falla, el guardado normal sigue funcionando y no hay errores de consola', async ({ cmPage, consoleErrors }) => {
    await cmPage.evaluate(() => {
      CMCajaNegra._reset();
      indexedDB.open = () => { throw new Error('idb-roto-de-prueba'); };
    });
    const antes = await cmPage.evaluate(() => (JSON.parse(localStorage.getItem('_saveDiag') || '[]')[0] || {}).ts || 0);
    await cmPage.evaluate(() => {
      _ntPersist([...(S.notas || []), { id: 'n-caja-e', categoria: 'aprendizaje', titulo: 'con IDB roto', texto: 'sigue guardando', fecha: '2026-12-14' }]);
      return CMCajaNegra.antes('prueba-fallo');   // y la copia explícita tampoco lanza
    });
    await cmPage.waitForFunction((a) => {
      const l = JSON.parse(localStorage.getItem('_saveDiag') || '[]');
      return ((l[0] || {}).ts || 0) !== a && !_fbSaveInProgress && !_fbSaveTid &&
        JSON.parse(localStorage.getItem('_syncEvents') || '[]').some((e) => e.tipo === 'guardado-ok');
    }, antes, { timeout: 15000 });
    const r = await cmPage.evaluate(async () => ({
      local: JSON.parse(localStorage.getItem('lifedash_v2')).notas.some(n => n.id === 'n-caja-e'),
      nube: JSON.parse(await _docStateRaw((await _db.collection('appdata').doc('lifedash_v2').get()).data())).notas.some(n => n.id === 'n-caja-e'),
      errores: JSON.parse(localStorage.getItem('_syncEvents')).filter(e => e.tipo === 'caja-negra-error').length,
    }));
    expect(r.local, 'el guardado local sigue').toBe(true);
    expect(r.nube, 'la subida a la nube sigue').toBe(true);
    expect(r.errores, 'el fallo de la caja negra queda registrado').toBeGreaterThan(0);
    expect(consoleErrors).toEqual([]);
  });
});
