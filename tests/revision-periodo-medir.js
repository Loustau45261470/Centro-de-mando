'use strict';
// Medición fina del núcleo de las Revisiones: `node tests/revision-periodo-medir.js` (sin otras cosas corriendo).
// Meta: mediana menor a 150 ms para un año entero con datos ×3. Usa el mismo generador de datos inventados que la prueba.
const fs = require('fs'), path = require('path');
const P = require('../revision-periodo-calc.js'), R = require('../reportes.js');
const src = fs.readFileSync(path.join(__dirname, 'revision-periodo-calc.spec.js'), 'utf8');
const armar = new Function('R', src.slice(src.indexOf('function armar('), src.indexOf('const congelar')) + 'return armar;')(R);
const S = armar('2026-01-01', '2026-12-31', 3);
for (const [periodo, clave] of [['mensual', '2026-12'], ['trimestral', '2026-T4'], ['semestral', '2026-S2'], ['anual', '2026']]) {
  const t = [];
  for (let i = 0; i < 16; i++) { const a = performance.now(); P.rpRevision(S, periodo, clave, '2027-01-03'); t.push(performance.now() - a); }
  const resto = t.slice(1).sort((a, b) => a - b);   // la primera vuelta es en frío: va aparte
  console.log(periodo.padEnd(11), 'mediana', Math.round(resto[7]), 'ms · en frío', Math.round(t[0]), 'ms · máx', Math.round(resto[14]), 'ms');
}
console.log(S.transactions.length + ' movimientos');
