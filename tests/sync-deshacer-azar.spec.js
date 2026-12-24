// «Deshacer» al azar con el otro equipo cambiando en el medio: el saldo de cada cuenta tiene que ser siempre
// inicial + efectos de los registros que quedaron, y después de sincronizar los dos equipos coinciden. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');
test.skip(({ isMobile }) => isMobile, 'lógica de datos: alcanza con escritorio');

const TOTAL = +process.env.SECUENCIAS || 1000, TANDA = 250;

function correr({ desde, hasta }) {
  const clon = (o) => JSON.parse(JSON.stringify(o));
  window.saveState = window.renderFinanzasTab = window.snapshotNW = window.closeModal = window.showToast = window._syncEv = () => {};
  window.confirm = () => true;
  const hoy = getActiveDate(), mes = hoy.slice(0, 7), vacio = clon(S), malas = [], cuenta = {};
  const INICIAL = { c1: 1000, c2: 500 };
  const desvio = (st) => {   // '' si cada saldo = inicial + registros
    const { suma } = _saldosEfectos(st, new Set());
    return st.accounts.filter((a) => Math.round(a.balance * 100) !== INICIAL[a.id] * 100 + (suma.get(a.id) || 0))
      .map((a) => `${a.id}: ${a.balance} en vez de ${(INICIAL[a.id] * 100 + (suma.get(a.id) || 0)) / 100}`).join('; ');
  };
  for (let sem = desde; sem < hasta; sem++) {
    let z = (sem * 2654435761 + 12345) >>> 0;
    const azar = () => { z ^= z << 13; z >>>= 0; z ^= z >>> 17; z ^= z << 5; z >>>= 0; return z / 4294967296; };
    const n = (k) => Math.floor(azar() * k), uno = (l) => l[n(l.length)], si = (p) => azar() < p;
    let ids = 0;
    const mover = (st, t, signo) => _saldosEfectos({ transactions: [t] }, new Set()).suma.forEach((c, id) => { const a = st.accounts.find((x) => x.id === id); a.balance = Math.round(a.balance * 100 + signo * c) / 100; });
    const saldo = (st, id, d) => { const a = st.accounts.find((x) => x.id === id); a.balance = Math.round((a.balance + d) * 100) / 100; };
    const alta = (st, quien, extra) => {
      const t = Object.assign({ id: `${quien}${sem}-${ids++}`, date: hoy, name: 'm', type: uno(['expense', 'expense', 'income']), amount: (1 + n(20000)) / 100, currency: 'ARS', accountId: uno(['c1', 'c2']), category: '' }, extra);
      st.transactions.unshift(t); mover(st, t, 1); return t;
    };
    const tocar = (st, quien, propios) => {   // un cambio cualquiera, coherente como los de la app; prefiere lo que está en juego
      const r = n(6), t = st.transactions.filter((x) => !x.repartoId), rep = st.repartos || [];
      const x = t.length && (si(0.7) ? t.find((y) => propios.includes(y.id)) || uno(t) : uno(t));
      if (r === 0 || !x) return alta(st, quien);
      if (r === 1) { x.name += '!'; return; }
      if (r === 2) { mover(st, x, -1); x.amount = (1 + n(20000)) / 100; mover(st, x, 1); return; }
      if (r === 3) { mover(st, x, -1); x.accountId = x.accountId ? uno(['c1', 'c2']) : x.accountId; mover(st, x, 1); return; }
      if (r === 4) { st.transactions.filter((y) => y.id === x.id || y.refundOf === x.id).forEach((y) => mover(st, y, -1)); st.transactions = st.transactions.filter((y) => y.id !== x.id && y.refundOf !== x.id); st.cardPayments = st.cardPayments.filter((p) => p.refundOf !== x.id); return; }
      if (!rep.length) return alta(st, quien);
      const p = uno(rep);
      if (si(0.5)) { p.name += '!'; return; }
      st.repartos = rep.filter((y) => y !== p); st.transactions = st.transactions.filter((y) => y.repartoId !== p.id); saldo(st, p.accountId, p.amount);
    };

    // Base sincronizada en los dos equipos
    S = clon(vacio);
    S.accounts = Object.keys(INICIAL).map((id) => ({ id, name: id === 'c1' ? 'Caja' : 'Banco', balance: INICIAL[id], currency: 'ARS' }));
    Object.assign(S, { transactions: [], cardPayments: [], repartos: [], moves: [], cardCharges: [], coverCollections: [] });
    for (let k = 0, m = n(3); k < m; k++) alta(S, 'b');
    const tipo = uno(['borrar', 'borrar', 'voz', 'reparto']);
    cuenta[tipo] = (cuenta[tipo] || 0) + 1;
    let id = null;
    if (tipo === 'borrar') {
      const t = alta(S, 'b', si(0.08) ? { pending: true, type: 'expense', accountId: null } : {});
      if (t.pending) t.accountId = 'c1';
      id = t.id;
      if (t.type === 'expense' && !t.pending && si(0.4)) alta(S, 'r', { type: 'income', refundOf: id, accountId: uno(['c1', 'c2']) });
      if (t.type === 'expense' && si(0.2)) {
        alta(S, 'k', { type: 'income', refundOf: id, accountId: '', refundCardId: 'v' });
        S.cardPayments.push({ id: 'p' + sem, key: 'refund:' + id, cardId: 'v', date: hoy, amount: 1, kind: 'refund', refundOf: id });
      }
    } else if (tipo === 'reparto') { id = 'rep' + sem; _repCreate({ id, date: hoy, name: 'r', amount: (100 + n(30000)) / 100, accountId: uno(['c1', 'c2']), category: '', desde: mes, meses: 1 + n(3) }); }
    if (desvio(S)) { malas.push({ sem, paso: 'base', d: desvio(S) }); continue; }

    let nube = clon(S);
    const A = { s: clon(S), anc: clon(S) }, B = { s: clon(S), anc: clon(S) };
    const subir = (e) => { const m = _mergeStates(clon(e.anc), clon(e.s), clon(nube)); nube = clon(m); e.s = clon(m); e.anc = clon(m); };
    const enA = (f) => { S = A.s; f(); A.s = S; };

    // Acción con «Deshacer» en A
    enA(() => {
      if (tipo === 'borrar') deleteTransaction(id);
      else if (tipo === 'reparto') deleteReparto(id);
      else { JARVIS_AGENT.exec('add_transaction', { tipo: uno(['gasto', 'ingreso']), monto: (1 + n(20000)) / 100, descripcion: 'voz', cuenta: uno(['Caja', 'Banco']), confirm: true }); id = S.transactions[0].id; }
    });
    const propios = [id].concat(nube.transactions.filter((t) => t.refundOf === id).map((t) => t.id));
    if (si(0.5)) { subir(A); if (si(0.7)) subir(B); }
    for (let k = 0, m = n(4); k < m; k++) tocar(B.s, 'B', propios);
    if (si(0.7)) subir(B);
    for (let k = 0, m = n(3); k < m; k++) tocar(A.s, 'A', propios);
    if (si(0.75)) subir(A);
    enA(() => CMUndo.deshacerUltimo());

    let d = desvio(A.s), paso = 'deshacer';
    const repetidos = () => new Set(A.s.transactions.map((t) => t.id)).size !== A.s.transactions.length;
    if (!d && repetidos()) d = 'registro repetido';
    if (!d) { subir(A); subir(B); subir(A); paso = 'sincronizar'; d = desvio(A.s) || desvio(B.s); }
    if (!d && JSON.stringify(A.s.accounts.map((a) => a.balance)) !== JSON.stringify(B.s.accounts.map((a) => a.balance))) d = 'los equipos no coinciden';
    if (!d && repetidos()) d = 'registro repetido';
    if (d) malas.push({ sem, tipo, paso, d });
  }
  return { malas: malas.slice(0, 8), cantidad: malas.length, cuenta };
}

test(`deshacer al azar (${TOTAL} secuencias): el saldo sigue a los registros y los dos equipos coinciden`, async ({ cmPage, consoleErrors }) => {
  test.setTimeout(400000);
  const cuenta = {};
  let malas = [], cantidad = 0;
  for (let desde = 0; desde < TOTAL; desde += TANDA) {
    const r = await cmPage.evaluate(correr, { desde, hasta: Math.min(TOTAL, desde + TANDA) });
    cantidad += r.cantidad; malas = malas.concat(r.malas);
    Object.entries(r.cuenta).forEach(([k, v]) => { cuenta[k] = (cuenta[k] || 0) + v; });
  }
  console.log('deshacer al azar:', TOTAL, 'secuencias', JSON.stringify(cuenta), 'fallas', cantidad);
  expect({ cantidad, ejemplos: malas.slice(0, 8) }).toEqual({ cantidad: 0, ejemplos: [] });
  expect(consoleErrors).toEqual([]);
});
