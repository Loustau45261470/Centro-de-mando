// Red de bajas: funciones puras de red-bajas.js. Corre sola (`node tests/red-bajas-puro.test.js`) o dentro de la suite.
// Datos inventados.
'use strict';
const assert = require('assert');
const R = require('../red-bajas.js');

const item = (id, extra) => Object.assign({ id }, extra || {});
const idsDe = (l) => (l || []).map((x) => x.id);
const claves = (f) => f.map((x) => x.k);

const CASOS = {
  'ids: clave|id, sin id se ignora, repetidos una vez, cursada como lista u objeto': () => {
    const m = R.ids({ cardPayments: [item('p1', { v: 1 }), item('p1', { v: 2 }), { amount: 3 }, null], cursada: [item('c1')], listaCualquiera: [item('n1')] });
    assert.deepStrictEqual([...m.keys()], ['cardPayments|p1', 'cursada|c1']);
    assert.strictEqual(m.get('cardPayments|p1').v, 1);
    assert.deepStrictEqual([...R.ids({ cursada: { clases: [item('a')], foros: [item('b')] } }).keys()], ['cursada.clases|a', 'cursada.foros|b']);
    assert.strictEqual(R.ids(null).size, 0);
    assert.strictEqual(R.ids({ cards: { x: 1 } }).size, 0);
  },
  'faltantes: lo que está en la nube, no está en aGuardar y nadie borró': () => {
    const nube = { cardPayments: [item('p1'), item('p2'), item('p3')], accounts: [item('a|1')] };
    const local = { cardPayments: [item('p1'), item('nuevo')] };
    assert.deepStrictEqual(claves(R.faltantes(nube, local, { 'cardPayments|p3': 1 })), ['cardPayments|p2', 'accounts|a|1']);
    assert.deepStrictEqual(R.faltantes(nube, local, {}).find((f) => f.clave === 'accounts').id, 'a|1');
    assert.deepStrictEqual(R.faltantes(local, local, {}), []);
  },
  'reponer: en la posición de la nube, sin duplicar ni mutar la entrada': () => {
    const nube = { transactions: [item('t5'), item('t4'), item('t3'), item('t2'), item('t2'), item('t1')], accounts: [item('a1', { balance: 5 })] };
    const local = { transactions: [item('nuevo'), item('t4'), item('t1')], otra: 'x' };
    const antes = JSON.stringify([local, nube]);
    const f = R.faltantes(nube, local, {});
    const out = R.reponer(local, nube, f);
    assert.deepStrictEqual(idsDe(out.transactions), ['t5', 'nuevo', 't4', 't3', 't2', 't1']);
    assert.deepStrictEqual(idsDe(out.accounts), ['a1']);   // la lista entera faltaba
    assert.strictEqual(out.otra, 'x');
    assert.strictEqual(JSON.stringify([local, nube]), antes, 'las entradas no cambian');
    assert.notStrictEqual(out.accounts[0], nube.accounts[0], 'el registro repuesto es una copia');
    assert.deepStrictEqual(idsDe(R.reponer(out, nube, f).transactions), idsDe(out.transactions), 'reponer dos veces no duplica');
    assert.strictEqual(R.reponer(local, nube, []), local);
  },
  'reponer: cursada con listas adentro y forma inesperada': () => {
    const nube = { cursada: { clases: [item('a'), item('b')] }, cards: [item('v')] };
    const local = { cursada: { clases: [item('b')], foros: [item('z')] }, cards: { raro: 1 } };
    const out = R.reponer(local, nube, R.faltantes(nube, local, {}));
    assert.deepStrictEqual(idsDe(out.cursada.clases), ['a', 'b']);
    assert.deepStrictEqual(idsDe(out.cursada.foros), ['z']);
    assert.deepStrictEqual(out.cards, { raro: 1 }, 'no pisa algo que no es una lista');
    assert.deepStrictEqual(idsDe(local.cursada.clases), ['b']);
  },
  'anotar: lo que desaparece es baja; lo que vuelve y lo viejo se limpian': () => {
    const dia = 864e5, ahora = 100 * dia;
    const S1 = R.ids({ cards: [item('a'), item('b')] }), S2 = R.ids({ cards: [item('a')] });
    let r = R.anotar({}, S1, S2, ahora);
    assert.deepStrictEqual(r, { bajas: { 'cards|b': ahora }, cambio: true });
    assert.deepStrictEqual(R.anotar(r.bajas, S2, S2, ahora + dia), { bajas: r.bajas, cambio: false });
    assert.deepStrictEqual(R.anotar(r.bajas, S2, S1, ahora + dia).bajas, {}, 'deshacer: sale del libro');
    assert.deepStrictEqual(R.anotar(r.bajas, S2, S2, ahora + 31 * dia).bajas, {}, 'más de 30 días');
    assert.deepStrictEqual(R.anotar({}, null, S2, ahora), { bajas: {}, cambio: false }, 'sin guardado anterior no se anota nada');
  },
  'resumen: solo conteos, en castellano': () => {
    assert.strictEqual(R.resumen(['cardPayments|p1', 'cardCharges|c1', 'cardCharges|c2', 'cursada.foros|x']),
      '1 pago de tarjeta, 2 compras con tarjeta, 1 ítem de cursada');
  },
  'todas las colecciones protegidas tienen nombre': () => {
    R.COLECCIONES.forEach((c) => assert.notStrictEqual(R.resumen([c + '|1']), '1 ' + c, c));
  },
};

function correr() {
  Object.entries(CASOS).forEach(([nombre, fn]) => {
    try { fn(); } catch (e) { e.message = nombre + ' — ' + e.message; throw e; }
  });
  return Object.keys(CASOS).length;
}

if (require.main === module) console.log('red-bajas puro: ' + correr() + ' casos OK');
else require('@playwright/test').test('red-bajas: funciones puras', () => { correr(); });
