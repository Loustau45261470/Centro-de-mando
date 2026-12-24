// Vigilante, lado app (vigia-bajas.js): el libro de bajas de este equipo sube a appdata/vigia_bajas_<equipo>. Datos inventados;
// Firestore es el mock en memoria de los fixtures.
'use strict';
const { test, expect } = require('./support/fixtures');

test.skip(({ isMobile }) => isMobile, 'lógica de datos: alcanza con escritorio');

const idle = (page) => page.waitForFunction(() => !_fbSaveTid && !_fbSaveInProgress, null, { timeout: 30000 });
const libroNube = (page) => page.evaluate(async () => {
  const d = await _db.collection('appdata').doc('vigia_bajas_' + _pushDeviceId()).get();
  return d.exists ? Object.keys(d.data().b) : null;
});
const nubePagos = (page) => page.evaluate(async () => JSON.parse(await _docStateRaw((await _DOC().get()).data())).cardPayments.map((p) => p.id));
const K = 'cardPayments|pago-2';

async function sembrar(page) {
  await idle(page);
  await page.evaluate(() => {
    const pago = (id) => ({ id, key: 'manual:' + id, cardId: 'vis', date: '2026-12-05', amount: 100, accountId: 'acc-main', kind: 'manual' });
    S.cards = [{ id: 'vis', name: 'Visa', limit: 1000000, closeDay: 27, dueDay: 10, openingUsed: 0 }];
    S.cardPayments = [pago('pago-1'), pago('pago-2')]; S.cardCharges = []; S.cardDues = [];
    window.__pago2 = pago('pago-2');
    saveState();
  });
  await idle(page);
}
const borrar = (page) => page.evaluate(() => { S.cardPayments = S.cardPayments.filter((p) => p.id !== 'pago-2'); saveState(); });
const deshacer = (page) => page.evaluate(() => { S.cardPayments.push(window.__pago2); saveState(); });

// Reemplaza el set del documento del vigilante: 'falla' rechaza, 'cuelga' no responde nunca, 'explota' lanza. Cuenta los intentos.
const romper = (page, modo) => page.evaluate((modo) => {
  const orig = window.__colOrig || (window.__colOrig = _db.collection);
  window.__intentos = [];
  _db.collection = (n) => {
    const c = orig(n);
    return Object.assign({}, c, { doc: (id) => {
      const r = c.doc(id);
      if (!modo || !id.startsWith('vigia_bajas_')) return r;
      return Object.assign({}, r, { set: (d) => {
        window.__intentos.push(Object.keys(d.b));
        if (modo === 'explota') throw new Error('rota a propósito');
        return modo === 'cuelga' ? new Promise(() => {}) : Promise.reject(new Error('unavailable'));
      } });
    } });
  };
}, modo);

test('borrar un pago sube el libro; deshacer lo saca', async ({ cmPage, consoleErrors }) => {
  await sembrar(cmPage);
  await borrar(cmPage);
  await expect.poll(() => libroNube(cmPage)).toContain(K);
  await deshacer(cmPage);
  await expect.poll(() => libroNube(cmPage)).not.toContain(K);
  expect(consoleErrors).toEqual([]);
});

test('sin señal: reintenta al volver; un deshacer con el envío anterior sin confirmar también sube', async ({ cmPage, consoleErrors }) => {
  await sembrar(cmPage);
  await romper(cmPage, 'falla');
  await borrar(cmPage);
  await expect.poll(() => cmPage.evaluate(() => window.__intentos.length)).toBe(1);
  expect(await libroNube(cmPage)).toBeNull();
  await romper(cmPage, null);
  await cmPage.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(() => libroNube(cmPage)).toContain(K);
  await deshacer(cmPage);
  await expect.poll(() => libroNube(cmPage)).toEqual([]);
  await romper(cmPage, 'cuelga');   // borrar y deshacer sin señal: lo último mandado tiene que ser el libro sin la baja
  await borrar(cmPage);
  await expect.poll(() => cmPage.evaluate(() => window.__intentos.length)).toBe(1);
  await deshacer(cmPage);
  await expect.poll(() => cmPage.evaluate(() => window.__intentos)).toEqual([[K], []]);
  expect(consoleErrors).toEqual([]);
});

test('lo que quedó sin confirmar se vuelve a subir al reabrir con sesión', async ({ cmPage, consoleErrors }) => {
  await sembrar(cmPage);
  await romper(cmPage, 'falla');
  await borrar(cmPage);
  await expect.poll(() => cmPage.evaluate(() => window.__intentos.length)).toBe(1);
  await idle(cmPage);
  await cmPage.reload();   // la nube simulada arranca vacía; el libro sigue en localStorage
  await expect.poll(() => cmPage.evaluate(() => typeof _appBooted !== 'undefined')).toBe(true);
  await expect.poll(() => libroNube(cmPage), { timeout: 20000 }).toContain(K);
  expect(consoleErrors).toEqual([]);
});

test('un error de la nube en el libro no afecta al guardado', async ({ cmPage, consoleErrors }) => {
  await sembrar(cmPage);
  await romper(cmPage, 'explota');
  await borrar(cmPage);
  await expect.poll(() => cmPage.evaluate(() => window.__intentos.length)).toBeGreaterThan(0);
  await idle(cmPage);
  expect(await nubePagos(cmPage)).toEqual(['pago-1']);
  expect(await cmPage.evaluate(() => localStorage.getItem('_pendingCloudSave'))).toBeNull();
  expect(consoleErrors).toEqual([]);
});
