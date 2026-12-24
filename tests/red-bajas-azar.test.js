// Red de bajas al azar sobre tareas, proyectos, metas del mes y trimestrales: borrar, mover y perder con semilla fija.
// Nunca vuelve lo borrado, nunca se duplica, siempre vuelve lo perdido. Incluye la medición de tiempo. Datos inventados.
// Corre sola (`node tests/red-bajas-azar.test.js`) o dentro de la suite. SEM=1,2,3 para elegir semillas.
'use strict';
const assert = require('assert');
const R = require('../red-bajas.js');

const copia = (o) => JSON.parse(JSON.stringify(o));
const norm = (p) => p.replace(/^q(?=\d-)/, 't');

function azar(semilla) {
  let a = semilla >>> 0;
  const n = () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { n, en: (k) => Math.floor(n() * k), de: (l) => l[Math.floor(n() * l.length)] };
}

const FECHAS = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'];
const TABS = ['vida', 'ia', 'salud'];
const MESES = ['2026-11', '2026-12'];

function sembrar(r) {
  let n = 0;
  const goals = {};
  FECHAS.forEach((f) => { goals[f] = Array.from({ length: 1 + r.en(4) }, () => ({ id: 'g' + (++n), text: 'T' + n })); });
  goals['2026-12-01'].push({ text: 'vieja sin id' });
  const nodo = (prof) => ({ id: 'n' + (++n), label: 'N' + n, children: prof < 3 ? Array.from({ length: r.en(4 - prof) }, () => nodo(prof + 1)) : [] });
  const proyectos = {};
  TABS.forEach((t) => { proyectos[t] = [nodo(0), nodo(0)]; });
  const monthlyGoals = {};
  TABS.forEach((t) => { monthlyGoals[t] = {}; MESES.forEach((m) => { monthlyGoals[t][m] = [{ id: 1, text: 'a' }, { id: 2, text: 'b' }]; }); });
  const periods = ['q1-2026', 't2-2026', 't3-2026'].map((id) => ({ id, label: id, objectives: [1, 2, 3].map((i) => ({ id: i, text: id + ' ' + i })) }));
  return { goals, proyectos, monthlyGoals, quarterlyObjectives: { activePeriod: 't2-2026', periods } };
}

// Recorrido propio de la prueba (independiente del de red-bajas): cada registro con su clave, su lista y sus ascendientes.
function recorrer(st) {
  const out = [];
  Object.entries(st.goals || {}).forEach(([f, l]) => l.forEach((x) => { if (x.id != null) out.push({ k: 'goals|' + x.id, x, l, donde: f, arriba: [] }); }));
  const arbol = (l, arriba, donde) => (l || []).forEach((x) => {
    const k = 'proyectos|' + x.id;
    out.push({ k, x, l, donde, arriba });
    arbol(x.children, [k].concat(arriba), k);
  });
  Object.entries(st.proyectos || {}).forEach(([t, l]) => arbol(l, [], t));
  Object.entries(st.monthlyGoals || {}).forEach(([s, ms]) => Object.entries(ms).forEach(([m, l]) => l.forEach((x) => out.push({ k: 'monthlyGoals|' + s + '|' + m + '|' + x.id, x, l, donde: s + m, arriba: [] }))));
  ((st.quarterlyObjectives || {}).periods || []).forEach((p) => {
    const kp = 'qPeriodos|' + norm(p.id);
    out.push({ k: kp, x: p, l: st.quarterlyObjectives.periods, donde: 'periodos', arriba: [] });
    p.objectives.forEach((x) => out.push({ k: 'quarterlyObjectives|' + norm(p.id) + '|' + x.id, x, l: p.objectives, donde: kp, arriba: [kp] }));
  });
  return out;
}
const quitar = (e) => { e.l.splice(e.l.indexOf(e.x), 1); };

let serie = 0;
function mover(r, st) {
  const e = r.de(recorrer(st));
  if (!e) return;
  const tipo = e.k.split('|')[0];
  if (tipo === 'goals') {
    const f = r.de(FECHAS.concat('2026-12-09'));
    quitar(e); (st.goals[f] || (st.goals[f] = [])).push(e.x);
  } else if (tipo === 'proyectos') {
    const dentro = new Set();
    (function marcar(x) { dentro.add(x); (x.children || []).forEach(marcar); })(e.x);
    const destinos = recorrer(st).filter((d) => d.k.startsWith('proyectos|') && !dentro.has(d.x));
    quitar(e);
    if (destinos.length && r.n() < 0.7) { const d = r.de(destinos).x; (d.children || (d.children = [])).push(e.x); } else { const t = r.de(TABS); (st.proyectos[t] || (st.proyectos[t] = [])).push(e.x); }
  } else if (tipo === 'monthlyGoals') {
    const [, s, m] = e.k.split('|'), otro = m === MESES[0] ? MESES[1] : MESES[0];
    quitar(e); e.x.id = 100 + (++serie); (st.monthlyGoals[s][otro] || (st.monthlyGoals[s][otro] = [])).push(e.x);
  } else {
    st.quarterlyObjectives.periods.forEach((p) => { p.id = norm(p.id); });   // _migrateQToT
  }
}
function perder(r, st) {
  const azarDe = r.n();
  if (azarDe < 0.05) { delete st.goals[r.de(Object.keys(st.goals))]; return; }
  if (azarDe < 0.08) { st.proyectos[r.de(TABS)] = null; return; }
  const e = r.de(recorrer(st));
  if (e) quitar(e);
}

