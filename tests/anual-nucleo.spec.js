// S4a (21/12): núcleo del archivo por año transparente (anual.js → window.CMAnual), todavía SIN cablear a la app.
// Se inyecta anual.js sobre la app arrancada (fixture cmPage, Firestore en memoria de tests/support/mock-firebase.js).
// saveState se reemplaza por un contador: estas pruebas miran solo el núcleo, sin que el guardado de la app reemplace S.
// ANUAL_INGENUO=1 reemplaza la detección de borrados por la ingenua («falta en S = borrado», sin frenos): (f) y (g) tienen que fallar.
const path = require('path');
const { test, expect } = require('./support/fixtures');

const ANUAL = path.join(__dirname, '..', 'anual.js');

test.skip(({ isMobile }) => isMobile, 'lógica pura, sin pantalla: alcanza con escritorio');

// Estado sintético de 3 años (2024, 2025, 2026) con todas las claves de TIPOS. escala 1 = chico; 'perf' = ~3.000 movimientos
// y 10 hábitos × 1.000 días. Listas «de lo nuevo a lo viejo» (transactions) con 2026 primero; el resto, de lo viejo a lo nuevo.
function generador() {
  window.__genAnual = function (escala) {
    const perf = escala === 'perf';
    const N = perf ? 1000 : 30, NH = perf ? 10 : 3, DH = perf ? 1000 : 900;
    const dia = (y, i) => new Date(Date.UTC(y, 0, 1 + (i % 360))).toISOString().slice(0, 10);
    const ANIOS = [2024, 2025, 2026];
    const S = {
      accounts: [{ id: 'acc-main', name: 'Cuenta', balance: 1000 }, { id: 'acc-usd', name: 'Dólares', balance: 50 }],
      cards: [{ id: 'card-1', name: 'Visa' }], cardCharges: [{ id: 'cc-1', date: '2025-05-01', amount: 10, cuotas: 12 }],
      cardPayments: [{ id: 'cp-1', date: '2025-06-01', amount: 5 }], budgets: { '2025-05': { comida: 100 } },
      transactions: [], pomodoroHistory: [], registroRespuestas: [], nwHistory: [], accountHistory: [],
      routineLog: { rtn_push: [], rtn_pull: [] }, exerciseHistory: { lib_a: [], lib_b: [] },
      goals: {}, dayPlan: {}, dayPlanner: {}, sleepLog: {}, workoutLog: {}, revisionSemanal: {},
      foco: { dias: {}, config: { meta: 4 } }, informes: { config: { activo: true } },
      habitTrackers: { vida: [], salud: [] }, habitosArchivados: { vida: [] },
    };
    for (const y of [2026, 2025, 2024]) for (let i = N - 1; i >= 0; i--) {
      S.transactions.push({ id: 't' + y + '-' + i, date: dia(y, i), name: 'mov ' + i, type: i % 3 ? 'expense' : 'income', amount: i * 10 + 1, currency: 'ARS', accountId: 'acc-main', category: 'c' + (i % 5) });
    }
    // Por año. Chico: 10 de cada uno, cada 3 días. 'perf': lo que tiene hoy un año real por clave (solo cantidades, contadas
    // en los datos reales y redondeadas hacia arriba), así «×3» = 3 años como el actual.
    const POR = perf ? { pomodoroHistory: 200, registroRespuestas: 320, nwHistory: 170, accountHistory: 320, routineLog: 50,
      exerciseHistory: 350, goals: 180, dayPlan: 360, sleepLog: 90, workoutLog: 60, foco: 30 } : null;
    const cuantos = k => (POR ? POR[k] : 10), paso = k => (POR ? Math.max(1, Math.floor(360 / POR[k])) : 3);
    const cada = (k, fn) => { for (const y of ANIOS) for (let i = 0; i < cuantos(k); i++) fn(y, i, dia(y, i * paso(k))); };
    cada('pomodoroHistory', (y, i, f) => S.pomodoroHistory.push({ id: 'p' + y + '-' + i, date: f, minutes: 25, full: true, ts: i }));
    cada('registroRespuestas', (y, i, f) => S.registroRespuestas.push({ id: 'r' + y + '-' + i, registroId: 'reg-1', fecha: f, hora: '10:00', energia: i % 5 }));
    cada('nwHistory', (y, i, f) => S.nwHistory.push({ date: f, value: 1000 + i }));
    cada('accountHistory', (y, i, f) => { S.accountHistory.push({ date: f, accountId: 'acc-main', balance: 900 + i }); S.accountHistory.push({ date: f, accountId: 'acc-usd', balance: 40 + i }); });
    cada('routineLog', (y, i, f) => S.routineLog[i % 2 ? 'rtn_pull' : 'rtn_push'].push({ id: 'rl' + y + '-' + i, date: f, sets: 10, vol: 100 + i, duration: 3600, exSets: {} }));
    cada('exerciseHistory', (y, i, f) => S.exerciseHistory[i % 2 ? 'lib_b' : 'lib_a'].push({ date: f, routineId: 'rtn_push', sets: [{ kg: 50 + i, reps: 8 }] }));
    cada('goals', (y, i, f) => { S.goals[f] = [{ id: 'g' + y + i, text: 'meta ' + i, done: !!(i % 2) }]; });
    cada('dayPlan', (y, i, f) => { S.dayPlan[f] = { bloques: [{ h: '09:00', t: 'estudio' }] }; });
    cada('sleepLog', (y, i, f) => { S.sleepLog[f] = { hours: 7, feeling: 3 }; });
    cada('workoutLog', (y, i, f) => { S.workoutLog[f] = {}; });
    cada('foco', (y, i, f) => { S.foco.dias[f] = { atencion: 3, energia: 4, nota: '' }; });
    for (const y of ANIOS) {
      S.dayPlanner[y + '-02-03'] = { viejo: true };
      S.revisionSemanal[y + '-W10'] = { hechaEl: y + '-03-09', promesas: [], nota: 'semana ' + y };
      S.informes['M-' + y + '-05'] = { texto: 'mensual ' + y };
      S.informes['T-' + y + '-2'] = { texto: 'trimestral ' + y };
      S.informes['S-' + y + '-10'] = { texto: 'semanal ' + y };
    }
    // Identidades repetidas en exerciseHistory (pasa en los datos reales): una copia idéntica y una distinta, al final del bloque 2025.
    const a = S.exerciseHistory.lib_a, i25 = a.findIndex(e => e.date.startsWith('2026'));
    const dup = { date: '2025-12-30', routineId: 'rtn_push', sets: [{ kg: 70, reps: 5 }] };
    a.splice(i25, 0, dup, Object.assign({}, dup), Object.assign({}, dup, { sets: [{ kg: 72, reps: 4 }] }));
    // Hábitos: NH vivos repartidos en dos secciones + uno archivado, con días desde 2024-01-01.
    const dias = n => { const d = {}; for (let i = 0; i < n; i++) d[new Date(Date.UTC(2024, 0, 1 + i)).toISOString().slice(0, 10)] = ['done', 'missed', 'partial', 'rest'][i % 4]; return d; };
    for (let h = 0; h < NH; h++) (h % 2 ? S.habitTrackers.salud : S.habitTrackers.vida).push({ id: 'hab-' + h, name: 'Hábito ' + h, emoji: '✅', days: dias(DH) });
    S.habitosArchivados.vida.push({ id: 'hab-arch', name: 'Viejo', emoji: '📦', days: dias(500), archivadoEl: '2025-06-01', orden: 0 });
    return S;
  };
}

