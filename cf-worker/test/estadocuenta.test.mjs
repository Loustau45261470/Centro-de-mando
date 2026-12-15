// transformarEstadoCuenta (src/index.js): efectivo = saldo proyectado a la liquidación más lejana de IOL (una venta a 24 hs ya cuenta).
// Montos inventados. Correr: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const SRC = fs.readFileSync(new URL('../src/index.js', import.meta.url), 'utf8');
function tomar(nombre) {
  const i = SRC.indexOf('function ' + nombre + '(');
  assert.ok(i >= 0, 'no está ' + nombre);
  let n = 0, j = SRC.indexOf('{', i);
  for (; j < SRC.length; j++) { if (SRC[j] === '{') n++; else if (SRC[j] === '}' && --n === 0) break; }
  return SRC.slice(i, j + 1);
}
const linea = (nombre) => SRC.split('\n').find((l) => l.startsWith('const ' + nombre + ' = '));
const plazos = SRC.match(/const PLAZOS_IOL = \[[^\]]*\];/)[0];
const fn = new Function([plazos, linea('numOrNull'), linea('esUsd'), tomar('transformarEstadoCuenta'), 'return transformarEstadoCuenta;'].join('\n'))();

const cuenta = (saldo, saldos, moneda = 'peso_Argentino') => ({ moneda, tipo: 'inversion_Argentina_Pesos', disponible: saldo, saldo, saldos });
const s = (liquidacion, saldo) => ({ liquidacion, saldo, comprometido: 0, disponible: saldo, disponibleOperar: saldo });

test('venta a 24 hs (forma real de IOL: cada plazo trae solo lo que se liquida ahí): inmediato 800 + 24 hs 399.200 = 400.000', () => {
  const r = fn({ cuentas: [cuenta(800, [s('inmediato', 800), s('hrs24', 399200), s('hrs48', 0), s('hrs72', 0), s('masHrs72', 0)])] });
  assert.equal(r.ARS.saldo, 400000);
  assert.equal(r.ARS.disponible, 800);
  assert.deepEqual(r.ARS.plazos, { inmediato: 800, hrs24: 399200, hrs48: 0, hrs72: 0, mashrs72: 0 });
});

test('una compra pendiente entra negativa en su plazo y baja el efectivo (no se cuenta dos veces con la posición nueva)', () => {
  const r = fn({ cuentas: [cuenta(500000, [s('inmediato', 500000), s('hrs24', -400000), s('masHrs72', 0)])] });
  assert.equal(r.ARS.saldo, 100000);
});

test('sin saldos[] usa el saldo de la cuenta, como antes', () => {
  const r = fn({ cuentas: [cuenta(1234.5, undefined)] });
  assert.equal(r.ARS.saldo, 1234.5);
});

test('dólares por separado y sin cuentas → null', () => {
  const r = fn({ cuentas: [cuenta(10, [s('inmediato', 10), s('hrs24', 50)], 'dolar_Estadounidense')] });
  assert.equal(r.USD.saldo, 60);
  assert.equal(r.ARS.saldo, 0);
  assert.equal(fn({ cuentas: [] }), null);
});
