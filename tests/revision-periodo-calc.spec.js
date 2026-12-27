'use strict';
// Núcleo de las Revisiones unificadas (revision-periodo-calc.js). Puro, sin navegador. Todos los datos son inventados.
const { test, expect } = require('@playwright/test');
const P = require('../revision-periodo-calc.js');
const R = require('../reportes.js');
const C = require('../revision-semanal-calc.js');
const SU = require('../sueno-stats.js');

// ── Datos inventados con semilla fija ──
function armar(desde, hasta, k = 1) {
  let s = 12345; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const hm = m => String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(Math.floor(m % 60)).padStart(2, '0');
  const S = { habitTrackers: {}, goals: {}, sleepLog: {}, workoutLog: {}, comidas: { alimentos: [{ id: 'a', sana: true }, { id: 'b', sana: false }], registro: {} },
    pomodoroHistory: [], foco: { dias: {}, pantalla: {}, chequeos: [] }, transactions: [], accounts: [{ id: 'c1', type: 'bank', balance: 900000, name: 'Banco' }, { id: 'i1', type: 'invest', balance: 500000, name: 'Bonos' }],
    accountHistory: [], nwHistory: [], budgets: {}, carteraTx: [], cardCharges: [], cards: [], aprendizajes: [], monthlyGoals: {}, revisionSemanal: {}, txnCategories: {},
    quarterlyObjectives: { activePeriod: 't4-2026', periods: [{ id: 't4-2026', objectives: [{ id: 1, text: 'Estudiar 100 h', done: false, link: { type: 'estudio', target: 100 } }, { id: 2, text: 'A mano', done: true }] }] },
    principios: { categorias: [{ id: 'k1', nombre: 'Carrera', seccion: 'Conocimiento' }], objetivos: [] },
    sgc: { finales: [] }, lawProgress: { years: [{ subjects: [{ done: true, grade: 8, doneAt: desde }, { done: false }] }] },
    reportes: { items: {}, config: {} } };
  ['vida', 'salud', 'conocimiento', 'finanzas', 'ia'].forEach(sec => { S.habitTrackers[sec] = []; for (let i = 0; i < 2 * k; i++) S.habitTrackers[sec].push({ id: sec + i, name: 'Hábito ' + sec + ' ' + i, days: {} }); });
  let n = 0;
  for (let f = desde; f <= hasta; f = R.repSumarDias(f, 1)) {
    Object.values(S.habitTrackers).forEach(l => l.forEach(h => { const u = rnd(); h.days[f] = u < 0.6 ? 'done' : u < 0.7 ? 'partial' : u < 0.8 ? 'rest' : 'missed'; }));
    S.goals[f] = []; for (let i = 0; i < 4 * k; i++) S.goals[f].push({ id: 'g' + (n++), text: i === 0 ? 'Llamar al contador' : 'Meta ' + i, done: i === 0 ? false : rnd() < 0.6, debo: i < 2, time: i === 1 ? '10:00' : null });
    const bed = 1440 + Math.floor(rnd() * 120) - 30, dur = 340 + Math.floor(rnd() * 160);
    S.sleepLog[f] = { bedtime: hm(bed), waketime: hm(bed + dur), hours: dur / 60 };
    if (rnd() < 0.5) S.workoutLog[f] = { sentadilla: [{ reps: 5, weight: 80 }] };
    S.comidas.registro[f] = { almuerzo: { a: { ok: true }, b: { ok: rnd() < 0.5 } } };
    for (let i = 0; i < 3 * k; i++) if (rnd() < 0.6) S.pomodoroHistory.push({ id: 'p' + (n++), date: f, minutes: 25 });
    S.foco.dias[f] = { atencion: 1 + Math.floor(rnd() * 5), energia: 1 + Math.floor(rnd() * 5), repetir: rnd() < 0.3 ? ['Estudiar sin celular'] : [], noRepetir: rnd() < 0.3 ? ['Celular en la cama'] : [] };
    for (let i = 0; i < 5 * k; i++) S.transactions.push({ id: 't' + (n++), type: 'expense', amount: 1000 + Math.floor(rnd() * 9000), date: f, category: rnd() < 0.5 ? 'food' : 'transport', verdict: rnd() < 0.4 ? (rnd() < 0.3 ? 'bad' : 'good') : undefined, currency: 'ARS' });
    if (f.endsWith('-05')) S.transactions.push({ id: 't' + (n++), type: 'income', amount: 900000 * k, date: f, category: 'salary' });
    if (f.endsWith('-01')) { S.budgets[f.slice(0, 7)] = { fixed: [{ v1: 1, v2: 1, v3: 200000, category: 'food' }], reserved: [{ amount: 300000, category: 'transport' }] }; }
    S.accountHistory.push({ date: f, accountId: 'c1', balance: 800000 + n % 1000 }, { date: f, accountId: 'i1', balance: 500000 });
    S.nwHistory.push({ date: f, value: 1300000 + n, c: 1 });
  }
  return S;
}
const congelar = o => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(congelar); } return o; };
const fila = (x, id) => x.indicadores.find(f => f.id === id);
const datos = (S, hoy) => ({ hoy, cuentas: S.accounts, nwHistory: S.nwHistory, accountHistory: S.accountHistory, transactions: S.transactions, carteraTx: S.carteraTx, budgets: S.budgets, fondosMes: {}, creditoUsado: null,
  config: S.reportes.config, cardCharges: S.cardCharges, cards: [], lawProgress: S.lawProgress, finales: S.sgc.finales, pomodoroHistory: S.pomodoroHistory, studyDays: {}, foco: S.foco, sleepLog: S.sleepLog, workoutLog: S.workoutLog });

const BASE = congelar(armar('2025-07-01', '2026-12-26'));
const HOY = '2027-01-03';