// Versión ingenua para el rojo: todo lo que está en el archivo y no en S es un borrado, sin frenos.
function ingenuo() {
  CMAnual._detectarBorrados = ctx => {
    const out = [], C = CMAnual._t.cache();
    ctx.anios.forEach(a => {
      const c = C[a]; if (!c) return;
      c.datos.forEach((m, k) => m.forEach((x, id) => { if (!ctx.presente(k, id)) out.push({ a, k, id }); }));
    });
    return out;
  };
}

async function preparar(page) {
  await page.addScriptTag({ path: ANUAL });
  if (process.env.ANUAL_INGENUO === '1') await page.evaluate(ingenuo);
  await page.addScriptTag({ content: '(' + generador.toString() + ')()' });
  await page.evaluate(() => {
    window.__guardados = 0;
    window.saveState = () => { window.__guardados++; };
    window.__equiposOriginal = CMAnual.equiposAlDia;
    CMAnual.equiposAlDia = () => true;
    // Acá no hay nube principal: lo confirmado es S (el guardado real, con el principal en la misma transacción, se prueba en anual-dos-equipos).
    CMAnual.confirmado = () => ({ estado: S, tomar: () => true, sigue: () => true, tx: fn => _db.runTransaction(tx => fn(tx, async nd => { window.__principal = nd; })), listo: () => { window.__guardados++; }, soltar() {} });
    CMAnual.ancestro = () => null;
    window.__json = o => JSON.parse(JSON.stringify(o));
    window.__eventos = tipo => JSON.parse(localStorage.getItem('_syncEvents') || '[]').filter(e => e.tipo === tipo);
    // Ciclo completo de un guardado + recarga: lo que se escribe (diario) y lo que vuelve a memoria (conArchivo).
    window.__ciclo = () => { S = CMAnual.conArchivo(__json(CMAnual.diario(S))); return S; };
  });
}

