// Lote M (T125, T126, T127): «Historial y restaurar» con señal cortada, cambios en el medio y subida sin confirmar.
'use strict';
const { test, expect } = require('./support/fixtures');

const VIEJA = 'Tarea de la versión vieja';
const quieto = page => page.waitForFunction(() => !_fbSaveTid && !_fbSaveInProgress, null, { timeout: 30000 });
const aviso = page => page.locator('#hv-overlay .hv-msg');

async function preparar(page) {
  await page.evaluate(() => { saveState(); });
  await quieto(page);
  await page.evaluate(async v => {
    const t = Date.now() - 5 * 3600000, st = JSON.parse(JSON.stringify(S));
    st.goals = st.goals || {}; st.goals['2026-11-21'] = [{ id: 'viejo-1', text: v, done: false }];
    await _db.collection('appdata').doc('snap_' + t).set({ state: JSON.stringify(st), savedAt: t, _dev: 'Equipo A' });
    await _db.collection('appdata').doc('snapidx').set({ items: firebase.firestore.FieldValue.arrayUnion({ id: 'snap_' + t, t, dev: 'Equipo A', n: 0 }) }, { merge: true });
    S.transactions = [...S.transactions, { id: 'txn-despues', date: '2026-11-22', name: 'Después', type: 'expense', amount: 40000, currency: 'ARS', accountId: 'acc-main' }];
    saveState();
  }, VIEJA);
  await quieto(page);
}

async function pedir(page, boton) {   // boton: '.hv-falta' | '.hv-volver'
  await page.evaluate(() => CMHistorial.open());
  await page.locator('.hv-item', { hasText: 'Equipo A' }).click();
  await page.locator(boton).click();
  await page.locator('.hv-si').click();
}

// Engancha la escritura de la copia ('copia': el documento, 'indice': la lista). modo: 'cuelga' | 'falla' | 'aca' | 'aca-siempre' | 'otro' | 'lenta'
async function enganchar(page, cual, modo) {
  await page.evaluate(([cual, modo]) => {
    const orig = _db.collection.bind(_db);
    window.__veces = 0; window.__soltar = []; window.__orig = orig;
    const cambioAca = n => { S.transactions = [...S.transactions, { id: 'txn-medio-' + n, date: '2026-11-23', name: 'En el medio', type: 'expense', amount: 1, currency: 'ARS', accountId: 'acc-main' }]; saveState(); };
    const cambioOtro = async () => {
      const ref = orig('appdata').doc('lifedash_v2'), d = (await ref.get()).data();
      const st = JSON.parse(await _docStateRaw(d));
      st.transactions = [...st.transactions, { id: 'txn-otro', date: '2026-11-23', name: 'Otro equipo', type: 'expense', amount: 2, currency: 'ARS', accountId: 'acc-main' }];
      await ref.set({ state: JSON.stringify(st), _wid: 'otro-1', _savedAt: Date.now() + 5, _dev: 'Equipo B', _prev: (d._prev || []).concat(d._wid) });
    };
    _db.collection = name => {
      const c = orig(name);
      return Object.assign({}, c, { doc: id => {
        const r = c.doc(id), toca = cual === 'copia' ? id.startsWith('snap_') : id === 'snapidx';
        if (!toca) return r;
        const set = r.set;
        r.set = async (d, o) => {
          if (cual === 'indice' && !(d.items && d.items.__fv === 'union')) return set(d, o);
          if (cual === 'copia' && d._dev !== 'antes de restaurar') return set(d, o);
          const n = ++window.__veces;
          if (modo === 'cuelga') return new Promise(res => window.__soltar.push(() => res(set(d, o))));
          if (modo === 'falla') { const e = new Error('sin red'); e.code = 'unavailable'; throw e; }
          if (modo === 'aca' && n === 1) cambioAca(n);
          if (modo === 'aca-siempre') cambioAca(n);
          if (modo === 'otro' && n === 1) await cambioOtro();
          if (modo === 'lenta') await new Promise(res => setTimeout(res, 1500));
          return set(d, o);
        };
        return r;
      } });
    };
  }, [cual, modo]);
}

const foto = page => page.evaluate(() => ({
  vieja: (S.goals['2026-11-21'] || []).length,
  txns: S.transactions.map(t => t.id),
}));
const copias = page => page.evaluate(async () => {
  const docs = (await _db.collection('appdata').get()).docs.filter(d => d.data()._dev === 'antes de restaurar').sort((a, b) => a.data().savedAt - b.data().savedAt);
  return Promise.all(docs.map(async d => JSON.parse(await _docStateRaw(d.data())).transactions.map(t => t.id)));
});

async function nadaRestaurado(page) {
  const f = await foto(page);
  expect(f.vieja, 'no se restauró').toBe(0);
  expect(f.txns).toContain('txn-despues');
}

