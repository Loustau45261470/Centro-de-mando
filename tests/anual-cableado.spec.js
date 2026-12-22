// S4b (21/12): el archivo por año (anual.js) cableado a la app. S en memoria lleva TODO; lo que se escribe (nube, localStorage,
// snaps) es el diario. Estado de 3 años: 2024 y 2025 archivados + 2026 en el diario. Datos inventados; Firestore es el mock en
// memoria de los fixtures. El mock se vacía al recargar: `nubePersistente` lo guarda en sessionStorage y lo vuelve a sembrar
// (la copia local del archivo, IndexedDB 'cm-archivo', sobrevive a la recarga como en un equipo real).
'use strict';
const { test, expect, completeLoginOverlay, waitForBoot } = require('./support/fixtures');

test.skip(({ isMobile }) => isMobile, 'lógica de datos: alcanza con escritorio');

const idle = page => page.waitForFunction(() => !_fbSaveTid && !_fbSaveInProgress, null, { timeout: 30000 });
const eventos = (page, tipo) => page.evaluate(t => JSON.parse(localStorage.getItem('_syncEvents') || '[]').filter(e => e.tipo === t), tipo);

// Nube que sobrevive a la recarga y, con sessionStorage.__archivoCaido, lectura de archive_* que falla (sin señal).
async function nubePersistente(page) {
  await page.addInitScript(() => {
    const orig = window.firebase.firestore;
    const env = function () {
      const db = orig.apply(this, arguments), oc = db.collection;
      db.collection = n => {
        const c = oc(n), od = c.doc;
        return Object.assign({}, c, { doc: id => {
          const r = od(id);
          if (sessionStorage.getItem('__archivoCaido') && /^archive_/.test(id)) r.get = () => Promise.reject(Object.assign(new Error('offline'), { code: 'unavailable' }));
          return r;
        } });
      };
      return db;
    };
    Object.assign(env, orig);
    window.firebase.firestore = env;
    try {
      const n = JSON.parse(sessionStorage.getItem('__nube') || 'null');
      if (n) { const c = orig().collection('appdata'); Object.keys(n).forEach(id => c.doc(id).set(n[id])); }
    } catch (e) {}
  });
}

async function recargar(page, opts) {
  opts = opts || {};
  await page.evaluate(async (caido) => {
    const q = await _db.collection('appdata').get(), o = {};
    q.docs.forEach(d => { o[d.id] = d.data(); });
    sessionStorage.setItem('__nube', JSON.stringify(o));
    if (caido) {
      sessionStorage.setItem('__archivoCaido', '1');
      await new Promise(res => { const rq = indexedDB.deleteDatabase('cm-archivo'); rq.onsuccess = rq.onerror = rq.onblocked = () => res(); });
    }
  }, !!opts.caido);
  await page.reload(); await waitForBoot(page); await completeLoginOverlay(page);
  await page.waitForFunction(() => _estadoCargado === true, null, { timeout: 20000 });
  if (!opts.caido) await page.waitForFunction(() => window.CMAnual && CMAnual.completo() && (S.transactions || []).some(t => t.id === 't202403-7'), null, { timeout: 20000 });
}