// Estado de 3 años con 2024 y 2025 archivados.
async function tresAnios(page, escala) {
  return page.evaluate(async (esc) => {
    S = __genAnual(esc || 1);
    const r1 = await CMAnual.archivar(2024, { confirmo: true });
    const r2 = await CMAnual.archivar(2025, { confirmo: true });
    return { r1, r2 };
  }, escala);
}

test('a. camino rápido: sin años archivados diario y conArchivo devuelven el mismo objeto', async ({ cmPage, consoleErrors }) => {
  await preparar(cmPage);
  const r = await cmPage.evaluate(() => {
    const x = __genAnual(1);
    const y = Object.assign(__genAnual(1), { _archivo: { anios: [], ver: {} } });
    return { d: CMAnual.diario(x) === x, c: CMAnual.conArchivo(x) === x, d2: CMAnual.diario(y) === y, c2: CMAnual.conArchivo(y) === y, sinArchivo: !('_archivo' in x) };
  });
  expect(r).toEqual({ d: true, c: true, d2: true, c2: true, sinArchivo: true });
  expect(consoleErrors).toEqual([]);
});

test('b. ida y vuelta: conArchivo(diario(S)) es igual a S con 2024 y 2025 archivados', async ({ cmPage, consoleErrors }) => {
  await preparar(cmPage);
  const ar = await tresAnios(cmPage);
  expect(ar.r1.ok && ar.r2.ok).toBe(true);
  const r = await cmPage.evaluate(() => {
    const d = __json(CMAnual.diario(S));
    const back = __json(CMAnual.conArchivo(__json(d)));
    const anios = l => [...new Set(l.map(e => (e.date || e.fecha).slice(0, 4)))].sort();
    const diasHab = o => [o.habitTrackers, o.habitosArchivados].flatMap(R => Object.values(R).flatMap(l => l.flatMap(h => Object.keys(h.days))));
    return {
      back, S: __json(S),
      txD: anios(d.transactions), pomD: anios(d.pomodoroHistory), rrD: anios(d.registroRespuestas), nwD: anios(d.nwHistory),
      goalsD: anios(Object.keys(d.goals).map(f => ({ date: f }))), focoD: anios(Object.keys(d.foco.dias).map(f => ({ date: f }))),
      infD: Object.keys(d.informes).sort(), habD: anios(diasHab(d).map(f => ({ date: f }))),
      exD: d.exerciseHistory.lib_a.filter(e => !e.date.startsWith('2026')).length,
      tamS: JSON.stringify(S).length, tamD: JSON.stringify(d).length,
      tarjetas: JSON.stringify([d.cards, d.cardCharges, d.cardPayments, d.budgets, d.accounts]) === JSON.stringify([S.cards, S.cardCharges, S.cardPayments, S.budgets, S.accounts]),
    };
  });
  expect(r.back).toEqual(r.S);
  // El diario solo lleva 2026 (más las 3 copias con identidad repetida de exerciseHistory, que nunca salen).
  for (const k of ['txD', 'pomD', 'rrD', 'nwD', 'goalsD', 'focoD', 'habD']) expect(r[k], k).toEqual(['2026']);
  expect(r.infD).toEqual(['M-2026-05', 'S-2026-10', 'T-2026-2', 'config']);
  expect(r.exD).toBe(3);
  expect(r.tarjetas).toBe(true);
  expect(r.tamD).toBeLessThan(r.tamS / 2);
  expect(consoleErrors).toEqual([]);
});

