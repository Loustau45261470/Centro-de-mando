// T122: el punto de patrimonio de un día ANTERIOR cambiado en los dos equipos tiene que reflejar lo de los dos. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');

function ayudas() {
  const clon = o => JSON.parse(JSON.stringify(o));
  window._syncEv = () => {}; window.showToast = () => {};
  const CLAVES = ['accounts', 'transactions', 'moves', 'nwHistory', 'accountHistory', 'cards', 'cardCharges', 'cardPayments', 'coverCollections', 'repartos'];
  const poner = e => CLAVES.forEach(k => { S[k] = clon(e[k] || []); });
  const foto = () => clon(Object.fromEntries(CLAVES.map(k => [k, S[k]])));
  let hoy = '2027-01-02';
  window.getActiveDate = () => hoy;
  const H = { clon };
  H.base = () => ({
    accounts: [{ id: 'u', name: 'Ualá', type: 'bank', balance: 1000, currency: 'ARS' }, { id: 'e', name: 'Efectivo', type: 'cash', balance: 500, currency: 'ARS' }],
    nwHistory: [{ date: '2026-12-29', value: 1500, c: 1 }],
    accountHistory: [{ date: '2026-12-29', accountId: 'u', balance: 1000 }, { date: '2026-12-29', accountId: 'e', balance: 500 }],
  });
  // Un equipo hace `fn` sobre su copia el día `dia` y guarda el punto de ese día.
  H.el = (estado, dia, fn) => { poner(estado); hoy = dia; if (fn) fn(); snapshotNW(); const f = foto(); hoy = '2027-01-02'; return f; };
  H.gastar = (estado, dia, id, cta, monto) => H.el(estado, dia, () => {
    S.transactions.push({ id, date: dia, name: id, type: 'expense', amount: monto, currency: 'ARS', accountId: cta });
    S.accounts.find(a => a.id === cta).balance -= monto;
  });
  H.leer = (estado, dia, id, saldo, hora) => H.el(estado, dia, () => Object.assign(S.accounts.find(a => a.id === id), { balance: saldo, carteraGen: new Date(dia + 'T' + hora + ':00').toISOString() }));
  H.combinar = (b, l, c, ahora) => {
    const antes = JSON.stringify([b, l, c]), B = clon(b), L = clon(l), C = clon(c);
    hoy = ahora || '2027-01-02';
    const out = _mergeStates(B, L, C);
    hoy = '2027-01-02';
    if (JSON.stringify([B, L, C]) !== antes) throw new Error('la combinación cambió una de las entradas');
    return out;
  };
  H.punto = (e, dia) => ({
    total: e.nwHistory.filter(h => h.date === dia).map(h => h.value),
    cuentas: Object.fromEntries(e.accountHistory.filter(h => h.date === dia).map(h => [h.accountId, h.balance])),
    cuantos: e.accountHistory.filter(h => h.date === dia).length,
  });
  // Los dos órdenes: cada equipo es una vez el local y otra la nube.
  H.ambos = (b, x, y, dia, ahora) => [H.punto(H.combinar(b, x, y, ahora), dia || '2026-12-31'), H.punto(H.combinar(b, y, x, ahora), dia || '2026-12-31')];
  H.p = (total, cuentas) => ({ total: [total], cuentas, cuantos: Object.keys(cuentas).length });
  window.H = H;
}
const correr = async (p, fn) => { await p.evaluate(ayudas); return p.evaluate(fn); };
const dosVeces = x => [x, x];

test('el 31/12 gasta cada uno y el 1/1 uno ya tiene punto: el cierre del año cuenta los dos gastos', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const b = H.base();
    const pc = H.el(H.gastar(b, '2026-12-31', 'pc', 'e', 100), '2027-01-01');
    const cel = H.gastar(b, '2026-12-31', 'cel', 'u', 600);
    const m = H.combinar(b, cel, pc);
    return { dec31: H.ambos(b, pc, cel), ene1: H.punto(m, '2027-01-01'), saldos: m.accounts.map(a => a.balance) };
  });
  expect(r.dec31).toEqual(dosVeces({ total: [800], cuentas: { u: 400, e: 400 }, cuantos: 2 }));
  expect(r.ene1).toEqual({ total: [800], cuentas: { u: 400, e: 400 }, cuantos: 2 });
  expect(r.saldos).toEqual([400, 400]);
});