for (const [periodo, clave, dias] of [['mensual', '2026-11', 30], ['trimestral', '2026-T4', 92], ['semestral', '2026-S2', 184], ['anual', '2026', 365]]) {
  test(periodo + ': devuelve las 8 secciones sin tocar el estado', () => {
    const x = P.rpRevision(BASE, periodo, clave, HOY);
    expect(x.diasTotales).toBe(dias);
    for (const k of ['resumen', 'indicadores', 'lecturaPorArea', 'plata', 'evolucion', 'compromisos', 'energiaFoco', 'aprendizajes', 'sugerencias', 'preguntas', 'cierre']) expect(x[k], k).toBeTruthy();
    expect(x.resumen.serie.length).toBe(dias);
    expect(x.resumen.indice.valor).toBeGreaterThan(0);
    expect(x.resumen.tramos.dias).toBe({ mensual: 7, trimestral: 14, semestral: 28, anual: 28 }[periodo]);
    expect(fila(x, 'gasto').serie12.length).toBe(12);
    expect(x.evolucion.habitos.length).toBe(10);
    expect(x.compromisos.arrastradas[0].texto).toBe('Llamar al contador');
    expect(x.energiaFoco.cruceSueno.aviso).toBe('Coincide, no causa');
  });

  test(periodo + ': igual que Reportes y que la semanal', () => {
    const x = P.rpRevision(BASE, periodo, clave, HOY), rg = R.repRango(periodo, clave), ant = R.repRango(periodo, R.repAnterior(periodo, clave)), D = datos(BASE, HOY);
    const e = R.repKpiEconomia(D, rg, ant), con = R.repKpiConocimiento(D, rg, ant), su = R.repKpiSueno(D, rg, ant), fo = R.repFoco(D, rg, ant, {});
    expect(x.plata.gasto).toBe(e.gastos.valor);
    // 2025 arranca en julio: el año anterior está a medias y no se compara.
    expect(x.plata.gastoAnterior).toBe(periodo === 'anual' ? null : e.gastos.anterior);
    expect(fila(x, 'gasto').actual).toBe(e.gastos.valor);
    expect(fila(x, 'ahorro').actual).toBe(e.tasaAhorro.valor);
    expect(fila(x, 'inutil').actual).toBe(e.utilidad.valor);
    expect(fila(x, 'cobertura').actual).toBe(e.cobertura.valor);
    expect(fila(x, 'patrimonio').actual).toBe(e.patrimonio.valor);
    expect(fila(x, 'presupuesto').actual).toBe(e.presupuesto.valor);
    for (const ex of e.presupuesto.excedidas || []) expect(x.plata.presupuesto.porCategoria.find(c => c.id === ex.categoria).tope).toBe(ex.presupuesto);
    expect(fila(x, 'estudio').actual).toBe(con.horasEstudio.valor);
    expect(fila(x, 'estudio').actual).toBe(C.rsEstudio(BASE.pomodoroHistory, rg).horas);
    expect(con.rachaEstudio.valor).toBe(0);   // sin hábito de estudio: la fila no sale
    expect(fila(x, 'racha')).toBeUndefined();
    expect(fila(x, 'wake').actual).toBe(su.levantarse.valor);
    expect(fila(x, 'regularidad').actual).toBe(su.regularidad.valor);
    expect(fila(x, 'sueno').actual).toBe(Math.round(su.horas.valor * 60));
    expect(fila(x, 'sueno').actual).toBe(C.rsSueno(BASE.sleepLog, rg).minutos);
    expect(fila(x, 'bed').actual).toBe(su.acostarse.valor);
    expect(fila(x, 'atencion').actual).toBe(fo.atencion.valor);
    expect(fila(x, 'energia').actual).toBe(fo.energia.valor);
    expect(fila(x, 'habitos').actual).toBeCloseTo(C.rsHabitos(BASE.habitTrackers, rg).pct, 9);
    expect(fila(x, 'metas').actual).toBeCloseTo(C.rsMetas(BASE.goals, rg).pct, 9);
    expect(fila(x, 'debo').actual).toBeCloseTo(C.rsDeboSemana(BASE.goals, rg).pct, 9);
    expect(fila(x, 'entrenos').actual).toBe(C.rsEntreno(BASE.workoutLog, rg).sesiones);
    expect(fila(x, 'comida').actual).toBeCloseTo(C.rsComidaSana(BASE.comidas, rg).pct, 9);
    const rep = R.repHabitos(BASE.habitTrackers, rg);
    for (const h of x.evolucion.habitos) expect(h.puntos).toBe(rep.find(r => r.id === h.id).puntos);
    const m = C.rsMetas(BASE.goals, rg), comps = [C.rsHabitos(BASE.habitTrackers, rg).pct, m.sinDebo.pct, m.debo.pct];
    expect(x.resumen.indice.valor).toBe(C.rsIndice(comps));
    // El índice de cada día es el mismo de la semanal.
    const sem = C.rsSemana(R.repSumarDias(rg.desde, 20));
    for (const d of C.rsDias({ habitTrackers: BASE.habitTrackers, goals: BASE.goals }, sem, {})) {
      const mio = x.resumen.serie.find(y => y.fecha === d.fecha); if (mio) expect(mio.idx, d.fecha).toBe(d.idx);
    }
  });

  test(periodo + ': sin datos no inventa nada', () => {
    const x = P.rpRevision({}, periodo, clave, HOY);
    expect(x.resumen.indice.valor).toBeNull();
    expect(x.resumen.hallazgo).toBeNull();
    expect(x.resumen.queCambio).toBeNull();
    expect(x.resumen.tramos).toBeNull();
    expect(x.indicadores.filter(f => f.actual != null && f.id !== 'finales').map(f => f.id)).toEqual([]);
    expect(x.sugerencias).toEqual({ man: [], cam: [], pro: [] });
    expect(x.cierre.hechas).toBe(0);
  });
}

test('en curso: las tasas no cuentan hoy, las sumas sí, y el anterior se recorta', () => {
  const S = armar('2026-09-01', '2026-11-10');
  const x = P.rpRevision(S, 'mensual', '2026-11', '2026-11-10');
  expect(x.enCurso).toBe(true);
  expect(x.diasPasados).toBe(10);
  expect(x.comparaCon.rango).toEqual({ desde: '2026-10-01', hasta: '2026-10-10' });
  const cerr = { desde: '2026-11-01', hasta: '2026-11-09' };
  expect(fila(x, 'habitos').actual).toBeCloseTo(C.rsHabitos(S.habitTrackers, cerr).pct, 9);
  expect(fila(x, 'metas').actual).toBeCloseTo(C.rsMetas(S.goals, cerr).pct, 9);
  expect(fila(x, 'estudio').actual).toBe(C.rsEstudio(S.pomodoroHistory, { desde: '2026-11-01', hasta: '2026-11-10' }).horas);
  expect(fila(x, 'habitos').vsAnterior.valor).toBeCloseTo(C.rsHabitos(S.habitTrackers, { desde: '2026-10-01', hasta: '2026-10-09' }).pct, 9);
  expect(x.resumen.serie.filter(d => d.fecha >= '2026-11-10' && d.idx != null)).toEqual([]);
});

test('a medias: si el dato empezó a mitad del período anterior no se compara', () => {
  const S = armar('2026-10-15', '2026-11-30');
  const x = P.rpRevision(S, 'mensual', '2026-11', HOY);
  for (const id of ['habitos', 'gasto', 'sueno', 'estudio']) {
    expect(fila(x, id).vsAnterior.tono, id).toBe('na');
    expect(fila(x, id).vsAnterior.valor, id).toBeNull();
    expect(fila(x, id).vsAnterior.motivo, id).toContain('a medias');
    expect(fila(x, id).vsPrevios, id).toBeNull();
  }
  expect(x.plata.gastoAnterior).toBeNull();
  expect(x.resumen.indice.anterior).toBeNull();
});

test('año bisiesto: febrero de 2028 tiene 29 días y el año 366', () => {
  const S = armar('2028-01-01', '2028-03-05');
  const f = P.rpRevision(S, 'mensual', '2028-02', '2028-03-05');
  expect(f.diasTotales).toBe(29);
  expect(f.resumen.serie.at(-1).fecha).toBe('2028-02-29');
  expect(f.evolucion.habitos[0].dias.length).toBe(29);
  expect(P.rpRevision(S, 'anual', '2028', '2029-01-02').diasTotales).toBe(366);
});