test('c. el diario no lleva lo idéntico; sí lo editado y lo cargado tarde de un año archivado', async ({ cmPage }) => {
  await preparar(cmPage);
  await tresAnios(cmPage);
  const r = await cmPage.evaluate(() => {
    const t = S.transactions.find(x => x.id === 't2025-5');
    t.amount = 99999;   // edición en el lugar
    S.transactions.unshift({ id: 't-tarde', date: '2025-12-30', name: 'cargado el 3/1', type: 'expense', amount: 7, currency: 'ARS', accountId: 'acc-main' });
    S.habitTrackers.vida[0].days['2025-03-03'] = 'done-editado';
    const d = __json(CMAnual.diario(S));
    const ids = d.transactions.filter(x => x.date < '2026').map(x => x.id).sort();
    const back = __json(CMAnual.conArchivo(__json(d)));
    return { ids, hab: d.habitTrackers.vida[0].days['2025-03-03'], hab2: d.habitTrackers.vida[0].days['2025-03-04'],
      backT: back.transactions.find(x => x.id === 't2025-5').amount, backTarde: back.transactions.filter(x => x.id === 't-tarde').length,
      backN: back.transactions.length, sN: S.transactions.length, backHab: back.habitTrackers.vida[0].days['2025-03-03'] };
  });
  expect(r.ids).toEqual(['t-tarde', 't2025-5']);
  expect(r.hab).toBe('done-editado');
  expect(r.hab2).toBeUndefined();
  expect(r.backT).toBe(99999);
  expect(r.backTarde).toBe(1);
  expect(r.backN).toBe(r.sN);
  expect(r.backHab).toBe('done-editado');
});

test('d. otro orden de claves no cuenta como edición (JSON estable)', async ({ cmPage }) => {
  await preparar(cmPage);
  await tresAnios(cmPage);
  const r = await cmPage.evaluate(() => {
    const i = S.transactions.findIndex(x => x.id === 't2025-7');
    const t = S.transactions[i], inv = {};
    Object.keys(t).reverse().forEach(k => { inv[k] = t[k]; });
    S.transactions[i] = inv;
    const sl = S.sleepLog['2025-01-04']; S.sleepLog['2025-01-04'] = { feeling: sl.feeling, hours: sl.hours };
    const d = CMAnual.diario(S);
    return { tx: d.transactions.some(x => x.id === 't2025-7'), sueno: '2025-01-04' in d.sleepLog, distinto: JSON.stringify(inv) !== JSON.stringify(t) };
  });
  expect(r).toEqual({ tx: false, sueno: false, distinto: true });
});

test('e. borrar un gasto de 2025 anota la lápida y no resucita', async ({ cmPage }) => {
  await preparar(cmPage);
  await tresAnios(cmPage);
  const r = await cmPage.evaluate(() => {
    S.transactions = S.transactions.filter(x => x.id !== 't2025-3');
    CMAnual.diario(S);
    const borrar = __json(S._archivo.borrar);
    __ciclo(); __ciclo();
    return { borrar: borrar.map(b => [b.a, b.k, b.r]), vuelve: S.transactions.some(x => x.id === 't2025-3'), resto: S.transactions.filter(x => x.date.startsWith('2025')).length };
  });
  expect(r.borrar).toEqual([[2025, 'transactions', 't2025-3']]);
  expect(r.vuelve).toBe(false);
  expect(r.resto).toBe(29);
});

