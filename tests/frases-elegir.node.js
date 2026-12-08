'use strict';
// Test Node puro de la elección de frases (sin navegador): node tests/frases-elegir.node.js
const assert = require('assert');
const { elegir } = require('../frases.js');
const mk = (n, fav, p) => Array.from({ length: n }, (_, i) => ({ id: p + i, t: 't' + p + i, fav }));

// pool vacío / inválido
assert.strictEqual(elegir([], 5), null);
assert.strictEqual(elegir(null, 5), null);

// 3:1 y sin repetición consecutiva, en una ventana de 400 turnos (desde un turno "real" grande)
const mixto = mk(7, true, 'f').concat(mk(5, false, 'n'));
const T0 = 5900000;
let favs = 0, prev = null;
for (let t = T0; t < T0 + 400; t++) {
  const x = elegir(mixto, t);
  if (x.fav) favs++;
  assert.notStrictEqual(x.id, prev, 'repite consecutiva en turno ' + t);
  prev = x.id;
  assert.strictEqual(!!x.fav, t % 4 !== 3, 'patrón 3:1 roto en ' + t);
}
assert.strictEqual(favs, 300);

// recorre todas las favoritas antes de repetir (ventana de 7 favoritas = 7 turnos fav consecutivos)
const vistas = new Set();
for (let t = 0, c = 0; c < 7; t++) { const x = elegir(mixto, t); if (x.fav) { vistas.add(x.id); c++; } }
assert.strictEqual(vistas.size, 7);

// determinístico
assert.strictEqual(elegir(mixto, 123456).id, elegir(mixto, 123456).id);

// sin favoritas / todas favoritas: todo el pool, sin repetir seguido, sin repetir antes de agotar
for (const pool of [mk(6, false, 'n'), mk(6, true, 'f'), mk(2, false, 'n'), mk(3, true, 'f')]) {
  let p = null; const v = new Set();
  for (let t = T0; t < T0 + 200; t++) {
    const x = elegir(pool, t); assert.notStrictEqual(x.id, p); p = x.id; v.add(x.id);
  }
  assert.strictEqual(v.size, pool.length);
}
const ciclo = new Set(); for (let t = 0; t < 6; t++) ciclo.add(elegir(mk(6, true, 'f'), t).id);
assert.strictEqual(ciclo.size, 6);
const solo = [{ id: 'a', t: 'x', fav: true }];
assert.strictEqual(elegir(solo, 9).id, 'a');

// pool(): frases propias (id 'p'+id; autor vacío = «Propia»; fav), sin tocar la regla 3:1
global.S = { libros: { items: [] }, frasesPropias: [{ id: 'a', texto: 'Mía', fav: 1 }, { id: 'b', texto: 'Ajena', autor: 'Yo' }, { id: 'c' }] };
const { pool, RESPALDO } = require('../frases.js');
const pp = pool().filter(x => x.id[0] === 'p');
assert.deepStrictEqual(pp, [{ id: 'pa', t: 'Mía', a: 'Propia', fav: true }, { id: 'pb', t: 'Ajena', a: 'Yo', fav: false }]);
assert.strictEqual(pool().length, RESPALDO.length + 2);
delete global.S.frasesPropias;
assert.strictEqual(pool().length, RESPALDO.length);
// secciones: `secciones` pasa como `s` (solo ids válidos); sin campo o vacío = todas; delSeccion filtra y cae al respaldo si queda vacío
global.S = { libros: { items: [{ id: 'L', titulo: 'T', autor: 'A', frases: [{ id: '1', texto: 'Solo fin', secciones: ['finanzas', 'zzz'] }, { id: '2', texto: 'Todas', secciones: [] }, { id: '3', texto: 'Sin campo' }] }] }, frasesPropias: [{ id: 'x', texto: 'Solo salud', secciones: ['salud'] }] };
const { delSeccion } = require('../frases.js');
const pl = pool();
assert.deepStrictEqual(pl.find(x => x.t === 'Solo fin').s, ['finanzas']);
assert.strictEqual(pl.find(x => x.t === 'Todas').s, undefined);
assert.strictEqual(pl.find(x => x.t === 'Sin campo').s, undefined);
const tx = sec => delSeccion(pl, sec).map(x => x.t);
assert.ok(tx('finanzas').includes('Solo fin') && !tx('vida').includes('Solo fin'));
assert.ok(tx('salud').includes('Solo salud') && !tx('finanzas').includes('Solo salud'));
assert.ok(tx('vida').includes('Todas') && tx('vida').includes('Sin campo'));
assert.deepStrictEqual(delSeccion([{ id: 'q', t: 'q', s: ['salud'] }], 'vida'), RESPALDO);   // sección sin frases → respaldo
delete global.S;
console.log('frases-elegir: OK');