// 3 años (25 movimientos por mes; 2026 hasta el día 20) + hábitos (vivo y archivado), patrimonio, saldos por cuenta, sueño, metas y
// una compra en 12 cuotas de octubre 2025. Se guarda entero; con `archivar`, después se archivan 2024 y 2025 y se guarda el diario.
async function tresAnios(page, archivar) {
  await idle(page);
  await page.evaluate(() => {
    const st = JSON.parse(JSON.stringify(S));
    const p2 = n => String(n).padStart(2, '0');
    const nuevos = [];
    for (const y of [2026, 2025, 2024]) for (let m = 12; m >= 1; m--) for (let i = 0; i < 25; i++) {
      const id = 't' + y + p2(m) + '-' + i, ingreso = i % 5 === 0;
      nuevos.push({ id, date: y + '-' + p2(m) + '-' + p2(1 + (i % 20)), name: 'gasto ' + y + '-' + p2(m) + ' n' + i, type: ingreso ? 'income' : 'expense', amount: 1000 + i * 7, currency: 'ARS', accountId: 'acc-main', category: ingreso ? 'salary' : 'food' });
    }
    st.transactions = (st.transactions || []).concat(nuevos);
    const dias = (desde, n, paso) => { const d = {}; for (let i = 0; i < n; i++) { const f = new Date(Date.UTC(desde, 0, 1 + i * paso)).toISOString().slice(0, 10); d[f] = i % 3 ? 'done' : 'missed'; } return d; };
    const lect = st.habitTrackers.vida.find(h => h.id === 'habit-lectura');
    Object.assign(lect.days, dias(2024, 240, 3));
    st.habitosArchivados = { vida: [{ id: 'hab-viejo', name: 'Viejo', emoji: '📦', days: dias(2024, 150, 3), archivadoEl: '2025-06-01', orden: 0 }] };
    st.nwHistory = []; st.accountHistory = [];
    for (const y of [2024, 2025, 2026]) for (let m = 1; m <= 12; m++) {
      const f = y + '-' + p2(m) + '-01';
      st.nwHistory.push({ date: f, value: 1000000 + y * 10 + m });
      st.accountHistory.push({ date: f, accountId: 'acc-main', balance: 500000 + m }, { date: f, accountId: 'acc-ahorro', balance: 1000 + m });
    }
    st.sleepLog = Object.assign({}, st.sleepLog, { '2024-05-05': { hours: 7, feeling: 3 }, '2025-05-05': { hours: 6, feeling: 4 } });
    st.goals = Object.assign({}, st.goals, { '2024-06-01': [{ id: 'g24', text: 'meta vieja', done: true }] });
    st.cards = [{ id: 'tj', name: 'Visa', limit: 1000000, closeDay: 27, dueDay: 10, openingUsed: 0 }];
    st.cardCharges = [{ id: 'cc-2025', cardId: 'tj', date: '2025-10-05', amount: 120000, mode: 'nowInst', installments: 12, name: 'Heladera', category: '' }];
    st.cardPayments = []; st.cardDues = [];
    S = st;
    materializeCardExpenses();   // como en la app real: los gastos de la compra en cuotas ya existen antes de cualquier foto
    saveState();
  });
  await idle(page);
  if (!archivar) return null;
  const r = await page.evaluate(async () => {
    CMAnual.equiposAlDia = () => true;   // el corte de versión todavía no llegó a 292: la prueba abre la compuerta
    const r1 = await CMAnual.archivar(2024, { confirmo: true });
    const r2 = await CMAnual.archivar(2025, { confirmo: true });
    return { r1, r2 };
  });
  await page.waitForTimeout(2300); await idle(page);
  return r;
}

// Lo que muestran las pantallas (y los cálculos que las alimentan) para comparar con y sin archivo.
const pantallas = page => page.evaluate(() => {
  const act = mk => { txnActiveMonth = mk; renderActivity(); return document.getElementById('activityList').innerText; };
  const porMes = {};
  S.transactions.forEach(t => { const k = t.date.slice(0, 7) + '|' + t.type + '|' + (t.category || ''); porMes[k] = (porMes[k] || 0) + t.amount; });
  const vivo = S.habitTrackers.vida.find(h => h.id === 'habit-lectura'), viejo = (S.habitosArchivados.vida || []).find(h => h.id === 'hab-viejo');
  return {
    meses: getAvailableMonths(), act2024: act('2024-03'), act2025: act('2025-07'),
    busca2024: S.transactions.filter(t => t.name === 'gasto 2024-03 n7').map(t => t.id),
    porMes, txN: S.transactions.length, ids: new Set(S.transactions.map(t => t.id)).size,
    habVivo2024: Object.keys(vivo.days).filter(f => f < '2025').length, habViejo: viejo ? Object.keys(viejo.days).length : -1,
    racha: habitCurrentStreak(vivo.days, getActiveDate()),
    nw: calcNetWorth(), nwPts: S.nwHistory.length, acc2024: S.accountHistory.filter(h => h.date < '2025').length,
    sueno: Object.keys(S.sleepLog).filter(f => f < '2026').sort(), metas2024: S.goals['2024-06-01'],
    tarjetas: S.cards.map(c => cardUsed(c)), pagos: (S.cardPayments || []).length, cuotas: JSON.stringify(S.cardCharges),
  };
});