test('los dos sobre la misma cuenta, con los dos puntos del 31 y del 1: se suman los dos, también montos iguales', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const b = H.base();
    const x = H.el(H.gastar(b, '2026-12-31', 'x', 'u', 100), '2027-01-01');
    const y = H.gastar(H.gastar(b, '2026-12-31', 'y', 'u', 100), '2027-01-01', 'y2', 'u', 50);
    const z = H.el(H.gastar(b, '2026-12-31', 'z', 'u', 200), '2027-01-01');
    return { iguales: H.ambos(b, x, y), distintos: H.ambos(b, x, z) };
  });
  expect(r.iguales).toEqual(dosVeces({ total: [1300], cuentas: { u: 800, e: 500 }, cuantos: 2 }));
  expect(r.distintos).toEqual(dosVeces({ total: [1200], cuentas: { u: 700, e: 500 }, cuantos: 2 }));
});

test('cuenta en dólares: el total es el que da la app (suma sin cotización)', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const b = H.base();
    b.accounts.push({ id: 'd', name: 'Dólares', type: 'bank', balance: 200.5, currency: 'USD' });
    b.nwHistory[0].value = 1700.5; b.accountHistory.push({ date: '2026-12-29', accountId: 'd', balance: 200.5 });
    const x = H.el(H.gastar(b, '2026-12-31', 'x', 'd', 0.3), '2027-01-01');
    const y = H.gastar(b, '2026-12-31', 'y', 'u', 100);
    return H.ambos(b, x, y);
  });
  expect(r).toEqual(dosVeces({ total: [1600.2], cuentas: { u: 900, e: 500, d: 200.2 }, cuantos: 3 }));
});

test('cuenta de Cartera: no se suman diferencias, vale la lectura más nueva del día', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const b = H.base();
    b.accounts.push({ id: 'c', name: 'Acciones', type: 'invest', balance: 2000, currency: 'ARS', fuente: 'cartera:acciones', carteraGen: new Date('2026-12-29T10:00:00').toISOString() });
    b.nwHistory[0].value = 3500; b.accountHistory.push({ date: '2026-12-29', accountId: 'c', balance: 2000 });
    const temprano = H.el(H.gastar(H.leer(b, '2026-12-31', 'c', 2100, '10:00'), '2026-12-31', 'x', 'u', 100), '2027-01-01');
    const tarde = H.leer(b, '2026-12-31', 'c', 2300, '17:00');
    const sinLeer = H.gastar(b, '2026-12-31', 'y', 'e', 50);
    // La más nueva volvió justo al saldo de partida: igual gana ella.
    const vuelve = H.leer(H.leer(b, '2026-12-31', 'c', 2100, '12:00'), '2026-12-31', 'c', 2000, '17:00');
    return { dosLecturas: H.ambos(b, temprano, tarde), unaSola: H.ambos(b, temprano, sinLeer), vuelve: H.ambos(b, temprano, vuelve) };
  });
  expect(r.dosLecturas).toEqual(dosVeces({ total: [3700], cuentas: { u: 900, e: 500, c: 2300 }, cuantos: 3 }));
  expect(r.unaSola).toEqual(dosVeces({ total: [3450], cuentas: { u: 900, e: 450, c: 2100 }, cuantos: 3 }));
  expect(r.vuelve).toEqual(dosVeces({ total: [3400], cuentas: { u: 900, e: 500, c: 2000 }, cuantos: 3 }));
});

test('cuenta creada en un lado o borrada en un lado', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const b = H.base();
    const y = H.gastar(b, '2026-12-31', 'y', 'u', 100);
    const creada = H.el(H.el(b, '2026-12-31', () => S.accounts.push({ id: 'n', name: 'Nueva', type: 'bank', balance: 300, currency: 'ARS' })), '2027-01-01');
    // Borrar exige saldo 0: primero se pasa la plata, y al borrar se va también su historial.
    const borrada = H.el(H.el(b, '2026-12-31', () => {
      S.moves.push({ id: 'm', date: '2026-12-31', from: 'e', to: 'u', amount: 500 });
      S.accounts[0].balance += 500; S.accounts = [S.accounts[0]];
      S.accountHistory = S.accountHistory.filter(h => h.accountId !== 'e');
    }), '2027-01-01');
    return { creada: H.ambos(b, creada, y), borrada: H.ambos(b, borrada, y) };
  });
  expect(r.creada).toEqual(dosVeces({ total: [1700], cuentas: { u: 900, e: 500, n: 300 }, cuantos: 3 }));
  // Una baja es una duda: el día queda como antes de juntar (el punto de la nube). punto-previo-solo-si-explicado
  expect(r.borrada).toEqual([{ total: [1400], cuentas: { u: 900, e: 500 }, cuantos: 2 }, { total: [1500], cuentas: { u: 1500, e: 500 }, cuantos: 2 }]);
});