test('f. golpe 1: caché de archivo vieja no muestra E pero no anota lápida; con la versión nueva E aparece', async ({ cmPage }) => {
  await preparar(cmPage);
  await tresAnios(cmPage);
  const r = await cmPage.evaluate(async () => {
    // Otro equipo cargó tarde E (2025) y lo pasó al archivo: el servidor tiene la versión 2; este equipo tiene la 1 en caché.
    const ref = _db.collection('appdata').doc('archive_2025');
    const v1 = (await ref.get()).data();
    const c = CMAnual._t.decodificar(v1, 2025);
    const E = { id: 't-E', date: '2025-11-11', name: 'E', type: 'expense', amount: 11, currency: 'ARS', accountId: 'acc-main' };
    c.datos.get('transactions').set('t-E', { v: E });
    c.ver = 2;
    await ref.set(CMAnual._t.codificar(c));
    S._archivo.ver[2025] = 2;   // llegó por el diario del otro equipo
    __ciclo(); __ciclo();
    const antes = { E: S.transactions.some(x => x.id === 't-E'), borrar: S._archivo.borrar.length, completo: CMAnual.completo() };
    const carga = await CMAnual.cargarAnio(2025);
    CMAnual.diario(S);
    __ciclo(); __ciclo();
    return { antes, carga, despues: { E: S.transactions.some(x => x.id === 't-E'), borrar: S._archivo.borrar.length, completo: CMAnual.completo() } };
  });
  expect(r.antes).toEqual({ E: false, borrar: 0, completo: false });
  expect(r.carga.ver).toBe(2);
  expect(r.despues).toEqual({ E: true, borrar: 0, completo: true });
});

test('g. freno: borrar 25 registros archivados de una no anota nada y vuelven; tope por día', async ({ cmPage }) => {
  await preparar(cmPage);
  await tresAnios(cmPage);
  const r = await cmPage.evaluate(() => {
    const quitar = new Set(S.transactions.filter(x => x.date.startsWith('2025')).slice(0, 25).map(x => x.id));
    S.transactions = S.transactions.filter(x => !quitar.has(x.id));
    CMAnual.diario(S);
    const borrar = S._archivo.borrar.length, ev = __eventos('archivo-borrado-masivo-bloqueado').length;
    __ciclo();
    const vuelven = S.transactions.filter(x => quitar.has(x.id)).length;
    // Tope del día: con 49 ya anotados hoy, 2 más no entran.
    const d = new Date(), clave = 'cm-anual-borr-' + d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    localStorage.setItem(clave, '49');
    S.transactions = S.transactions.filter(x => x.id !== 't2025-1' && x.id !== 't2025-2');
    CMAnual.diario(S);
    const borrarDia = S._archivo.borrar.length, evDia = __eventos('archivo-borrado-masivo-bloqueado').length;
    __ciclo();
    return { borrar, ev, vuelven, borrarDia, evDia, vuelvenDia: S.transactions.filter(x => x.id === 't2025-1' || x.id === 't2025-2').length };
  });
  expect(r).toEqual({ borrar: 0, ev: 1, vuelven: 25, borrarDia: 0, evDia: 2, vuelvenDia: 2 });
});