const nubeYLocal = page => page.evaluate(async () => {
  const d = (await _DOC().get()).data(), nube = JSON.parse(await _docStateRaw(d)), local = JSON.parse(localStorage.getItem('lifedash_v2'));
  const viejos = o => (o.transactions || []).filter(t => t.date < '2026').map(t => t.id);
  return { nubeViejos: viejos(nube), localViejos: viejos(local), nubeN: nube.transactions.length, nubeArchivo: nube._archivo, nubeHab: Object.keys(nube.habitTrackers.vida.find(h => h.id === 'habit-lectura').days).filter(f => f < '2026').length };
});

test('a. sin años archivados: diario(S) es S y lo que se escribe es JSON de S, byte a byte', async ({ cmPage, consoleErrors }) => {
  await idle(cmPage);
  const r = await cmPage.evaluate(async () => {
    S.notas = [...(S.notas || []), { id: 'n-a', categoria: 'x', titulo: 'x', texto: 'x', fecha: '2026-12-21' }];
    saveState();
    await new Promise(res => setTimeout(res, 2300));
    while (_fbSaveTid || _fbSaveInProgress) await new Promise(res => setTimeout(res, 100));
    const raw = await _docStateRaw((await _DOC().get()).data());
    return { mismo: CMAnual.diario(S) === S, con: CMAnual.conArchivo(S) === S, nube: raw === JSON.stringify(S), local: (saveState(), localStorage.getItem('lifedash_v2') === JSON.stringify(S)), sinArchivo: !('_archivo' in S) };
  });
  expect(r).toEqual({ mismo: true, con: true, nube: true, local: true, sinArchivo: true });
  expect(consoleErrors).toEqual([]);
});

// (S4b-2: el gasto de tarjeta que «aparecía» tras recargar venía de que la foto previa se tomaba antes de que la app materializara
// las cuotas; tresAnios ahora las materializa antes de guardar, como en la app real.)
test('b/c/f/i. con 2024 y 2025 archivados: la recarga ve todo, la nube y localStorage no llevan lo archivado, mismas pantallas', async ({ cmPage, consoleErrors }) => {
  await nubePersistente(cmPage);
  await tresAnios(cmPage, false);
  const antes = await pantallas(cmPage);   // las mismas pantallas, con todo en el diario (sin archivar)
  const r = await cmPage.evaluate(async () => {
    CMAnual.equiposAlDia = () => true;
    return { r1: await CMAnual.archivar(2024, { confirmo: true }), r2: await CMAnual.archivar(2025, { confirmo: true }) };
  });
  expect(r.r1.ok && r.r2.ok).toBe(true);
  await cmPage.waitForTimeout(2300); await idle(cmPage);
  expect(await eventos(cmPage, 'bloqueado-achique'), 'la primera salida de dos años del diario no es un achique').toEqual([]);
  const escrito = await nubeYLocal(cmPage);
  expect(escrito.nubeViejos, 'la nube no lleva 2024/2025').toEqual([]);
  expect(escrito.localViejos, 'localStorage no lleva 2024/2025').toEqual([]);
  expect(escrito.nubeHab, 'días de hábito 2024/2025 fuera del diario').toBe(0);
  expect(escrito.nubeArchivo.anios).toEqual([2024, 2025]);
  await recargar(cmPage);
  const despues = await pantallas(cmPage);
  expect(despues).toEqual(antes);
  // f. un diario que llega de la nube (otro equipo) no saca 2024/2025 de la pantalla
  const f = await cmPage.evaluate(async () => {
    const d = (await _DOC().get()).data();
    _applyRemoteState(await _docStateRaw(d), d._savedAt);
    return { tx2024: S.transactions.filter(t => t.date.startsWith('2024')).length, tx2025: S.transactions.filter(t => t.date.startsWith('2025') && !/^cc:/.test(t.id)).length, marcado: CMAnual.marcado(S) };
  });
  expect(f).toEqual({ tx2024: 300, tx2025: 300, marcado: true });
  expect(await pantallas(cmPage)).toEqual(antes);
  expect(consoleErrors).toEqual([]);
});