function correrSemilla(semilla) {
  const r = azar(semilla);
  let nube = sembrar(r), libro = {}, ahora = 1;
  const borrados = new Set();
  const cuenta = { borrados: 0, movidos: 0, perdidos: 0, repuestos: 0 };
  for (let ronda = 0; ronda < 40; ronda++) {
    const local = copia(nube);
    for (let i = 0, ops = 1 + r.en(6); i < ops; i++) {
      const cual = r.en(3), antes = R.ids(local);
      if (cual === 2) { perder(r, local); cuenta.perdidos++; continue; }   // sin anotar
      if (cual === 0) { const e = r.de(recorrer(local)); if (e) { quitar(e); cuenta.borrados++; } } else { mover(r, local); cuenta.movidos++; }
      const res = R.anotar(libro, antes, R.ids(local), ++ahora);
      for (const k of antes.keys()) if (res.bajas[k] === ahora) borrados.add(k);
      libro = res.bajas;
    }
    const enLocal = new Set(recorrer(local).map((e) => e.k));
    enLocal.forEach((k) => borrados.delete(k));
    const antesDeTodo = JSON.stringify([local, nube]);
    const faltan = R.faltantes(nube, local, libro);
    const out = R.reponer(local, nube, faltan);
    const donde = 'semilla ' + semilla + ' ronda ' + ronda;
    assert.strictEqual(JSON.stringify([local, nube]), antesDeTodo, donde + ': no muta las entradas');
    const sal = recorrer(out), claves = sal.map((e) => e.k);
    assert.strictEqual(new Set(claves).size, claves.length, donde + ': duplicados ' + claves.filter((k, i) => claves.indexOf(k) !== i));
    const salida = new Map(sal.map((e) => [e.k, e]));
    for (const k of borrados) assert.ok(!salida.has(k), donde + ': volvió lo borrado ' + k);
    const viejos = recorrer(nube);
    for (const e of viejos) {
      if (enLocal.has(e.k)) continue;
      let cortado = borrados.has(e.k);
      for (const p of e.arriba) { if (cortado || enLocal.has(p)) break; cortado = borrados.has(p); }
      assert.strictEqual(salida.has(e.k), !cortado, donde + ': ' + (cortado ? 'volvió lo de adentro de algo borrado ' : 'no volvió lo perdido ') + e.k);
      if (cortado) continue;
      cuenta.repuestos++;
      // Vuelve donde estaba en la nube (mismo día, mismo padre, misma lista).
      assert.strictEqual(salida.get(e.k).donde, e.donde, donde + ': lugar de ' + e.k);
    }
    for (const k of claves) assert.ok(enLocal.has(k) || viejos.some((e) => e.k === k), donde + ': apareció ' + k);
    assert.deepStrictEqual(R.faltantes(nube, out, libro), [], donde + ': queda algo sin reponer');
    nube = copia(out);
  }
  return cuenta;
}

// ~8.000 registros: faltantes() corre en cada guardado.
function medir() {
  const goals = {};
  for (let d = 0; d < 400; d++) goals['d' + d] = Array.from({ length: 12 }, (_, i) => ({ id: 'g' + d + '_' + i, text: 'Tarea ' + i, done: false, q: 'ni' }));
  let n = 0;
  const nodo = (prof) => ({ id: 'n' + (++n), label: 'N', children: prof < 2 ? Array.from({ length: 6 }, () => nodo(prof + 1)) : [] });
  const proyectos = { vida: Array.from({ length: 40 }, () => nodo(0)) };
  const monthlyGoals = { vida: {} };
  for (let m = 0; m < 60; m++) monthlyGoals.vida['m' + m] = Array.from({ length: 10 }, (_, i) => ({ id: i, text: 'x' }));
  const transactions = Array.from({ length: 900 }, (_, i) => ({ id: 't' + i, amount: i }));
  const st = { goals, proyectos, monthlyGoals, transactions };
  const total = R.ids(st).size, local = copia(st), t = [];
  for (let i = 0; i < 40; i++) { const a = process.hrtime.bigint(); R.faltantes(st, local, {}); t.push(Number(process.hrtime.bigint() - a) / 1e6); }
  t.sort((x, y) => x - y);
  return { total, mediana: t[20], p90: t[36] };
}

const SEMILLAS = (process.env.SEM || '1,2,3,4,5,6,7,8,9,10,11,12').split(',').map(Number);
function correr() {
  const suma = {};
  SEMILLAS.forEach((s) => { Object.entries(correrSemilla(s)).forEach(([k, v]) => { suma[k] = (suma[k] || 0) + v; }); });
  return suma;
}

if (require.main === module) {
  console.log('red-bajas azar: ' + SEMILLAS.length + ' semillas OK', JSON.stringify(correr()));
  const m = medir();
  console.log('faltantes() con ' + m.total + ' registros: mediana ' + m.mediana.toFixed(2) + ' ms, p90 ' + m.p90.toFixed(2) + ' ms');
  assert.ok(m.total >= 8000 && m.mediana < 10, 'más de 10 ms');
} else {
  const { test } = require('@playwright/test');
  test('red-bajas al azar: nunca vuelve lo borrado ni se duplica; lo perdido vuelve', () => { correr(); });
}