test.describe('lote M: copia previa a restaurar (T125/T126)', () => {
  for (const [cual, modo] of [['copia', 'cuelga'], ['indice', 'cuelga'], ['copia', 'falla'], ['indice', 'falla']]) {
    test(`escritura «${cual}» ${modo}: no restaura, avisa y el panel sigue usable`, async ({ cmPage }) => {
      await preparar(cmPage);
      await enganchar(cmPage, cual, modo);
      await pedir(cmPage, '.hv-volver');
      await expect(aviso(cmPage)).toHaveText('Sin señal no se puede recuperar. Probá de nuevo con señal.', { timeout: 25000 });
      await nadaRestaurado(cmPage);
      // La escritura que se completa tarde no restaura nada.
      await cmPage.evaluate(() => window.__soltar.splice(0).forEach(f => f()));
      await cmPage.waitForTimeout(1500);
      await nadaRestaurado(cmPage);
      await cmPage.locator('.hv-volver').click();
      await expect(cmPage.locator('.hv-si')).toBeEnabled();
    });
  }

  test('sin señal: avisa en el acto y no escribe la copia', async ({ cmPage }) => {
    await preparar(cmPage);
    await cmPage.evaluate(() => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false }));
    await pedir(cmPage, '.hv-falta');
    await expect(aviso(cmPage)).toHaveText('Sin señal no se puede recuperar. Probá de nuevo con señal.', { timeout: 5000 });
    await nadaRestaurado(cmPage);
    expect(await copias(cmPage)).toHaveLength(0);
  });

  test('cambio en este equipo mientras guarda la copia: vuelve a empezar y la copia tiene lo último', async ({ cmPage }) => {
    await preparar(cmPage);
    await enganchar(cmPage, 'copia', 'aca');
    await pedir(cmPage, '.hv-falta');
    await expect(cmPage.locator('#hv-overlay')).not.toHaveClass(/open/, { timeout: 25000 });
    const f = await foto(cmPage);
    expect(f.vieja).toBe(1);
    expect(f.txns).toContain('txn-medio-1');
    const c = await copias(cmPage);
    expect(c.at(-1)).toContain('txn-medio-1');
  });

  test('cambio del otro equipo mientras guarda la copia: no se pierde y queda en la copia', async ({ cmPage }) => {
    await preparar(cmPage);
    await enganchar(cmPage, 'indice', 'otro');
    await pedir(cmPage, '.hv-falta');
    await expect(cmPage.locator('#hv-overlay')).not.toHaveClass(/open/, { timeout: 25000 });
    const f = await foto(cmPage);
    expect(f.vieja).toBe(1);
    expect(f.txns).toContain('txn-otro');
    expect((await copias(cmPage)).at(-1)).toContain('txn-otro');
  });

  test('si vuelve a cambiar, avisa y no restaura', async ({ cmPage }) => {
    await preparar(cmPage);
    await enganchar(cmPage, 'copia', 'aca-siempre');
    await pedir(cmPage, '.hv-volver');
    await expect(aviso(cmPage)).toContainText('cambiaron', { timeout: 25000 });
    await nadaRestaurado(cmPage);
    expect(await cmPage.evaluate(() => window.__veces)).toBe(2);
  });

  test('doble toque (salir y volver a confirmar mientras guarda): una sola restauración', async ({ cmPage }) => {
    await preparar(cmPage);
    await enganchar(cmPage, 'copia', 'cuelga');   // la primera queda esperando hasta que se la suelte: no depende de lo que tarden los toques
    await pedir(cmPage, '.hv-falta');
    await cmPage.waitForFunction(() => window.__soltar.length === 1);
    await cmPage.locator('.hv-back').click();
    await cmPage.locator('.hv-item', { hasText: 'Equipo A' }).click();
    await cmPage.locator('.hv-falta').click();
    await cmPage.locator('.hv-si').click();
    await cmPage.waitForTimeout(1500);
    expect(await cmPage.evaluate(() => window.__veces), 'el segundo toque no empieza otra copia').toBe(1);
    await cmPage.evaluate(() => window.__soltar.splice(0).forEach(f => f()));
    await expect.poll(async () => (await foto(cmPage)).vieja, { timeout: 25000 }).toBe(1);
    await cmPage.waitForTimeout(3000);
    expect(await copias(cmPage)).toHaveLength(1);
    expect((await foto(cmPage)).vieja).toBe(1);
  });
});