test('quiebre y hallazgo: solo si los datos lo sostienen', () => {
  const S = armar('2026-10-01', '2026-11-30');
  Object.keys(S.goals).forEach(f => { if (f >= '2026-11-01') S.goals[f].forEach(g => { g.done = f < '2026-11-16'; }); });
  Object.values(S.habitTrackers).forEach(l => l.forEach(h => Object.keys(h.days).forEach(f => { if (f >= '2026-11-01') h.days[f] = f < '2026-11-16' ? 'done' : 'missed'; })));
  const x = P.rpRevision(S, 'mensual', '2026-11', HOY);
  expect(x.resumen.quiebre).toEqual({ fecha: '2026-11-16', antes: 100, despues: 0, partes: ['Hábitos', 'Metas sin DEBO', 'DEBO'], afuera: [] });
  expect(x.resumen.hallazgo.texto).toContain('se partió en dos el 16/11');
  expect(x.resumen.queCambio.entre).toBe('quiebre');
});

test('un año archivado y sin cargar se dice, no da cero', () => {
  const S = armar('2026-01-01', '2026-03-31');
  const x = P.rpRevision(S, 'anual', '2025', HOY, { aniosFaltantes: [2025] });
  expect(x.sinCargar.anios).toEqual([2025]);
  expect(x.resumen).toBeUndefined();
  const y = P.rpRevision(S, 'mensual', '2026-01', HOY, { aniosFaltantes: [2025] });
  expect(fila(y, 'gasto').vsAnterior.motivo).toContain('2025');
  expect(fila(y, 'gasto').serie12[0].v).toBeNull();
});

test('plata: sin reintegros, sin ventas de cartera como gasto, sin dólares', () => {
  const S = armar('2026-10-01', '2026-11-30');
  const antes = P.rpRevision(S, 'mensual', '2026-11', HOY).plata.gasto;
  S.transactions.push({ id: 'x1', type: 'expense', amount: 5000, date: '2026-11-10', category: 'invest' },
    { id: 'x2', type: 'expense', amount: 70, date: '2026-11-10', category: 'food', currency: 'USD' },
    { id: 'x3', type: 'expense', amount: 3000, date: '2026-11-10', category: 'food' }, { id: 'x4', type: 'income', amount: 3000, date: '2026-11-12', refundOf: 'x3' });
  expect(P.rpRevision(S, 'mensual', '2026-11', HOY).plata.gasto).toBe(antes);
});

test('preguntas, promesas y cierre leen S.reportes sin completarlo', () => {
  const S = armar('2026-10-01', '2026-11-30');
  S.reportes.config.preguntas = [{ id: 'q1', periodo: 'mensual', texto: '¿Qué prometí?', orden: 1 }];
  S.reportes.items['mensual:2026-10'] = { respuestas: { q1: { pregunta: '¿Qué prometí?', texto: 'Dormir' } } };
  S.reportes.items['mensual:2026-11'] = { respuestas: { q1: { pregunta: '¿Qué prometí?', texto: 'Entrenar' } }, promesas: [{ id: 'a', text: 'Uno', done: true }, { id: 'b', text: 'Dos' }], lmi: 'Rendir', cerradaEl: '2026-12-01' };
  congelar(S);
  const x = P.rpRevision(S, 'mensual', '2026-11', HOY);
  expect(x.preguntas.lista[0]).toMatchObject({ texto: 'Entrenar', anterior: { texto: 'Dormir' } });
  expect(x.compromisos.promesas.propias).toMatchObject({ hechas: 1, total: 2 });
  expect(x.resumen.indice.comps.map(c => c.nombre)).toEqual(['Hábitos', 'Metas sin DEBO', 'DEBO', 'Promesas']);
  expect(x.cierre.cerradaEl).toBe('2026-12-01');
  expect(P.rpPeriodos(S, 'mensual', '2026-11-30').map(p => [p.clave, p.cerrada])).toEqual([['2026-10', false], ['2026-11', true]]);
});

// Tope holgado a propósito (la máquina puede estar ocupada): solo caza algo muy roto. La medición fina (meta 150 ms) es
// `node tests/revision-periodo-medir.js`.
test('un año entero con datos ×3 no se dispara en tiempo', () => {
  const S = armar('2026-01-01', '2026-12-31', 3);   // un año con el triple de registros por día
  P.rpRevision(S, 'anual', '2026', HOY);   // calentamiento
  const t = [];
  for (let i = 0; i < 5; i++) { const a = performance.now(); P.rpRevision(S, 'anual', '2026', HOY); t.push(performance.now() - a); }
  const med = t.sort((a, b) => a - b)[2];
  console.log('anual, un año ×3: ' + Math.round(med) + ' ms (' + S.transactions.length + ' movimientos)');
  expect(med).toBeLessThan(1500);
});

test('plata: el recorte de movimientos da lo mismo que la lista entera (reintegros de compras en cuotas y tardíos)', () => {
  const S = armar('2026-06-01', '2026-12-26');
  S.cardCharges.push({ id: 'ch1', cardId: 'k', date: '2026-07-15', amount: 90000, installments: 6, category: 'food', firstMonth: '2026-07' });
  for (const m of ['07', '08', '09', '10', '11', '12']) S.transactions.push({ id: 'cc:ch1:2026-' + m, type: 'expense', amount: 15000, date: m === '07' ? '2026-07-15' : '2026-' + m + '-01', category: 'food', cardChargeId: 'ch1', name: 'Compra (1/6)' });
  S.transactions.push({ id: 'viejo', type: 'expense', amount: 8000, date: '2026-07-20', category: 'food' },
    { id: 'r1', type: 'income', amount: 30000, date: '2026-12-20', refundOf: 'ch1' }, { id: 'r2', type: 'income', amount: 8000, date: '2026-12-21', refundOf: 'viejo' });
  const D = datos(S, HOY);
  let restado = 0;
  for (const mk of ['2026-07', '2026-09', '2026-11']) {
    const rg = R.repRango('mensual', mk), x = P.rpRevision(S, 'mensual', mk, HOY), e = R.repKpiEconomia(D, rg, R.repRango('mensual', R.repAnterior('mensual', mk)));
    expect(x.plata.gasto, mk).toBe(e.gastos.valor);
    expect(x.plata.sinCuotas, mk).toBe(R.repGastos(D, rg, true).total);
    expect((fila(x, 'cobertura') || { actual: null }).actual, mk).toBe(e.cobertura.valor);
    restado += R.repGastos(Object.assign({}, D, { transactions: D.transactions.filter(t => !t.refundOf) }), rg, false).total - x.plata.gasto;
  }
  expect(restado).toBeGreaterThan(0);   // los reintegros de diciembre efectivamente restan en meses anteriores
});