test('d/e. borrar, editar y cargar tarde un gasto de 2025 persisten tras recargar; una edición sin subir (cerró la app) también', async ({ cmPage, consoleErrors }) => {
  await nubePersistente(cmPage);
  const ar = await tresAnios(cmPage, true);
  expect(ar.r1.ok && ar.r2.ok).toBe(true);
  await recargar(cmPage);
  await cmPage.evaluate(() => {
    S.transactions = S.transactions.filter(t => t.id !== 't202505-3');
    S.transactions.find(t => t.id === 't202506-4').amount = 777;
    S.transactions.unshift({ id: 't-tarde', date: '2025-12-30', name: 'cargado tarde', type: 'expense', amount: 55, currency: 'ARS', accountId: 'acc-main', category: 'food' });
    saveState();
  });
  await cmPage.waitForTimeout(2300); await idle(cmPage);
  await recargar(cmPage);
  const d = await cmPage.evaluate(() => ({
    borrado: S.transactions.some(t => t.id === 't202505-3'), editado: S.transactions.find(t => t.id === 't202506-4').amount,
    tarde: S.transactions.filter(t => t.id === 't-tarde').length, n2025: S.transactions.filter(t => t.date.startsWith('2025') && !/^cc:/.test(t.id)).length,
  }));
  expect(d).toEqual({ borrado: false, editado: 777, tarde: 1, n2025: 300 });
  // e. edición de un registro archivado y alta 2026 SIN SEÑAL (iPhone): ninguna escritura a la nube sale (tampoco el flush del cierre)
  await cmPage.evaluate(() => {
    _db.runTransaction = () => Promise.reject(Object.assign(new Error('offline'), { code: 'unavailable' }));
    S.transactions.find(t => t.id === 't202507-2').amount = 4321;
    S.transactions.unshift({ id: 't-offline', date: '2026-12-20', name: 'sin señal', type: 'expense', amount: 9, currency: 'ARS', accountId: 'acc-main', category: 'food' });
    saveState();   // localStorage + pendiente al instante; la recarga corta el guardado de la nube (debounce de 2 s)
  });
  await recargar(cmPage);
  await cmPage.waitForTimeout(3000); await idle(cmPage);
  const e = await cmPage.evaluate(async () => {
    const nube = JSON.parse(await _docStateRaw((await _DOC().get()).data()));
    return { ed: S.transactions.find(t => t.id === 't202507-2').amount, off: S.transactions.filter(t => t.id === 't-offline').length,
      borrado: S.transactions.some(t => t.id === 't202505-3'), nubeOff: nube.transactions.some(t => t.id === 't-offline'), nubeEd: (nube.transactions.find(t => t.id === 't202507-2') || (CMAnual._t.cache()[2025].datos.get('transactions').get('t202507-2') || {}).v || {}).amount };   // en el diario o ya conciliado a archive_2025
  });
  expect(e).toEqual({ ed: 4321, off: 1, borrado: false, nubeOff: true, nubeEd: 4321 });
  expect(consoleErrors).toEqual([]);
});