test('un equipo que no abrió ese día y el día de hoy quedan como estaban', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const b = H.base();
    const x = H.el(H.gastar(b, '2026-12-31', 'x', 'u', 100), '2027-01-01');
    const otroDia = H.gastar(b, '2027-01-01', 'y', 'e', 50);
    const hoy = H.gastar(b, '2026-12-31', 'h', 'e', 50);
    return { noAbrio: H.ambos(b, x, otroDia), hoy: H.ambos(b, H.gastar(b, '2026-12-31', 'x2', 'u', 100), hoy, '2026-12-31', '2026-12-31') };
  });
  expect(r.noAbrio).toEqual(dosVeces({ total: [1400], cuentas: { u: 900, e: 500 }, cuantos: 2 }));
  // Hoy (y último punto): se recalcula con los saldos combinados, como siempre.
  expect(r.hoy).toEqual(dosVeces({ total: [1350], cuentas: { u: 900, e: 450 }, cuantos: 2 }));
});

test('un segundo guardado sin cambios no vuelve a sumar', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const b = H.base();
    const pc = H.el(H.gastar(b, '2026-12-31', 'pc', 'e', 100), '2027-01-01'), cel = H.gastar(b, '2026-12-31', 'cel', 'u', 600);
    const m = H.combinar(b, cel, pc);
    // Lo combinado se sube y queda como ancestro; otro equipo atrasado solo agrega algo de hoy.
    const otra = H.gastar(m, '2027-01-02', 'mas', 'u', 10);
    return [
      H.punto(H.combinar(m, m, m), '2026-12-31'),
      H.punto(H.combinar(pc, m, pc), '2026-12-31'),
      H.punto(H.combinar(m, H.gastar(m, '2027-01-02', 'o', 'e', 5), otra), '2026-12-31'),
    ];
  });
  const bien = { total: [800], cuentas: { u: 400, e: 400 }, cuantos: 2 };
  expect(r).toEqual([bien, bien, bien]);
});

test('lo que ya habían visto los dos no se cuenta dos veces: el punto queda como antes', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const b = H.base();
    // El mismo movimiento (mismo id) aplicado en los dos, como un gasto programado.
    const x = H.el(H.gastar(b, '2026-12-31', 'auto', 'u', 100), '2027-01-01'), y = H.el(H.gastar(b, '2026-12-31', 'auto', 'u', 100), '2027-01-01');
    const pc = H.el(H.gastar(b, '2026-12-31', 'pc', 'e', 100), '2027-01-01'), cel = H.gastar(b, '2026-12-31', 'cel', 'u', 600);
    const m = H.combinar(b, cel, pc);
    // Ancestro atrasado: lo local ya trae lo de la nube. Y sin ancestro no se toca nada.
    return { mismo: H.ambos(b, x, y), atrasado: H.punto(H.combinar(b, m, pc), '2026-12-31'), sinAncestro: H.punto(H.combinar({}, cel, pc), '2026-12-31') };
  });
  expect(r.mismo).toEqual(dosVeces({ total: [1400], cuentas: { u: 900, e: 500 }, cuantos: 2 }));
  expect(r.atrasado).toEqual({ total: [1400], cuentas: { u: 1000, e: 400 }, cuantos: 2 });
  expect(r.sinAncestro).toEqual({ total: [1400], cuentas: { u: 1000, e: 400 }, cuantos: 2 });
});

test('la cascada de diciembre cierra con los movimientos de los dos', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const b = H.base();
    b.nwHistory[0].date = '2026-11-30'; b.accountHistory.forEach(h => { h.date = '2026-11-30'; });
    const pc = H.el(H.gastar(b, '2026-12-31', 'pc', 'e', 100), '2027-01-01'), cel = H.gastar(b, '2026-12-31', 'cel', 'u', 600);
    return [H.combinar(b, cel, pc), H.combinar(b, pc, cel)].map(m => {
      const c = CMCascada.calcular({ hoy: '2027-01-02', cuentas: m.accounts, invIds: [], nwHistory: m.nwHistory, accountHistory: m.accountHistory, transactions: m.transactions, cardCharges: [], cards: [], moves: [] }, '2026-12');
      return { inicio: c.inicio, final: c.final, gas: c.gas, resto: c.resto };
    });
  });
  expect(r).toEqual(dosVeces({ inicio: 1500, final: 800, gas: 700, resto: 0 }));
});