// ── Arreglos de la verificación ciega ──
// fechas(desde, hasta, fn) → { fecha: fn(fecha, i) } (sin las que devuelven undefined)
function fechas(desde, hasta, fn) {
  const o = {}; let i = 0;
  for (let f = desde; f <= hasta; f = R.repSumarDias(f, 1), i++) { const v = fn(f, i); if (v !== undefined) o[f] = v; }
  return o;
}
const cada = (desde, hasta, fn) => Object.entries(fechas(desde, hasta, fn)).map(([, v]) => v);
const gastoDe = (f, amount) => ({ id: 'g' + f, type: 'expense', amount, date: f, category: 'food' });
const estudioDe = (f, minutes) => ({ id: 'e' + f, date: f, minutes });
const habito = (id, days) => ({ id, name: id, days });
const noHayRaros = x => {
  const malos = [];
  (function ver(v, p) {
    if (v === undefined || (typeof v === 'number' && !isFinite(v)) || (typeof v === 'string' && /NaN|undefined|Infinity|\[object/.test(v))) malos.push(p);
    else if (v && typeof v === 'object') Object.entries(v).forEach(([k, z]) => ver(z, p + '.' + k));
  })(x, 'x');
  return malos;
};

test('F1: las frases de hábitos solo afirman lo que los datos sostienen', () => {
  const de = (fn) => fechas('2026-11-01', '2026-11-30', fn);
  const S = { habitTrackers: { vida: [
    habito('medias', de(() => 'partial')),
    habito('pocos', de((f, i) => (i === 0 ? 'done' : i < 3 ? 'missed' : 'rest'))),
    habito('casi', de((f, i) => (i < 2 ? 'missed' : 'done'))),
    habito('nueve', de((f, i) => (i < 9 ? 'done' : 'rest'))),
  ] } };
  const l = Object.fromEntries(P.rpRevision(S, 'mensual', '2026-11', '2026-12-15').evolucion.habitos.map(h => [h.id, h.lectura]));
  expect(l.medias).not.toMatch(/sin una sola falta|casi perfecto/i);
  expect(l.pocos).not.toMatch(/casi perfecto|no está funcionando/i);
  expect(l.casi).toMatch(/casi perfecto/i);
  expect(l.nueve).not.toMatch(/casi perfecto/i);
});

test('F1: «más que ningún otro» solo si es estrictamente el mayor de todos', () => {
  const de = (fn) => fechas('2026-11-01', '2026-11-30', fn);
  const why = habitos => P.rpRevision({ habitTrackers: { vida: habitos } }, 'mensual', '2026-11', '2026-12-15').sugerencias.man.map(s => s.why).join(' | ');
  expect(why([habito('a', de(() => 'done')), habito('b', de(() => 'done'))])).not.toMatch(/ningún otro/);
  // El nuevo (5 días posibles, 100 %) no entra en las sugerencias pero sí cuenta para «ningún otro».
  expect(why([habito('viejo', de((f, i) => (i === 0 ? 'missed' : 'done'))), habito('nuevo', de((f, i) => (i < 25 ? 'rest' : 'done')))])).not.toMatch(/ningún otro/);
  expect(why([habito('a', de(() => 'done')), habito('b', de((f, i) => (i === 0 ? 'missed' : 'done')))])).toMatch(/ningún otro/);
});

const PAREJO = { transactions: cada('2026-08-01', '2026-12-05', f => gastoDe(f, 1000)), pomodoroHistory: cada('2026-08-01', '2026-12-05', f => estudioDe(f, 60)) };

test('F2: en curso, el promedio de los previos usa la misma cantidad de días', () => {
  const x = P.rpRevision(PAREJO, 'mensual', '2026-12', '2026-12-05');
  expect(fila(x, 'gasto').vsPrevios).toMatchObject({ promedio: 5000, delta: 0 });
  expect(fila(x, 'estudio').vsPrevios).toMatchObject({ promedio: 5, delta: 0 });
  // Sin datos en los primeros días de uno de los previos: no hay promedio.
  const S = { transactions: PAREJO.transactions.filter(t => t.date >= '2026-09-12') };
  expect(fila(P.rpRevision(S, 'mensual', '2026-12', '2026-12-05'), 'gasto').vsPrevios).toBeNull();
});

test('F3: el mes incompleto no compite como mejor mes', () => {
  const x = P.rpRevision(PAREJO, 'mensual', '2026-12', '2026-12-05');
  const g = fila(x, 'gasto').mejorMes;
  expect(g.mes).not.toBe('2026-12');
  expect(g.excluidos).toContain('2026-12');
  const h = P.rpRevision({ habitTrackers: { vida: [habito('a', fechas('2026-10-01', '2026-12-04', (f, i) => (f >= '2026-12-01' ? 'done' : i % 3 ? 'done' : 'missed')))] } }, 'trimestral', '2026-T4', '2026-12-05');
  expect(fila(h, 'habitos').mejorMes.mes).not.toBe('2026-12');
  expect(fila(h, 'habitos').mejorMes.excluidos).toContain('2026-12');
  expect(h.resumen.hallazgo.texto).toMatch(/sin contar diciembre/i);
});

test('F4: con una base insignificante no hay porcentaje ni hallazgo', () => {
  const S = {
    // Base de 10 pesos con registros suficientes (10 contra 20): la corta la base mínima, no los «pocos registros».
    transactions: cada('2026-10-01', '2026-10-10', f => gastoDe(f, 1)).concat(cada('2026-11-01', '2026-11-20', f => gastoDe(f, 5000))),
    pomodoroHistory: [estudioDe('2026-10-02', 6)].concat(cada('2026-11-01', '2026-11-20', f => estudioDe(f, 120))),
    workoutLog: Object.assign({ '2026-10-02': { a: [{ reps: 5 }] } }, fechas('2026-11-01', '2026-11-20', () => ({ a: [{ reps: 5 }] }))),
  };
  const x = P.rpRevision(S, 'mensual', '2026-11', '2026-12-15');
  for (const id of ['gasto', 'estudio', 'entrenos']) {
    const c = fila(x, id).vsAnterior;
    expect(c.pct, id).toBeNull();
    expect(c.delta, id).toBeGreaterThan(0);
    expect(c.baseMinima, id).toBe(true);
  }
  expect((x.resumen.hallazgo || { texto: '' }).texto).not.toMatch(/Gasto|estudio|Entrenos/i);
  expect(x.lecturaPorArea.Finanzas.empeoro).toBeNull();
});

test('F5: el índice solo se compara si los dos períodos tienen las mismas partes', () => {
  const S = { habitTrackers: { vida: [habito('a', fechas('2026-10-01', '2026-11-30', (f, i) => (i % 2 ? 'done' : 'missed')))] },
    goals: fechas('2026-11-01', '2026-11-30', f => [{ id: f, text: 'x', done: true }]) };
  const i = P.rpRevision(S, 'mensual', '2026-11', '2026-12-15').resumen.indice;
  expect(i.valor).not.toBeNull();
  expect(i.delta).toBeNull();
  expect(i.anterior).toBeNull();
  expect(i.motivoAnterior).toBeTruthy();
});

test('F5: promesas en período en curso y en el anterior recortado', () => {
  const S = { habitTrackers: { vida: [habito('a', fechas('2026-10-01', '2026-12-03', () => 'done'))] },
    reportes: { items: { 'mensual:2026-11': { promesas: [{ id: 1, text: 'vieja', done: true }] }, 'mensual:2026-12': { promesas: [{ id: 2, text: 'nueva', done: false }] } } } };
  const comps = x => x.resumen.indice.comps.map(c => c.nombre);
  const x = P.rpRevision(S, 'mensual', '2026-12', '2026-12-04');
  expect(comps(x)).toEqual(['Hábitos']);                       // sin marcar y con el mes abierto: no cuenta
  expect(x.resumen.indice.delta).toBe(0);                       // el noviembre recortado no usa las promesas de todo noviembre
  expect(x.compromisos.promesas.propias.total).toBe(1);        // la lista se sigue mostrando entera
  expect(fila(x, 'promesas').actual).toBeNull();
  expect(comps(P.rpRevision(S, 'mensual', '2026-12', '2027-01-02'))).toContain('Promesas');   // mes cerrado: cuenta como no cumplida
});

test('F6: un mes sin un solo registro es «sin dato», no cero ni mejora', () => {
  const huecoOct = fn => cada('2026-07-01', '2026-11-30', fn).filter(t => !t.date.startsWith('2026-10'));
  const S = { transactions: huecoOct(f => gastoDe(f, 1000)).concat([{ id: 'i', type: 'income', amount: 900000, date: '2026-10-05' }]),
    pomodoroHistory: huecoOct(f => estudioDe(f, 60)), workoutLog: fechas('2026-07-01', '2026-11-30', f => (f.startsWith('2026-10') ? undefined : { a: [{ reps: 5 }] })) };
  const nov = P.rpRevision(S, 'mensual', '2026-11', '2026-12-15');
  for (const id of ['gasto', 'estudio', 'entrenos']) {
    expect(fila(nov, id).vsAnterior.delta, id).toBeNull();
    expect(fila(nov, id).serie12.find(p => p.mes === '2026-10').v, id).toBeNull();
    expect(fila(nov, id).vsPrevios, id).toBeNull();
  }
  expect((nov.lecturaPorArea.Finanzas || {}).mejoro || null).toBeNull();
  expect(nov.plata.gastoAnterior).toBeNull();
  const oct = P.rpRevision(S, 'mensual', '2026-10', '2026-12-15');
  expect(fila(oct, 'gasto').actual).toBeNull();
  expect((fila(oct, 'ahorro') || { actual: null }).actual).toBeNull();   // hay un ingreso, pero ningún gasto cargado
  expect(oct.plata.gasto).toBeNull();
  // Un trimestre con un mes en blanco: el total se muestra, pero no se compara.
  const t4 = P.rpRevision(S, 'trimestral', '2026-T4', '2027-01-03');
  expect(fila(t4, 'gasto').vsAnterior.delta).toBeNull();
  expect(fila(t4, 'gasto').vsAnterior.motivo).toMatch(/octubre/);
});

test('F7: datos con formas raras no rompen ni dejan «undefined»', () => {
  const casos = [
    { accountHistory: [null], nwHistory: 'x', accounts: {} },
    { goals: { '2026-11-02': { a: 1 }, '2026-11-03': [null] } },
    { reportes: { items: { 'mensual:2026-10': { cambiar: 'texto' }, 'mensual:2026-11': { promesas: [null, { text: 'sin id' }], mantener: {}, aprendizajes: 'x' } } } },
    { quarterlyObjectives: { periods: [null, { id: 't4-2026', objectives: [null, { id: 1 }] }] }, principios: { objetivos: [null], categorias: 'x' } },
    { carteraTx: [{ fecha: '2026-11-03' }], habitTrackers: { vida: [null, { days: null }], salud: {} }, lawProgress: { years: [null] }, sgc: { finales: {} }, budgets: { '2026-11': null }, monthlyGoals: { vida: { '2026-11': 'x' } } },
  ];
  for (const S of casos) for (const [periodo, clave] of [['mensual', '2026-11'], ['trimestral', '2026-T4'], ['anual', '2026']]) {
    const x = P.rpRevision(congelar(S), periodo, clave, '2026-12-15');
    expect(noHayRaros(x), JSON.stringify(S)).toEqual([]);
    expect(Array.isArray(P.rpPeriodos(S, periodo, '2026-12-15'))).toBe(true);
  }
});

// ── Segunda verificación ciega ──
const promesas = (total, hechas) => ({ promesas: Array.from({ length: total }, (_, i) => ({ id: i + 1, text: 'p' + i, done: i < hechas })) });

test('B1: un mes sin marcas cuenta como no cumplido, igual que en la semanal', () => {
  const S = { habitTrackers: { vida: [habito('a', fechas('2026-01-01', '2026-01-31', () => 'done'))] } };
  const x = P.rpRevision(S, 'anual', '2026', '2027-01-02');
  const semanal = C.rsHabitos(S.habitTrackers, { desde: '2026-01-01', hasta: '2026-12-31' }).pct;
  expect(semanal).toBeCloseTo(31 / 365 * 100, 9);
  expect(fila(x, 'habitos').actual).toBeCloseTo(semanal, 9);
  expect(fila(x, 'habitos').serie12[1]).toMatchObject({ mes: '2026-02', v: 0 });
  expect(x.resumen.indice.valor).toBe(Math.round(semanal));
  const h = x.evolucion.habitos[0];
  expect(h.pct).toBeCloseTo(semanal, 9);
  expect(h.lectura).not.toMatch(/sin una sola falta|casi perfecto/i);
  expect(h.lectura).toMatch(/11 meses en 0%/);   // empatados: no se señala uno como «el peor»
  expect(x.sugerencias.man.map(s => s.id)).not.toContain('p_man_a');
});

test('B2: con el mes abierto y promesas pendientes no hay tasa', () => {
  const S = { habitTrackers: { vida: [habito('a', fechas('2026-10-01', '2026-12-30', () => 'done'))] },
    reportes: { items: { 'mensual:2026-10': promesas(5, 4), 'mensual:2026-11': promesas(5, 4), 'mensual:2026-12': promesas(10, 5) } } };
  const x = P.rpRevision(S, 'mensual', '2026-12', '2026-12-31'), p = fila(x, 'promesas');
  expect(p).toMatchObject({ actual: null, motivo: 'Mes en curso', hechas: 5, total: 10, mejorMesExcluidos: ['2026-12'], mejorMesMotivos: { '2026-12': 'sin terminar' } });
  expect(p.vsAnterior).toMatchObject({ delta: null, tono: 'na', motivo: 'Mes en curso' });
  expect((p.mejorMes || {}).mes).not.toBe('2026-12');
  expect(x.resumen.indice.comps.map(c => c.nombre)).toEqual(['Hábitos']);
  // Cerrado: lo pendiente es no cumplido.
  const y = P.rpRevision(S, 'mensual', '2026-12', '2027-01-01');
  expect(fila(y, 'promesas').actual).toBe(50);
  expect(y.resumen.indice.comps.map(c => c.nombre)).toContain('Promesas');
  // Trimestre con el último mes abierto: la tasa sale de los meses terminados y el «N de M» muestra todo.
  const t = fila(P.rpRevision(S, 'trimestral', '2026-T4', '2026-12-31'), 'promesas');
  expect(t).toMatchObject({ actual: 80, hechas: 13, total: 20 });
  // Sin ningún mes cerrado, la fila sale igual para poder mostrar «5 de 10».
  const solo = P.rpRevision({ reportes: { items: { 'mensual:2026-12': promesas(10, 5) } } }, 'mensual', '2026-12', '2026-12-31');
  expect(fila(solo, 'promesas')).toMatchObject({ actual: null, hechas: 5, total: 10 });
});

// Octubre contra noviembre con hábitos y, según el caso, sueño o entrenos.
function dosMeses(hab, extra) {
  const S = { habitTrackers: { vida: [habito('a', fechas('2026-10-01', '2026-11-30', f => hab(+f.slice(8), f > '2026-11') ? 'done' : 'missed'))] } };
  return Object.assign(S, extra);
}
const lectura = S => P.rpRevision(S, 'mensual', '2026-11', '2027-01-02').lecturaPorArea;

// Hábitos repartidos (sin quiebre): de 19 % a 50 %, o de 52 % a 50 %. Entrenos de 4 a 7.
const gym = () => fechas('2026-10-01', '2026-11-30', f => ((f > '2026-11' ? [2, 6, 10, 14, 18, 22, 26] : [3, 10, 17, 24]).includes(+f.slice(8)) ? { s: [{ reps: 1 }] } : undefined));
const cambios = S => { const h = P.rpRevision(S, 'mensual', '2026-11', '2027-01-02').resumen.hallazgo; expect(h && h.tipo).toBe('cambios'); return h.datos; };

test('B3: acostarse 3 horas más tarde pesa más que 2 puntos de hábitos', () => {
  const S = dosMeses((d, nov) => d % 2 === 0 || (!nov && d === 1), { workoutLog: gym(),
    sleepLog: fechas('2026-10-01', '2026-11-30', f => (f > '2026-11' ? { bedtime: '02:00', waketime: '10:00' } : { bedtime: '23:00', waketime: '07:00' })) });
  expect(cambios(S).empeoro.id).toBe('bed');
});

test('B3: +31 puntos de hábitos pesan más que entrenos de 4 a 7', () => {
  const S = dosMeses((d, nov) => (nov ? d % 2 === 0 : d % 5 === 0), { workoutLog: gym(), transactions: cada('2026-10-01', '2026-11-30', f => gastoDe(f, f < '2026-11' ? 1000 : 1100)) });
  expect(cambios(S).mejoro.id).toBe('habitos');
});

test('B3: si dos cambios pesan casi lo mismo no hay «el que más»', () => {
  // Hábitos +31 puntos y metas +34: los dos en Vida, a menos de un 10 % uno del otro.
  const S = dosMeses((d, nov) => (nov ? d <= 15 : d <= 6), {
    goals: fechas('2026-10-01', '2026-11-30', f => [{ id: f, text: 'm', done: +f.slice(8) <= (f > '2026-11' ? 17 : 7) }]) });
  expect(lectura(S).Vida.mejoro).toBeNull();
});

test('B4: mejor y peor mes del índice solo entre meses con las mismas partes', () => {
  const S = { habitTrackers: { vida: [habito('a', fechas('2026-10-01', '2026-12-31', f => (+f.slice(8) % 10 < (f < '2026-11' ? 6 : 9) ? 'done' : 'missed')))] },
    goals: fechas('2026-11-01', '2026-11-30', f => [{ id: f, text: 'a', done: false, debo: true }, { id: f + 'b', text: 'b', done: false }]) };
  const x = P.rpRevision(S, 'trimestral', '2026-T4', '2027-01-02');
  expect(x.resumen.porMes.mejor.mes).toBe('2026-12');
  expect(x.resumen.porMes.peor.mes).toBe('2026-10');
  expect(x.resumen.porMes.otrasPartes).toEqual(['2026-11']);
  expect(x.resumen.hallazgo.texto).toMatch(/noviembre.*otras partes/i);
  expect(x.evolucion.peorTramo).toBe('Octubre');
  // Sin dos meses comparables no se nombra ninguno y se dice por qué.
  const T = { habitTrackers: { vida: [habito('a', fechas('2026-10-01', '2026-11-30', f => (+f.slice(8) % 2 ? 'done' : 'missed')))] }, goals: S.goals };
  const y = P.rpRevision(T, 'trimestral', '2026-T4', '2026-12-01');
  expect(y.resumen.porMes.mejor).toBeNull();
  expect(y.resumen.porMes.motivo).toMatch(/mismas partes/);
  expect((y.resumen.hallazgo || {}).tipo).not.toBe('meses');
  expect(y.evolucion.mejorTramo).toBeNull();
});

test('B5: un mes casi sin gastos no se compara contra uno con muchos', () => {
  const S = { transactions: cada('2026-09-01', '2026-10-31', f => gastoDe(f, 1000)).concat([gastoDe('2026-11-01', 500)]) };
  const x = P.rpRevision(S, 'mensual', '2026-11', '2027-01-02'), g = fila(x, 'gasto');
  expect(g.actual).toBe(500);
  expect(g.vsAnterior).toMatchObject({ delta: null, pct: null, tono: 'na' });
  expect(g.vsAnterior.motivo).toMatch(/pocos registros/i);
  expect((g.mejorMes || {}).mes).not.toBe('2026-11');
  expect(x.plata.gastoAnterior).toBeNull();
});

test('B3: una hora menos de sueño se nombra aunque el horario se corra lo mismo', () => {
  const S = dosMeses(d => d % 2 === 0, { workoutLog: gym(),
    sleepLog: fechas('2026-10-01', '2026-11-30', f => ({ bedtime: f > '2026-11' ? '00:00' : '23:00', waketime: '07:30' })) });
  expect(lectura(S).Salud.empeoro.id).toBe('sueno');
});

// ── Delta del índice con partes distintas ──
const indiceDe = (S, clave, hoy) => P.rpRevision(S, 'mensual', clave, hoy).resumen.indice;

test('índice: con partes distintas se comparan las comunes, y el tono sale de esa resta', () => {
  // Hábitos 100 % → 50 %; metas 50 % → 100 %; DEBO 0 % → 100 %. Noviembre tiene además promesas (80 %); diciembre, abiertas.
  const S = { habitTrackers: { vida: [habito('a', fechas('2026-11-01', '2026-12-30', f => (f < '2026-12' || +f.slice(8) % 2 ? 'done' : 'missed')))] },
    goals: fechas('2026-11-01', '2026-12-30', f => [{ id: f, text: 'd', debo: true, done: f >= '2026-12' }, { id: f + 'b', text: 'm', done: true }]),
    reportes: { items: { 'mensual:2026-11': promesas(5, 4), 'mensual:2026-12': promesas(10, 5) } } };
  const i = indiceDe(S, '2026-12', '2026-12-31');
  const partes = ['Hábitos', 'Metas sin DEBO', 'DEBO'];
  expect(i.comps.map(c => c.nombre)).toEqual(partes);
  expect(i.comparado).toMatchObject({ partes, afuera: ['Promesas'] });
  expect(i.anterior).toBe(Math.round((100 + 100 + 0) / 3));   // noviembre sin promesas, no el 70 con ellas
  expect(i.delta).toBe(i.comparado.actual - i.comparado.anterior);
  expect(i.comparado.actual).toBe(i.valor);
  expect(i.tono).toBe('bien');
  expect(i.motivoAnterior).toBeNull();
});

test('índice: el número que se muestra conserva todas sus partes aunque se compare sin alguna', () => {
  // Noviembre sin promesas; diciembre cerrado con promesas en 0 %: el visible baja, la comparación (sin promesas) no.
  const S = { habitTrackers: { vida: [habito('a', fechas('2026-11-01', '2026-12-31', () => 'done'))] },
    goals: fechas('2026-11-01', '2026-12-31', f => [{ id: f, text: 'm', done: true }]),
    reportes: { items: { 'mensual:2026-12': promesas(5, 0) } } };
  const i = indiceDe(S, '2026-12', '2027-01-02');
  expect(i).toMatchObject({ valor: 67, anterior: 100, delta: 0, tono: 'igual' });
  expect(i.comparado).toEqual({ actual: 100, anterior: 100, partes: ['Hábitos', 'Metas sin DEBO'], afuera: ['Promesas'] });
});

test('índice: con una sola parte común no se compara', () => {
  const S = { habitTrackers: { vida: [habito('a', fechas('2026-10-01', '2026-11-30', () => 'done'))] },
    goals: fechas('2026-11-01', '2026-11-30', f => [{ id: f, text: 'm', done: true }]) };
  const i = indiceDe(S, '2026-11', '2026-12-15');
  expect(i).toMatchObject({ anterior: null, delta: null, tono: 'na', comparado: null });
  expect(i.motivoAnterior).toMatch(/mismas partes/);
});

test('índice: con partes idénticas da lo de siempre', () => {
  const S = { habitTrackers: { vida: [habito('a', fechas('2026-10-01', '2026-11-30', f => (f < '2026-11' || +f.slice(8) % 2 ? 'done' : 'missed')))] },
    goals: fechas('2026-10-01', '2026-11-30', f => [{ id: f, text: 'm', done: true }]) };
  const i = indiceDe(S, '2026-11', '2026-12-15');
  expect(i).toMatchObject({ valor: 75, anterior: 100, delta: -25, tono: 'mal', motivoAnterior: null });
  expect(i.comparado).toEqual({ actual: 75, anterior: 100, partes: ['Hábitos', 'Metas sin DEBO'], afuera: [] });
});

test('índice: en curso, el anterior sigue recortado a los mismos días', () => {
  // Noviembre: los 4 primeros días todo hecho, el resto nada. A 5 de diciembre se compara contra esos días.
  const S = { habitTrackers: { vida: [habito('a', fechas('2026-11-01', '2026-12-04', f => (f <= '2026-11-04' || f >= '2026-12' ? 'done' : 'missed')))] },
    goals: fechas('2026-11-01', '2026-12-04', f => [{ id: f, text: 'm', done: true }]),
    reportes: { items: { 'mensual:2026-11': promesas(5, 0), 'mensual:2026-12': promesas(3, 1) } } };
  expect(indiceDe(S, '2026-12', '2026-12-05')).toMatchObject({ valor: 100, anterior: 100, delta: 0, tono: 'igual' });
});

// ── Tercera verificación ciega ──
// n gastos (los primeros n días) de cada mes pedido.
const mesesDeGasto = (...meses) => meses.reduce((out, [mk, n, monto = 1000]) => out.concat(Array.from({ length: n }, (_, i) =>
  Object.assign(gastoDe(mk + '-' + String(i + 1).padStart(2, '0'), monto), { verdict: i % 2 ? 'good' : 'bad' }))), []);
const conIngresos = tx => tx.concat([...new Set(tx.map(t => t.date.slice(0, 7)))].map(m => ({ id: 'i' + m, type: 'income', amount: 100000, date: m + '-01' })));

test('N1: cada mes excluido del mejor mes lleva su motivo real', () => {
  const S = { transactions: conIngresos(mesesDeGasto(['2026-08', 31], ['2026-10', 31], ['2026-11', 2])) };
  const x = P.rpRevision(S, 'mensual', '2026-12', '2026-12-20');
  for (const id of ['gasto', 'ahorro', 'inutil']) {
    const f = fila(x, id);
    expect(f.mejorMesMotivos['2026-11'], id).toBe('pocos registros');
    expect(f.mejorMesMotivos['2026-09'], id).toBe({ gasto: 'sin gastos', ahorro: 'sin ingresos', inutil: 'sin gastos valorados' }[id]);
    expect(f.mejorMesNota, id).toMatch(/noviembre: pocos registros/);
    expect(f.mejorMesNota, id).not.toMatch(/7 días|noviembre[^;]*sin terminar/);
  }
  expect(fila(x, 'gasto').mejorMesMotivos['2026-12']).toBe('sin terminar');
  // En el índice por mes, lo mismo.
  const h = { habitTrackers: { vida: [habito('a', fechas('2026-10-28', '2026-12-31', f => (+f.slice(8) % (f < '2026-12' ? 2 : 3) ? 'done' : 'missed')))] } };
  const y = P.rpRevision(h, 'trimestral', '2026-T4', '2027-01-02');
  expect(y.resumen.porMes.motivos).toEqual({ '2026-10': 'pocos registros' });
  expect(y.resumen.hallazgo.texto).toMatch(/octubre: pocos registros/);
});

test('N2: si el mes con pocos gastos es el anterior, tampoco se compara', () => {
  const S = { transactions: mesesDeGasto(['2026-08', 31], ['2026-09', 30], ['2026-10', 31], ['2026-11', 2, 500], ['2026-12', 31]) };
  const x = P.rpRevision(S, 'mensual', '2026-12', '2027-01-02'), g = fila(x, 'gasto');
  expect(g.vsAnterior).toMatchObject({ delta: null, pct: null, tono: 'na' });
  expect(g.vsAnterior.motivo).toMatch(/pocos registros en el período anterior/i);
  expect(x.plata.gastoAnterior).toBeNull();
  expect(x.plata.categorias.map(c => c.anterior)).toEqual([null]);
  expect(x.sugerencias.pro.map(s => s.id).filter(i => i.startsWith('p_pro_cat_'))).toEqual([]);
  // El promedio de 3 meses saca noviembre; con uno solo que quede, no hay promedio.
  expect(g.vsPrevios).toMatchObject({ promedio: 30500, mesesUsados: ['2026-10', '2026-09'] });
  const T = { transactions: mesesDeGasto(['2026-09', 30], ['2026-10', 2], ['2026-11', 2], ['2026-12', 31]) };
  expect(fila(P.rpRevision(T, 'mensual', '2026-12', '2027-01-02'), 'gasto').vsPrevios).toBeNull();
});

test('N3: pocos registros = menos de la cuarta parte que el otro, si el otro tiene 10 o más', () => {
  const tono = (oct, nov) => fila(P.rpRevision({ transactions: mesesDeGasto(['2026-10', oct], ['2026-11', nov]) }, 'mensual', '2026-11', '2027-01-02'), 'gasto').vsAnterior.tono;
  expect(tono(31, 7)).toBe('na');
  expect(tono(31, 8)).toBe('bien');
  expect(tono(7, 30)).toBe('na');
  expect(tono(9, 2)).toBe('bien');
  // En curso se cuentan los mismos días de los dos.
  const S = { transactions: mesesDeGasto(['2026-10', 31], ['2026-11', 5]) };
  expect(fila(P.rpRevision(S, 'mensual', '2026-11', '2026-11-05'), 'gasto').vsAnterior.tono).toBe('igual');
});

test('N4: el quiebre no sale de que cambien las partes del índice', () => {
  const habitos = fn => ({ vida: [habito('a', fechas('2026-11-01', '2026-11-30', f => (fn(+f.slice(8)) ? 'done' : 'missed')))] });
  const metas = desde => fechas(desde, '2026-11-30', f => [{ id: f, text: 'a', debo: true, done: +f.slice(8) % 2 === 0 }, { id: f + 'b', text: 'b', done: +f.slice(8) % 3 === 0 }]);
  const x = P.rpRevision({ habitTrackers: habitos(d => d % 10), goals: metas('2026-11-15') }, 'mensual', '2026-11', '2027-01-02');
  expect(x.resumen.quiebre).toBeNull();
  expect((x.resumen.hallazgo || {}).tipo).not.toBe('quiebre');
  // Con las mismas partes de los dos lados sí se afirma, y se dice con cuáles.
  const y = P.rpRevision({ habitTrackers: habitos(d => d <= 15), goals: metas('2026-11-01') }, 'mensual', '2026-11', '2027-01-02');
  expect(y.resumen.quiebre).toMatchObject({ fecha: '2026-11-16', partes: ['Hábitos', 'Metas sin DEBO', 'DEBO'], afuera: [] });
});

// ── Cuarta verificación ciega ──
const DOCE = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'].map(m => '2026-' + m);
const anio = S => P.rpRevision(S, 'mensual', '2026-12', '2027-01-02');

test('V4-1: en el mejor mes, «pocos registros» es contra la mediana de los meses terminados', () => {
  // Julio con 60 gastos y once meses con 14: compiten los doce.
  const x = anio({ transactions: conIngresos(mesesDeGasto(...DOCE.map(m => [m, m === '2026-07' ? 30 : 14]), ['2026-07', 30])) });
  for (const id of ['gasto', 'ahorro', 'inutil']) expect(fila(x, id).mejorMesMotivos, id).toEqual({});
  // Control: once meses con 30 y uno con 2: solo ese queda afuera.
  const y = anio({ transactions: conIngresos(mesesDeGasto(...DOCE.map(m => [m, m === '2026-05' ? 2 : 30]))) });
  for (const id of ['gasto', 'ahorro', 'inutil']) expect(fila(y, id).mejorMesMotivos, id).toEqual({ '2026-05': 'pocos registros' });
  // El mes en curso se mide contra la mediana de los mismos días.
  const S = { transactions: mesesDeGasto(['2026-09', 30], ['2026-10', 30], ['2026-11', 30], ['2026-12', 10]) };
  expect(fila(P.rpRevision(S, 'mensual', '2026-12', '2026-12-11'), 'inutil').mejorMesMotivos['2026-12']).toBeUndefined();
});

test('V4-2: el mes sin dato dice qué falta según la medida', () => {
  const tope = { fixed: [{ v1: 1, v2: 1, v3: 50000, category: 'food' }] };
  const tx = mesesDeGasto(['2026-09', 30], ['2026-10', 30], ['2026-12', 30]);
  const S = { transactions: conIngresos(tx).concat({ id: 'i11', type: 'income', amount: 100000, date: '2026-11-01' }),
    budgets: { '2026-09': tope, '2026-11': tope, '2026-12': tope } };
  const x = anio(S), m = (id, mk) => fila(x, id).mejorMesMotivos[mk];
  expect([m('gasto', '2026-11'), m('ahorro', '2026-11'), m('presupuesto', '2026-11'), m('inutil', '2026-11')]).toEqual(['sin gastos', 'sin gastos', 'sin gastos', 'sin gastos valorados']);
  expect(m('presupuesto', '2026-10')).toBe('sin presupuesto');
  expect(fila(x, 'presupuesto').mejorMesNota).toBe('Sin contar octubre: sin presupuesto; noviembre: sin gastos');
  const T = { transactions: conIngresos(mesesDeGasto(['2026-09', 30], ['2026-11', 30])).concat(mesesDeGasto(['2026-10', 30])) };
  expect(fila(P.rpRevision(T, 'mensual', '2026-11', '2027-01-02'), 'ahorro').mejorMesMotivos['2026-10']).toBe('sin ingresos');
});

test('V4-3: si una parte empieza a registrarse dentro del mes, no hay quiebre', () => {
  const habitos = (desde, fn) => ({ vida: [habito('a', fechas(desde, '2026-11-30', f => (f < '2026-11' || fn(+f.slice(8)) ? 'done' : 'missed')))] });
  const metas = (desde, debo, sin = debo) => fechas(debo < sin ? debo : sin, '2026-11-30', f => [].concat(f >= debo ? { id: f, text: 'a', debo: true, done: +f.slice(8) % 2 === 0 } : [],
    f >= sin ? { id: f + 'b', text: 'b', done: +f.slice(8) % 3 === 0 } : []));
  const q = (h, g) => P.rpRevision({ habitTrackers: h, goals: g }, 'mensual', '2026-11', '2027-01-02').resumen.quiebre;
  const cae = d => d <= 15;
  expect(q(habitos('2026-11-01', cae), metas('2026-11-15', '2026-11-15'))).toBeNull();
  expect(q(habitos('2026-11-01', cae), metas('', '2026-10-01', '2026-11-15'))).toBeNull();
  expect(q(habitos('2026-11-10', cae), metas('', '2026-10-01'))).toBeNull();
  // Todas desde el principio (aunque el día 1 del mes esté vacío): se afirma como antes.
  const g = metas('', '2026-10-01'); delete g['2026-11-01'];
  expect(q(habitos('2026-10-01', cae), g)).toMatchObject({ fecha: '2026-11-16', partes: ['Hábitos', 'Metas sin DEBO', 'DEBO'], afuera: [] });
});
