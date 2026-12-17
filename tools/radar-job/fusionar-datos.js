#!/usr/bin/env node
'use strict';
// ════════════════════════════════════════════════════════════════════════════════
// Radar v2 — FUSIÓN de lo que guardó una corrida de comunicados-extraer con lo que otro proceso subió mientras tanto.
//
// Por qué: «git pull --rebase» falla (CONFLICT add/add en kpis-<T>.json) cuando alguien creó o tocó el mismo archivo en paralelo
// (un commit manual, comunicados-descarga que deja el kpis-<T>.json vacío de una empresa nueva…) y la corrida perdía TODA su
// extracción. Acá, en vez de reaplicar un commit, se parte de lo que hay en origin y se le suman SOLO los cambios de esta corrida
// (los que difieren de la base con la que arrancó), por trimestre. Es una fusión de tres vías: base (donde arrancó la corrida), mío
// (lo que guardó) y suyo (lo que hay ahora en origin).
//
//   node fusionar-datos.js --base <sha> --mio <sha> --datos <carpeta>
// Con la carpeta ya reseteada a origin, reescribe kpis-<T>.json y comunicados/estado.json de los archivos que la corrida tocó
// (git diff --name-only base mio). Sin dependencias; Node ≥ 18.
// ════════════════════════════════════════════════════════════════════════════════
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const clon = o => JSON.parse(JSON.stringify(o));
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const json = o => JSON.stringify(o, null, 1) + '\n'; // mismo formato que guardar.js
const mayor = (a, b) => (a == null ? b : b == null ? a : String(a) >= String(b) ? a : b);

// kpis-<T>.json: parte de «suyo» y le pone los trimestres que ESTA corrida agregó o cambió respecto de «base» (base puede no existir).
function fusionarKpis(base, mio, suyo) {
  if (!suyo) return clon(mio);
  const res = clon(suyo);
  const trBase = (base && base.trimestres) || {};
  res.trimestres = res.trimestres || {};
  for (const [q, v] of Object.entries((mio && mio.trimestres) || {})) if (!igual(v, trBase[q])) res.trimestres[q] = clon(v);
  res.trimestres = Object.fromEntries(Object.entries(res.trimestres).sort((a, b) => String(b[1].fecha_fin).localeCompare(String(a[1].fecha_fin)))); // como guardar.js
  res.actualizado = mayor(res.actualizado, mio && mio.actualizado);
  return res;
}

// comunicados/estado.json: procesados = unión; cola_backfill = la de «suyo» menos lo que esta corrida sacó (y menos lo ya procesado) más lo que sumó;
// errores = los de «suyo», con los cambios de esta corrida (los que anotó o limpió); historia_sembrada = unión (gana lo de «suyo»).
function fusionarEstado(base, mio, suyo) {
  if (!suyo) return clon(mio);
  base = base || {};
  const res = clon(suyo);
  const clave = p => p.ticker + ':' + p.trimestre;
  res.procesados = res.procesados || {};
  for (const [t, lista] of Object.entries(mio.procesados || {})) {
    const l = res.procesados[t] = res.procesados[t] || [];
    for (const q of lista) if (!l.includes(q)) l.push(q);
  }
  const enBase = new Set((base.cola_backfill || []).map(clave)), enMio = new Set((mio.cola_backfill || []).map(clave));
  const quitadas = new Set([...enBase].filter(k => !enMio.has(k)));
  const cola = (res.cola_backfill || []).filter(p => !quitadas.has(clave(p)));
  const hay = new Set(cola.map(clave));
  for (const p of mio.cola_backfill || []) if (!enBase.has(clave(p)) && !hay.has(clave(p))) { cola.push(p); hay.add(clave(p)); }
  res.cola_backfill = cola.filter(p => !(res.procesados[p.ticker] || []).includes(p.trimestre));
  const ce = e => e.ticker + ':' + e.trimestre;
  const errBase = new Map((base.errores || []).map(e => [ce(e), e])), errMio = new Map((mio.errores || []).map(e => [ce(e), e]));
  let errores = (res.errores || []).filter(e => !(errBase.has(ce(e)) && !errMio.has(ce(e)))); // las que esta corrida limpió
  for (const [k, e] of errMio) if (!igual(e, errBase.get(k))) errores = errores.filter(x => ce(x) !== k).concat([e]); // las que anotó o cambió
  res.errores = errores;
  res.ultima_corrida = mayor(res.ultima_corrida, mio.ultima_corrida);
  if (mio.historia_sembrada) res.historia_sembrada = { ...mio.historia_sembrada, ...(res.historia_sembrada || {}) };
  return res;
}

const git = (dir, ...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', maxBuffer: 64e6 });
const mostrar = (dir, sha, archivo) => { try { return JSON.parse(git(dir, 'show', `${sha}:${archivo}`)); } catch (_) { return null; } };
const leer = (dir, archivo) => { try { return JSON.parse(fs.readFileSync(path.join(dir, archivo), 'utf8')); } catch (_) { return null; } };

function fusionar({ dir, base, mio, log = console.log }) {
  const tocados = git(dir, 'diff', '--name-only', base, mio).split('\n').filter(f => /^kpis-[A-Za-z0-9.-]+\.json$/.test(f) || f === 'comunicados/estado.json');
  for (const f of tocados) {
    const m = mostrar(dir, mio, f);
    if (!m) continue;
    const r = f === 'comunicados/estado.json' ? fusionarEstado(mostrar(dir, base, f), m, leer(dir, f)) : fusionarKpis(mostrar(dir, base, f), m, leer(dir, f));
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.writeFileSync(path.join(dir, f), json(r));
    log(`fusionado ${f}`);
  }
  return tocados;
}

if (require.main === module) {
  const a = n => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : null; };
  const dir = a('--datos'), base = a('--base'), mio = a('--mio');
  if (!dir || !base || !mio) { console.error('Uso: fusionar-datos.js --base <sha> --mio <sha> --datos <carpeta>'); process.exit(2); }
  fusionar({ dir: path.resolve(dir), base, mio });
}
module.exports = { fusionarKpis, fusionarEstado, fusionar };
