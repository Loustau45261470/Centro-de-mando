// Plata con dos equipos al azar (semilla fija) cruzando el calendario: fondos con condición, meses de presupuesto, cambio de mes y
// 1 de enero con un equipo atrasado. Combinar, en los dos órdenes, da lo mismo que hacer todo en un solo equipo. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');
const { ayudas } = require('./support/plata');
test.skip(({ isMobile }) => isMobile, 'lógica de datos: alcanza con escritorio');

test('300 secuencias al azar de fondos y presupuesto: iguales a un solo equipo', async ({ cmPage: p }) => {
  test.setTimeout(240000);
  await p.evaluate(ayudas);
  const r = await p.evaluate(() => {
    const Real = Date;   // pfCatchUp mira el reloj: cada equipo tiene el suyo
    window.__hoy = '2026-12-15';
    window.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(window.__hoy + 'T12:00:00'); } static now() { return new Real(window.__hoy + 'T12:00:00').getTime(); } };
    window.renderBudget = window.renderBudgetSummary = window.renderCierreMes = () => {};
    let sem = 20261227;
    const azar = () => { sem = (sem * 1103515245 + 12345) % 2147483648; return Math.floor(sem / 65536) / 32768; };
    const uno = l => l[Math.floor(azar() * l.length)];
    const clon = o => JSON.parse(JSON.stringify(o));
    const equipo = (estado, fecha, accion) => H.equipo(estado, fecha, () => { window.__hoy = fecha; accion(); });
    const abrir = () => { ensureBudgetYear(+getActiveDate().slice(0, 4)); applyPendingScheduledExpenses(); materializeCardExpenses(); applyCardAutoPayments(); pfCatchUp(); };
    const cerrarEnero = () => {
      _cmcDraft = { mk: '2027-01', sel: { food: true }, init: true };
      _cmcM = { v: { nuevoMes: '2027-02', mes: '2027-01' }, mk: '2027-01', totalBase: 130000, sugs: [{ tipo: 'sug', cat: 'food', tope: 130000, nuevo: 65000, bad: 0 }] };
      cierreMesCerrar();
    };
    const linea = (id, name, v1) => ({ id, name, category: 'food', unit: 'mes', v1, v2: 1, v3: 1 });
    const dia = n => `2026-12-${String(n).padStart(2, '0')}`;
    const inicial = H.base({
      cards: [], budgets: { '2026-12': { fixed: [linea('2026-12:l1', 'Súper', 100000), linea('2026-12:l2', 'Gimnasio', 30000), linea('2026-12:l3', 'Verdulería', 20000)], reserved: [], auto: false, touched: true } },
      seasonals: [{ id: 's1', name: 'Vacaciones', month: 1, category: 'other', amount: 9000 }, { id: 's2', name: 'Útiles', month: 2, category: 'other', amount: 4000 }], monthClosings: {},
      purchaseFunds: [{ id: 'f1', name: 'Viaje', monthlyAmount: 100, accountId: 'a', createdMonth: '2026-12', condition: { type: 'habito', section: 'salud', habitId: 'h1', threshold: 50 } },
        { id: 'f2', name: 'Bici', monthlyAmount: 70, accountId: 'a', createdMonth: '2026-12', condition: null }], purchaseFundLog: {}, purchaseFundSpends: [],
      habitTrackers: { salud: [{ id: 'h1', name: 'Gym', days: { [dia(1)]: 'done', [dia(2)]: 'done' } }] },
    });
    const conAnio = equipo(inicial, '2026-12-15', () => { ensureBudgetYear(2027); });
    const marcar = (desde, hasta) => () => { for (let i = desde; i <= hasta; i++) S.habitTrackers.salud[0].days[dia(i)] = 'done'; };
    const enDic = (id, f) => () => { const b = S.budgets['2026-12']; f(b, b.fixed.find(l => l.id === id)); _touchBudget(b); };
    const estacionales = f => () => { f(); _syncSeasonalLines(getActiveDate().slice(0, 7)); };
    // [registro que toca (para no pisarse entre equipos), acción, solo con 2027 ya armado]
    const acciones = [
      ['', marcar(3, 14)], ['', marcar(15, 24)], ['', marcar(25, 30)],
      ['l1', enDic('2026-12:l1', (b, l) => { l.v1 = 80000; })],
      ['l2', enDic('2026-12:l2', b => { b.fixed = b.fixed.filter(l => l.name !== 'Gimnasio'); })],
      ['l3', enDic('2026-12:l3', (b, l) => { l.v1 = 25000; })],
      ['s1', estacionales(() => { S.seasonals = S.seasonals.filter(s => s.id !== 's1'); })],
      ['s2', estacionales(() => { S.seasonals.find(s => s.id === 's2').amount = 7000; })],
      ['s3', estacionales(() => { S.seasonals.push({ id: 's3', name: 'Regalos', month: 1, category: 'other', amount: 3000 }); })],
      ['ene', () => { const b = S.budgets['2027-01']; b.fixed.find(l => l.name === 'Súper').v1 = 90000; _touchBudget(b); }, true],
      ['feb', () => { const b = S.budgets['2027-02']; b.skipSeasonal = ['s2']; b.seasonal = (b.seasonal || []).filter(l => l.seasonalId !== 's2'); _touchBudget(b); }, true],
    ];
    const ver = s => JSON.stringify({
      saldo: H.saldo(s), fondos: ['f1', 'f2'].map(f => { const x = (s.purchaseFundLog[f] || {})['2026-12']; return x ? [x.met, x.credited] : null; }),
      movs: s.transactions.map(t => t.id + ' ' + t.amount).sort(),
      meses: Object.keys(s.budgets).sort().map(mk => [mk, s.budgets[mk].fixed.map(l => l.name + ' ' + l.v1).sort(), (s.budgets[mk].seasonal || []).map(l => l.seasonalId + ' ' + l.amount).sort()]),
      cierres: Object.keys(s.monthClosings || {}),
    });
    const fallas = [], cuenta = { sinArreglo: 0, cierres: 0, conAnio: 0 };
    for (let caso = 0; caso < 300; caso++) {
      const precreado = azar() < 0.5, base = precreado ? conAnio : inicial;
      const usados = new Set(), plan = [[], []];
      const total = 1 + Math.floor(azar() * 4);
      for (let i = 0; i < total; i++) {
        const [objetivo, hacer, pide] = uno(acciones);
        if ((pide && !precreado) || (objetivo && usados.has(objetivo))) continue;
        if (objetivo) usados.add(objetivo);
        plan[azar() < 0.5 ? 0 : 1].push(hacer);
      }
      // Cada equipo: no vuelve a abrir, abre el 1/1, o abre el 1/1 y el 1/2. Al menos uno abre.
      let fechas = [uno([0, 1, 1, 2]), uno([0, 1, 1, 2])];
      if (!fechas[0] && !fechas[1]) fechas = [1, 0];
      const lejos = Math.max(...fechas), quien = fechas[0] === lejos ? 0 : 1;
      // «Cerrar mes» calcula los topes con lo que ve ese equipo: ahí el otro solo marca hábitos (si editara líneas, el cierre gana).
      const soloMarcas = plan[1 - quien].every(h => acciones.findIndex(a => a[1] === h) < 3);
      const cierra = lejos === 2 && soloMarcas && azar() < 0.9;
      const D = ['2027-01-01', '2027-02-01'];
      const seguir = (estado, n, conCierre) => { let e = estado; for (let i = 0; i < n; i++) e = equipo(e, D[i], abrir); return conCierre ? equipo(e, D[1], cerrarEnero) : e; };
      const lado = i => seguir(equipo(base, '2026-12-30', () => plan[i].forEach(h => h())), fechas[i], cierra && quien === i);
      const A = lado(0), B = lado(1);
      const unico = seguir(equipo(base, '2026-12-30', () => plan.flat().forEach(h => h())), lejos, cierra);
      const esperado = ver(unico);
      window.__hoy = D[Math.max(lejos - 1, 0)]; H.fecha(window.__hoy);
      const dos = H.dos(base, A, B).map(ver);
      if (dos.some(x => x !== esperado)) fallas.push({ caso, fechas, cierra, precreado, plan: plan.map(l => l.map(h => acciones.findIndex(a => a[1] === h))), esperado, dos });
      if (ver(_mergeStatesNucleo(clon(base), clon(A), clon(B))) !== esperado) cuenta.sinArreglo++;
      if (cierra) cuenta.cierres++;
      if (precreado) cuenta.conAnio++;
    }
    window.Date = Real;
    return { n: fallas.length, fallas: fallas.slice(0, 4), cuenta };
  });
  console.log(JSON.stringify(r.cuenta));
  expect(r.fallas).toEqual([]);
  expect(r.n).toBe(0);
  expect(r.cuenta.sinArreglo).toBeGreaterThan(50);
  expect(r.cuenta.cierres).toBeGreaterThan(20);
});