// T127. modo de la subida: 'falla' (no llega), 'cuelga' (sin respuesta, no llega), 'sinLectura' (no se puede leer la nube), 'llega' (llega, se pierde la respuesta).
async function cortarSubida(page, modo) {
  await page.evaluate(modo => {
    if (modo === 'sinLectura') {
      const orig = _db.collection.bind(_db);
      _db.collection = n => { const c = orig(n); return Object.assign({}, c, { doc: id => { const r = c.doc(id); if (id === 'lifedash_v2') r.get = () => Promise.reject(new Error('sin red')); return r; } }); };
      return;
    }
    const orig = _db.runTransaction.bind(_db);
    window.__tx = orig;   // para mirar la nube aunque la app ya no tenga señal
    let cortada = false;
    _db.runTransaction = fn => {
      let escribe = false, despues = null;
      if (cortada && modo === 'llegaSinVerificar') return Promise.reject(new Error('sin red'));   // llegó y ya no hay señal para comprobarlo
      return orig(tx => fn({ get: r => tx.get(r), set: (r, d, o) => { escribe = true; if (modo === 'llega' || modo === 'llegaSinVerificar') tx.set(r, d, o); else if (modo === 'tarde') despues = () => tx.set(r, d, o); } })).then(v => {
        if (!escribe) return v;
        cortada = true;
        if (modo === 'tarde') return new Promise(res => setTimeout(() => { despues(); res(v); }, 24000));
        if (modo === 'cuelga') return new Promise(() => {});
        const e = new Error('sin red'); e.code = 'unavailable'; throw e;
      });
    };
  }, modo);
}
const nube = page => page.evaluate(async () => {
  const tx0 = window.__tx || _db.runTransaction.bind(_db);
  const d = await (await tx0(async tx => tx.get(_db.collection('appdata').doc('lifedash_v2')))).data();
  const st = JSON.parse(await _docStateRaw(d));
  return { vieja: (st.goals['2026-11-21'] || []).length, txns: st.transactions.map(t => t.id) };
});
const toast = page => page.locator('.toast, #toast, [class*="toast"]');

test.describe('lote M: «Listo» solo con la subida confirmada (T127)', () => {
  // Si la escritura salió y no se la ve en la nube, no se sabe: el aviso no puede afirmar que no se recuperó.
  for (const [modo, dice] of [['falla', 'No pude confirmar'], ['cuelga', 'No pude confirmar'], ['tarde', 'No pude confirmar'], ['llegaSinVerificar', 'No pude confirmar'], ['sinLectura', 'no se recuperó']]) {
    test(`subida «${modo}»: se deshace y avisa «${dice}»`, async ({ cmPage }) => {
      await preparar(cmPage);
      await cortarSubida(cmPage, modo);
      await pedir(cmPage, '.hv-volver');
      await expect(aviso(cmPage)).toContainText(dice, { timeout: 45000 });
      if (dice !== 'no se recuperó') {
        await expect(aviso(cmPage)).not.toContainText('no se recuperó');
        await expect(toast(cmPage).filter({ hasText: 'no se recuperó' })).toHaveCount(0);
      }
      await expect(toast(cmPage).filter({ hasText: 'Listo: tus datos' })).toHaveCount(0);
      await nadaRestaurado(cmPage);
      expect((await nube(cmPage)).vieja).toBe(modo === 'llegaSinVerificar' ? 1 : 0);
      if (modo === 'tarde') {
        // La escritura llega después: la nube queda con la versión vieja, que es lo que el aviso no descartó.
        await expect.poll(async () => (await nube(cmPage)).vieja, { timeout: 15000 }).toBe(1);
        await cmPage.waitForTimeout(1500);
        expect((await foto(cmPage)).txns).toContain('txn-despues');
        return;
      }
      expect(await cmPage.evaluate(() => [localStorage.getItem('_pendingCloudSave'), JSON.parse(localStorage.getItem('lifedash_v2')).transactions.some(t => t.id === 'txn-despues')])).toEqual([null, true]);
    });
  }

  test('confirmación perdida (la escritura llegó): queda recuperado y no se deshace', async ({ cmPage }) => {
    await preparar(cmPage);
    await cortarSubida(cmPage, 'llega');
    await pedir(cmPage, '.hv-volver');
    await expect(cmPage.locator('#hv-overlay')).not.toHaveClass(/open/, { timeout: 30000 });
    await expect(toast(cmPage).filter({ hasText: 'Listo: tus datos' }).first()).toBeVisible();
    expect((await foto(cmPage)).vieja).toBe(1);
    expect((await nube(cmPage)).vieja).toBe(1);
    await cmPage.waitForTimeout(3000);
    await quieto(cmPage);
    expect((await foto(cmPage)).vieja).toBe(1);
    expect((await nube(cmPage)).vieja).toBe(1);
  });

  test('con señal: cuando dice «Listo» ya está en la nube', async ({ cmPage, consoleErrors }) => {
    await preparar(cmPage);
    await pedir(cmPage, '.hv-volver');
    await expect(cmPage.locator('#hv-overlay')).not.toHaveClass(/open/, { timeout: 30000 });
    const n = await nube(cmPage);
    expect(n.vieja).toBe(1);
    expect(n.txns).not.toContain('txn-despues');
    expect(await copias(cmPage)).toHaveLength(1);
    expect(consoleErrors).toEqual([]);
  });
});
