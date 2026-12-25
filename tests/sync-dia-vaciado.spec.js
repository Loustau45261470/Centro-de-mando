// Un equipo vacía el día (destilda lo único que había) y el otro, sin verlo, agrega algo ese día: lo agregado no se pierde. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');
test.skip(({ isMobile }) => isMobile, 'lógica de datos: alcanza con escritorio');

const D = '2026-12-25';
// Combina en los dos sentidos: tiene que dar lo mismo. `null` = esa clave no está.
const combinar = (p, base, uno, otro) => p.evaluate(([b, x, y]) => {
  window._syncEv = () => {}; window.showToast = () => {};
  const c = o => JSON.parse(JSON.stringify(o));
  return [_mergeStates(c(b), c(x), c(y)), _mergeStates(c(b), c(y), c(x))];
}, [base, uno, otro]);
const com = registro => ({ comidas: { alimentos: [], registro } });
const plan = dayPlan => ({ dayPlan });
const ok = cant => ({ ok: true, cant });

const CASOS = [
  ['vacía el día y el otro agrega otra comida', com({ [D]: { cena: { a: ok(1) } } }), com({}), com({ [D]: { cena: { a: ok(1) }, almuerzo: { b: ok(6) } } }), com({ [D]: { almuerzo: { b: ok(6) } } })],
  ['vacía la comida y el otro agrega un alimento en la misma', com({ [D]: { cena: { a: ok(1) }, desayuno: { c: ok(1) } } }), com({ [D]: { desayuno: { c: ok(1) } } }), com({ [D]: { cena: { a: ok(1), b: ok(2) }, desayuno: { c: ok(1) } } }), com({ [D]: { cena: { b: ok(2) }, desayuno: { c: ok(1) } } })],
  ['destilda un alimento y el otro le cambia la cantidad: gana la edición, entera', com({ [D]: { cena: { a: ok(1) } } }), com({}), com({ [D]: { cena: { a: ok(5) } } }), com({ [D]: { cena: { a: ok(5) } } })],
  ['vacía el día y el otro toca otro día', com({ [D]: { cena: { a: ok(1) } } }), com({}), com({ [D]: { cena: { a: ok(1) } }, '2026-12-24': { cena: { a: ok(3) } } }), com({ '2026-12-24': { cena: { a: ok(3) } } })],
  ['los dos vacían el día', com({ [D]: { cena: { a: ok(1) } }, '2026-12-24': { cena: { a: ok(3) } } }), com({ '2026-12-24': { cena: { a: ok(3) } } }), com({ '2026-12-24': { cena: { a: ok(3) } } }), com({ '2026-12-24': { cena: { a: ok(3) } } })],
  ['planificador: borra la única tarea del día y el otro agrega una', plan({ [D]: { tasks: [{ id: 't1', name: 'Uno' }] } }), plan({ x: 1 }), plan({ [D]: { tasks: [{ id: 't1', name: 'Uno' }, { id: 't2', name: 'Dos' }] } }), plan({ x: 1, [D]: { tasks: [{ id: 't2', name: 'Dos' }] } })],
];
CASOS.forEach(([nombre, base, uno, otro, esperado]) => test(nombre, async ({ cmPage: p }) => {
  expect(await combinar(p, base, uno, otro)).toEqual([esperado, esperado]);
}));

test('volver a combinar no cambia nada', async ({ cmPage: p }) => {
  const [, base, uno, otro, esperado] = CASOS[0];
  expect(await combinar(p, base, otro, esperado)).toEqual([esperado, esperado]);
  expect(await combinar(p, uno, esperado, esperado)).toEqual([esperado, esperado]);
});