// Ante cualquier duda, el punto es el de la nube (como antes de juntar). punto-previo-solo-si-explicado
test('un programado aplicado en los dos y después borrado o reprogramado en uno: el punto no lo cuenta dos veces', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const b = H.base();
    b.transactions = [{ id: 'alq', date: '2026-12-31', name: 'Alquiler', type: 'expense', amount: 300, currency: 'ARS', accountId: 'u', pending: true }];
    const aplicar = () => { delete S.transactions.find(t => t.id === 'alq').pending; S.accounts[0].balance -= 300; };
    const y = H.gastar(H.el(b, '2026-12-31', aplicar), '2026-12-31', 'y', 'e', 50);
    const sacar = fn => H.el(H.el(b, '2026-12-31', aplicar), '2027-01-01', () => { const t = S.transactions.find(t => t.id === 'alq'); S.accounts[0].balance += 300; fn(t); });
    const borrado = sacar(t => { S.transactions = S.transactions.filter(q => q !== t); });
    const otraFecha = sacar(t => { t.pending = true; t.date = '2027-01-10'; });
    return [borrado, otraFecha].map(x => ({ unidos: H.ambos(b, x, y), deLaNube: [H.punto(y, '2026-12-31'), H.punto(x, '2026-12-31')] }));
  });
  for (const c of r) expect(c.unidos).toEqual(c.deLaNube);
});

test('lo que se cargó y se borró en un equipo, o un guardado sin confirmar que se reintenta: el punto queda el de la nube', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const b = H.base();
    const cargado = H.gastar(b, '2026-12-31', 'x', 'u', 100);
    const sacado = H.el(cargado, '2027-01-01', () => { S.transactions = []; S.accounts[0].balance += 100; });
    const y = H.gastar(b, '2026-12-31', 'y', 'e', 50);
    const m = H.combinar(b, cargado, y);   // llegó a la nube y no hubo confirmación: el ancestro sigue siendo el viejo
    return { sacado: H.ambos(b, sacado, y), deLaNube: [H.punto(y, '2026-12-31'), H.punto(sacado, '2026-12-31')], reintento: H.punto(H.combinar(b, cargado, m), '2026-12-31'), nube: H.punto(m, '2026-12-31') };
  });
  expect(r.sacado).toEqual(r.deLaNube);
  expect(r.reintento).toEqual(r.nube);
});

test('cartera movida en los dos sin saber cuál lectura es la última, o la misma cuenta creada por cada uno: no se junta', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const b = H.base();
    b.accounts.push({ id: 'c', name: 'Acciones', type: 'invest', balance: 2000, currency: 'ARS', fuente: 'cartera:acciones', carteraGen: new Date('2026-12-29T10:00:00').toISOString() });
    b.nwHistory[0].value = 3500; b.accountHistory.push({ date: '2026-12-29', accountId: 'c', balance: 2000 });
    const x = H.el(H.leer(b, '2026-12-31', 'c', 2100, '10:00'), '2027-01-01', () => Object.assign(S.accounts[2], { balance: 2500, carteraGen: new Date('2027-01-01T10:00:00').toISOString() }));
    const y = H.leer(b, '2026-12-31', 'c', 2300, '17:00');
    const nueva = (id) => H.el(H.el(b, '2026-12-31', () => S.accounts.push({ id, name: 'Efectivo IOL', type: 'bank', balance: 80, currency: 'ARS', fuente: 'cartera:efectivo' })), '2027-01-01');
    const n1 = nueva('n1'), n2 = nueva('n2');
    return { cartera: H.ambos(b, x, y), deLaNube: [H.punto(y, '2026-12-31'), H.punto(x, '2026-12-31')], dobles: H.ambos(b, n1, n2).map(q => q.total) };
  });
  expect(r.cartera).toEqual(r.deLaNube);
  expect(r.dobles).toEqual([[3580], [3580]]);
});