test('h. archivo que no carga: aviso visible, el cierre anual no guarda nada y el diario se sigue guardando sin perder lo archivado', async ({ cmPage, consoleErrors }) => {
  await nubePersistente(cmPage);
  const ar = await tresAnios(cmPage, true);
  expect(ar.r1.ok && ar.r2.ok).toBe(true);
  // Un gasto de tarjeta de 2025 editado (categoría) que ya pasó a archive_2025: sin el archivo, la app no lo puede recrear con
  // los valores por defecto (pisaría la edición al volver el archivo).
  await cmPage.evaluate(() => { S.transactions.find(t => t.id === 'cc:cc-2025:2025-10').category = 'home'; saveState(); });
  await cmPage.waitForTimeout(2300); await idle(cmPage);
  await cmPage.waitForTimeout(12000); await idle(cmPage);   // conciliación (10 s): la edición pasa a archive_2025
  await recargar(cmPage, { caido: true });
  await expect(cmPage.locator('#toast .ts').filter({ hasText: 'Faltan cargar los datos de 2024 y 2025' }).first()).toBeVisible({ timeout: 15000 });
  const cc = await cmPage.evaluate(() => { cardsCatchUp(); renderActivity(); return S.transactions.filter(t => /^cc:cc-2025:2025-/.test(t.id)).length; });
  expect(cc, 'sin el archivo no se recrean gastos de tarjeta de un año archivado').toBe(0);
  const r = await cmPage.evaluate(async () => {
    const completo = CMAnual.completo();
    const antesCierre = JSON.stringify(S.annualClosings || null), antesAnuales = JSON.stringify(S.annualGoals || null);
    switchTab('vida', document.querySelector('.nav-btn[data-tab="vida"]'));
    if (typeof renderCierreAnual === 'function') renderCierreAnual('vida');
    const espera = (document.querySelector('#cierre-anual-vida .cax-cie-espera') || {}).textContent || null;
    if (typeof cierreAnualConfirmar === 'function') cierreAnualConfirmar('vida');
    const cierreIgual = JSON.stringify(S.annualClosings || null) === antesCierre && JSON.stringify(S.annualGoals || null) === antesAnuales;
    S.transactions.find(t => t.id === 't202612-1').amount = 31337;
    saveState();
    await new Promise(res => setTimeout(res, 2300));
    while (_fbSaveTid || _fbSaveInProgress) await new Promise(res => setTimeout(res, 100));
    let leidos = {};
    await _db.runTransaction(async tx => {
      for (const id of ['lifedash_v2', 'archive_2024', 'archive_2025']) { const s = await tx.get(_db.collection('appdata').doc(id)); leidos[id] = s.exists ? s.data() : null; }
    });
    const nube = JSON.parse(await _docStateRaw(leidos.lifedash_v2));
    return { completo, espera, cierreIgual, nubeEd: nube.transactions.find(t => t.id === 't202612-1').amount, nubeAnios: nube._archivo.anios,
      borrar: (S._archivo.borrar || []).length, archivos: !!leidos.archive_2024 && !!leidos.archive_2025 };
  });
  expect(r.completo).toBe(false);
  expect(r.espera, 'el cierre anual avisa que espera los años que faltan').toContain('Esperando los datos de 2024 y 2025');   // la card antepone «cax-» a sus clases
  expect(r.cierreIgual, 'el cierre anual no guarda nada con datos incompletos').toBe(true);
  expect(r.nubeEd, 'el diario se sigue guardando').toBe(31337);
  expect(r.nubeAnios).toEqual([2024, 2025]);
  expect(r.borrar, 'no faltar en pantalla no es borrar').toBe(0);
  expect(r.archivos).toBe(true);
  expect(await eventos(cmPage, 'bloqueado-achique')).toEqual([]);
  // vuelve la señal: el archivo se completa solo y no se perdió nada (ni lo archivado ni la edición hecha sin él)
  await cmPage.evaluate(() => { sessionStorage.removeItem('__archivoCaido'); window.dispatchEvent(new Event('online')); });
  await cmPage.waitForFunction(() => CMAnual.completo() && S.transactions.filter(t => t.date < '2026' && !/^cc:/.test(t.id)).length === 600, null, { timeout: 20000 });
  expect(await cmPage.evaluate(() => S.transactions.find(t => t.id === 't202612-1').amount)).toBe(31337);
  await cmPage.evaluate(() => { cardsCatchUp(); renderActivity(); });
  await cmPage.waitForTimeout(2300); await idle(cmPage);
  const cc2 = await cmPage.evaluate(() => S.transactions.filter(t => /^cc:cc-2025:2025-/.test(t.id)).map(t => t.id.slice(-7) + ':' + t.category).sort());
  expect(cc2, 'vuelve el archivo: el gasto de la compra (un solo gasto, en el mes de la compra), con la edición intacta').toEqual(['2025-10:home']);
  expect(consoleErrors).toEqual([]);
});

