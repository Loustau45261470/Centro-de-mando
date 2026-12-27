// Plata con dos equipos, al azar (semilla fija): combinar tiene que dar lo mismo que hacer las mismas acciones en un solo equipo.
// Fase 1 (noviembre): cada equipo hace cosas sobre registros distintos (o el mismo ajuste los dos). Fase 2 (diciembre): uno o los dos
// abren la app sin haber visto al otro. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');
const { ayudas } = require('./support/plata');
test.skip(({ isMobile }) => isMobile, 'lógica de datos: alcanza con escritorio');

test('500 secuencias al azar: saldos, usado de cada tarjeta, pagos y movimientos iguales a un solo equipo', async ({ cmPage: p }) => {
  test.setTimeout(120000);
  await p.evaluate(ayudas);
  const r = await p.evaluate(() => {
    let sem = 20261226;
    const azar = () => { sem = (sem * 1103515245 + 12345) % 2147483648; return sem / 2147483648; };
    const uno = l => l[Math.floor(azar() * l.length)];
    const clon = o => JSON.parse(JSON.stringify(o));
    const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1);
    const previo = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;   // pfCatchUp usa el reloj real
    const abrir = () => { applyPendingScheduledExpenses(); materializeCardExpenses(); materializeRepartos(); applyCardAutoPayments(); pfCatchUp(); };
    const cuentas = s => Object.fromEntries(s.accounts.map(a => [a.id, a.balance]));
    const resumen = s => {
      S = s;
      return JSON.stringify({
        saldos: cuentas(s), usado: s.cards.map(c => cardUsed(c)),
        pagos: s.cardPayments.filter(x => x.amount > 0).map(x => [x.kind, x.date, x.amount, x.accountId].join(' ')).sort(),
        movs: s.transactions.map(t => [t.id, t.date, t.amount, t.category || '', !!t.pending].join(' ')).sort(),
        compras: s.cardCharges.map(c => [c.ajuste ? 'ajuste' : c.id, c.amount].join(' ')).sort(),
      });
    };
    const base = H.equipo(H.base({
      accounts: ['a', 'b'].map(id => ({ id, name: id, type: 'bank', balance: 100000, currency: 'ARS' })),
      cardCharges: [
        { id: 'c1', cardId: 'v', date: '2026-11-15', amount: 100, mode: 'now1', name: 'Uno' },
        { id: 'c2', cardId: 'v', date: '2026-11-05', amount: 300, mode: 'deferred', installments: 3, consumeMonths: 3, name: 'Dos' },
        { id: 'c3', cardId: 'v', date: '2026-11-10', amount: 50, mode: 'now1', name: 'Tres' },
      ],
      transactions: ['t1', 't2'].map((id, i) => ({ id, date: '2026-12-01', name: id, type: 'expense', amount: 100 + i, currency: 'ARS', accountId: 'a', category: '', pending: true })),
      repartos: [{ id: 'r1', date: '2026-11-02', name: 'Seguro', amount: 90, currency: 'ARS', accountId: 'b', meses: 3, desde: '2026-11', category: '' }],
      purchaseFunds: [{ id: 'f1', name: 'Viaje', monthlyAmount: 70, amount: 70, accountId: 'b', createdMonth: previo, condition: null }], purchaseFundLog: {}, purchaseFundSpends: [],
    }), '2026-11-20', () => { materializeCardExpenses(); materializeRepartos(); S.accounts[1].balance = 99910; });

    // Cada acción toca su propio registro; `objetivo` evita que los dos equipos se pisen en el mismo (eso es un conflicto real).
    const acciones = n => [
      ['', () => () => { S.cardCharges.push({ id: 'n' + n, cardId: 'v', date: '2026-11-18', amount: 10 + n, mode: 'now1', name: 'Nueva' }); materializeCardExpenses(); }],
      ['', () => () => { S.transactions.unshift({ id: 'g' + n, date: '2026-11-21', name: 'Gasto', type: 'expense', amount: 5 + n, currency: 'ARS', accountId: 'a', category: '' }); S.accounts[0].balance -= 5 + n; }],
      ['', () => () => { S.moves.push({ id: 'm' + n, date: '2026-11-21', from: 'a', to: 'b', amount: 7 }); S.accounts[0].balance -= 7; S.accounts[1].balance += 7; }],
      ['', () => () => { _repCreate({ id: 'rn' + n, date: '2026-11-22', name: 'Cuota', amount: 60, accountId: 'a', meses: 2, desde: '2026-11', category: '' }); }],
      ['', () => { const m = uno([20, 40, 100, 250]); const f = H.pagarResumen(m); f.pago = true; return f; }],
      ['c1', () => () => deleteCardCharge('c1')],
      ['c2', () => () => deleteCardCharge('c2')],
      ['c3', () => () => deleteCardCharge('c3')],
      ['c1', () => () => { _txnEditChargeId = 'c1'; _saveEditedCardCharge(Object.assign({}, S.cardCharges.find(c => c.id === 'c1'), { amount: 160 })); }],
      ['c2', () => () => { _txnEditChargeId = 'c2'; _saveEditedCardCharge(Object.assign({}, S.cardCharges.find(c => c.id === 'c2'), { amount: 600 })); }],
      ['t1', () => () => deleteTransaction('t1')],
      ['t2', () => () => deleteTransaction('t2')],
      ['t1', () => () => { const t = S.transactions.find(x => x.id === 't1'); t.date = '2027-01-01'; }],
      ['t2', () => () => { S.transactions.find(x => x.id === 't2').category = 'comida'; }],
      ['r1', () => () => { _repRemove('r1'); }],
      ['f1', () => () => deleteFund('f1')],
      ['c2', () => () => { const t = S.transactions.find(x => x.id === 'cc:c2:2026-11'); if (t) t.verdict = 'bad'; }],
    ];
    const fallas = [];
    let sinArreglo = 0;
    for (let caso = 0; caso < 500; caso++) {
      const usados = new Set(), plan = [[], []];
      let n = 0;
      const total = 1 + Math.floor(azar() * 4);
      for (let i = 0; i < total; i++) {
        const [objetivo, hacer] = uno(acciones(++n));
        if (objetivo && usados.has(objetivo)) continue;
        if (objetivo) usados.add(objetivo);
        plan[azar() < 0.5 ? 0 : 1].push(hacer());
      }
      if (azar() < 0.15 && !usados.has('c3')) {   // el mismo ajuste en los dos: cuenta una vez
        const ajustar = () => { _txnEditChargeId = 'c3'; document.getElementById('txnAjusteMonto').value = '80'; saveCcAjusteCompra(); };
        plan[0].push(ajustar); plan[1].push(ajustar); plan.doble = ajustar;
      }
      plan.forEach(l => l.sort((a, b) => !!a.pago - !!b.pago));   // ver abajo: el mismo orden en cada equipo
      const abre = uno([[true, false], [false, true], [true, true]]);
      const fechas = [uno(['2026-12-01', '2026-12-10', '2026-12-12']), uno(['2026-12-01', '2026-12-10', '2026-12-12'])];
      const hacerTodo = l => () => l.forEach(f => f());
      const lados = [0, 1].map(i => {
        const x = H.equipo(base, '2026-11-25', hacerTodo(plan[i]));
        return abre[i] ? H.equipo(x, fechas[i], abrir) : x;
      });
      // Los pagos a mano van al final: con la compra ya pagada, borrarla o cambiarla pregunta otra cosa o se frena.
      const unSolo = plan[0].concat(plan[1].filter(f => f !== plan.doble)).sort((a, b) => !!a.pago - !!b.pago);
      const solo = H.equipo(H.equipo(base, '2026-11-25', hacerTodo(unSolo)), '2026-12-12', abrir);
      const esperado = resumen(solo);
      const juntar = (x, y) => { H.fecha('2026-12-12'); return H.equipo(_mergeStates(clon(base), clon(x), clon(y)), '2026-12-12', abrir); };
      const m = [juntar(lados[0], lados[1]), juntar(lados[1], lados[0])];
      const otraVez = juntar(m[0], lados[1]);
      [m[0], m[1], otraVez].forEach((x, i) => { const hay = resumen(x); if (hay !== esperado && fallas.length < 5) fallas.push({ caso, i, abre, fechas, hay, esperado }); });
      const viejo = H.equipo(_mergeStatesNucleo(clon(base), clon(lados[0]), clon(lados[1])), '2026-12-12', abrir);
      if (resumen(viejo) !== esperado) sinArreglo++;
    }
    return { fallas, sinArreglo };
  });
  console.log('casos que la combinación anterior resolvía mal:', r.sinArreglo);
  expect(r.fallas).toEqual([]);
  expect(r.sinArreglo).toBeGreaterThan(50);
});