test('h. conciliar: respaldo antes de escribir, releer distinto no confirma, restaurarArchivo repone', async ({ cmPage }) => {
  await preparar(cmPage);
  await tresAnios(cmPage);
  const r = await cmPage.evaluate(async () => {
    const orden = [];
    const orig = _db.runTransaction.bind(_db);
    _db.runTransaction = fn => orig(tx => { const s = tx.set; tx.set = (ref, data, o) => { orden.push(ref.id); return s.call(tx, ref, data, o); }; return fn(tx); });
    const ref = _db.collection('appdata').doc('archive_2025');
    const v1 = (await ref.get()).data();
    const L = { id: 't-L', date: '2025-12-31', name: 'tarde', type: 'expense', amount: 3, currency: 'ARS', accountId: 'acc-main' };
    S.transactions.unshift(L);
    const conEspia = _db.runTransaction; let vez = 0;   // la segunda transacción es la que relee: trae la versión anterior
    _db.runTransaction = fn => conEspia(tx => { const g = tx.get, n = ++vez; tx.get = async x => (n === 2 && x.id === 'archive_2025' ? { exists: true, data: () => v1 } : g.call(tx, x)); return fn(tx); });
    const w = await CMAnual.conciliar();
    _db.runTransaction = conEspia;
    const ordenEscribir = orden.splice(0);
    const srv = (await ref.get()).data(), bak = (await _db.collection('appdata').doc('archive_2025_bak').get()).data();
    const tras = { verS: S._archivo.ver[2025], verCache: CMAnual._t.cache()[2025].ver, enDiario: CMAnual.diario(S).transactions.some(x => x.id === 't-L'),
      srvVer: srv.ver, bakVer: bak.ver, bakIgualV1: bak.stateZ === v1.stateZ, ev: __eventos('archivo-no-confirmado').length };
    const rest = await CMAnual.restaurarArchivo(2025);
    const srv2 = (await ref.get()).data(), bak2 = (await _db.collection('appdata').doc('archive_2025_bak').get()).data();
    return { w, orden: ordenEscribir, ordenRestaurar: orden, tras, rest, repuesto: srv2.stateZ === v1.stateZ, ver2: srv2.ver, bak2EsV2: bak2.stateZ === srv.stateZ, sigueL: CMAnual.diario(S).transactions.some(x => x.id === 't-L') };
  });
  expect(r.w).toEqual({ ok: false, motivo: 'verificacion-fallida', escritos: [], fallidos: [{ anio: 2025, motivo: 'verificacion-fallida' }] });
  expect(r.orden).toEqual(['archive_2025_bak', 'archive_2025']);   // el respaldo se escribe antes que el año
  expect(r.ordenRestaurar).toEqual(['archive_2025_bak', 'archive_2025']);   // al restaurar, lo vigente pasa a ser el respaldo
  expect(r.tras).toEqual({ verS: 1, verCache: 1, enDiario: true, srvVer: 2, bakVer: 1, bakIgualV1: true, ev: 1 });
  expect(r.rest).toEqual({ ok: true, ver: 3 });
  expect(r.repuesto).toBe(true);
  expect(r.ver2).toBe(3);
  expect(r.bak2EsV2).toBe(true);
  expect(r.sigueL).toBe(true);   // lo que el archivo repuesto no tiene sigue en el diario
});

test('i. conciliar sube una carga tardía y un borrado; después el diario ya no lleva la carga', async ({ cmPage }) => {
  await preparar(cmPage);
  await tresAnios(cmPage);
  const r = await cmPage.evaluate(async () => {
    S.transactions.unshift({ id: 't-tarde', date: '2025-12-30', name: 'cargado el 3/1', type: 'expense', amount: 7, currency: 'ARS', accountId: 'acc-main' });
    S.transactions = S.transactions.filter(x => x.id !== 't2025-9');
    const antes = CMAnual.diario(S).transactions.some(x => x.id === 't-tarde');
    const g0 = __guardados;
    const c = await CMAnual.conciliar();
    const despues = CMAnual.diario(S).transactions.some(x => x.id === 't-tarde');
    const doc = CMAnual._t.decodificar((await _db.collection('appdata').doc('archive_2025').get()).data(), 2025);
    __ciclo(); __ciclo();
    const c2 = await CMAnual.conciliar();
    return { antes, despues, c, c2, guardo: __guardados > g0, enDoc: doc.datos.get('transactions').has('t-tarde'),
      lapida: doc.borrados.get('transactions').has('t2025-9'), sinT9: !doc.datos.get('transactions').has('t2025-9'),
      confirmada: !!S._archivo.borrar.find(b => b.r === 't2025-9').c, tarde: S.transactions.filter(x => x.id === 't-tarde').length,
      t9: S.transactions.some(x => x.id === 't2025-9') };
  });
  expect(r.antes).toBe(true);
  expect(r.c.ok).toBe(true);
  expect(r.c.escritos).toEqual([{ anio: 2025, ver: 2, n: 1, lapidas: 1 }]);
  expect(r.despues).toBe(false);
  expect(r.guardo).toBe(true);
  expect(r.enDoc && r.lapida && r.sinT9 && r.confirmada).toBe(true);
  expect(r.tarde).toBe(1);
  expect(r.t9).toBe(false);
  expect(r.c2).toEqual({ ok: true, escritos: [], fallidos: [] });   // nada más que subir: no reescribe en cada vuelta
});