test('red de achique: con años archivados, achicar de verdad el diario sigue bloqueado', async ({ cmPage }) => {
  await nubePersistente(cmPage);
  const ar = await tresAnios(cmPage, true);
  expect(ar.r1.ok && ar.r2.ok).toBe(true);
  const r = await cmPage.evaluate(async () => {
    window.confirm = () => false;   // «Cancelar» del aviso: no se guarda el borrado
    const n0 = JSON.parse(await _docStateRaw((await _DOC().get()).data())).transactions.length;
    S.transactions = S.transactions.filter(t => !t.date.startsWith('2026'));   // se va todo 2026: el diario queda en menos de la mitad
    saveState();
    await new Promise(res => setTimeout(res, 2300));
    while (_fbSaveTid || _fbSaveInProgress) await new Promise(res => setTimeout(res, 100));
    const n1 = JSON.parse(await _docStateRaw((await _DOC().get()).data())).transactions.length;
    return { n0, n1, bloq: JSON.parse(localStorage.getItem('_syncEvents') || '[]').filter(e => e.tipo === 'bloqueado-achique').length };
  });
  expect(r.bloq).toBeGreaterThanOrEqual(1);
  expect(r.n1, 'la nube no se achicó').toBe(r.n0);
});

test('g. restaurar un snap de antes de archivar: mismos totales, sin duplicados', async ({ cmPage, consoleErrors }) => {
  await nubePersistente(cmPage);
  await tresAnios(cmPage, false);
  const antes = await pantallas(cmPage);
  const snapId = await cmPage.evaluate(async () => (await _db.collection('appdata').get()).docs.map(d => d.id).filter(id => id.startsWith('snap_')).sort().pop());
  await cmPage.evaluate(async () => { CMAnual.equiposAlDia = () => true; await CMAnual.archivar(2024, { confirmo: true }); await CMAnual.archivar(2025, { confirmo: true }); });
  await cmPage.waitForTimeout(2300); await idle(cmPage);
  await recargar(cmPage);
  cmPage.on('dialog', d => d.accept());
  await cmPage.evaluate(id => restaurarSnap(id), snapId);
  await cmPage.waitForTimeout(2300); await idle(cmPage);
  const despues = await pantallas(cmPage);
  expect(despues.txN).toBe(antes.txN);
  expect(despues.ids).toBe(antes.txN);
  expect(despues.porMes).toEqual(antes.porMes);
  expect(despues.habVivo2024).toBe(antes.habVivo2024);
  expect(despues.nwPts).toBe(antes.nwPts);
  expect(consoleErrors).toEqual([]);
});

test('j. equipo quieto con años archivados: 0 guardados en 60 s', async ({ cmPage, consoleErrors }) => {
  test.setTimeout(240000);
  await nubePersistente(cmPage);
  const ar = await tresAnios(cmPage, true);
  expect(ar.r1.ok && ar.r2.ok).toBe(true);
  await recargar(cmPage);
  await cmPage.waitForTimeout(12000); await idle(cmPage);   // conciliación del arranque (sin nada que subir)
  const t0 = await cmPage.evaluate(async () => ({ sa: (await _DOC().get()).data()._savedAt, n: JSON.parse(localStorage.getItem('_syncEvents') || '[]').filter(e => e.tipo === 'guardar-inicio').length, esc: JSON.parse(localStorage.getItem('_syncEvents') || '[]').filter(e => e.tipo === 'archivo-escrito').length }));
  await cmPage.waitForTimeout(60000);
  const t1 = await cmPage.evaluate(async () => ({ sa: (await _DOC().get()).data()._savedAt, n: JSON.parse(localStorage.getItem('_syncEvents') || '[]').filter(e => e.tipo === 'guardar-inicio').length, esc: JSON.parse(localStorage.getItem('_syncEvents') || '[]').filter(e => e.tipo === 'archivo-escrito').length }));
  expect(t1).toEqual(t0);
  expect(consoleErrors).toEqual([]);
});