test('j. archivar: compuertas y no cambia S salvo _archivo', async ({ cmPage }) => {
  await preparar(cmPage);
  const r = await cmPage.evaluate(async () => {
    S = __genAnual(1);
    const sin = o => JSON.stringify(Object.assign({}, o, { _archivo: undefined }));
    const antes = sin(S);
    const actual = new Date().getFullYear();
    const enCurso = await CMAnual.archivar(actual, { confirmo: true });
    const sinConf = await CMAnual.archivar(2025);
    const porDefecto = __equiposOriginal();
    CMAnual.equiposAlDia = __equiposOriginal;
    const equipos = await CMAnual.archivar(2025, { confirmo: true });
    CMAnual.equiposAlDia = () => true;
    const nada = !('_archivo' in S) && __guardados === 0;
    const ok = await CMAnual.archivar(2025, { confirmo: true });
    const otraVez = await CMAnual.archivar(2025, { confirmo: true });
    return { enCurso, sinConf, porDefecto, equipos, nada, ok, otraVez, igual: sin(S) === antes, archivo: __json(S._archivo), guardados: __guardados };
  });
  expect(r.enCurso).toEqual({ ok: false, motivo: 'anio-invalido' });
  expect(r.sinConf).toEqual({ ok: false, motivo: 'sin-confirmar' });
  expect(r.porDefecto).toBe(false);
  expect(r.equipos).toEqual({ ok: false, motivo: 'equipos-desactualizados' });
  expect(r.nada).toBe(true);
  expect(r.ok.ok).toBe(true);
  expect(r.otraVez).toEqual({ ok: false, motivo: 'ya-archivado' });
  expect(r.igual).toBe(true);
  expect(r.archivo).toEqual({ anios: [2025], ver: { 2025: 1 }, borrar: [] });
  expect(r.guardados).toBe(1);
});

test('k. rendimiento: diario() con datos ×3 tarda menos de 15 ms', async ({ cmPage }) => {
  await preparar(cmPage);
  const ar = await tresAnios(cmPage, 'perf');
  expect(ar.r1.ok && ar.r2.ok).toBe(true);
  const r = await cmPage.evaluate(() => {
    CMAnual.diario(S);   // en caliente
    const t0 = performance.now();
    let d;
    for (let i = 0; i < 10; i++) d = CMAnual.diario(S);
    const ms = (performance.now() - t0) / 10;
    let dias = 0; [S.habitTrackers, S.habitosArchivados].forEach(R => Object.values(R).forEach(l => l.forEach(h => { dias += Object.keys(h.days).length; })));
    return { ms, tx: S.transactions.length, dias, txD: d.transactions.length };
  });
  console.log('diario() promedio:', r.ms.toFixed(2), 'ms —', r.tx, 'movimientos,', r.dias, 'días de hábitos; el diario lleva', r.txD, 'movimientos');
  expect(r.tx).toBe(3000);
  expect(r.dias).toBeGreaterThanOrEqual(10000);
  expect(r.ms).toBeLessThan(15);
});
