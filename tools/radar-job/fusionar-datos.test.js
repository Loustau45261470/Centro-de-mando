'use strict';
// Tests de fusionar-datos.js con datos INVENTADOS. Correr:  node --test tools/radar-job/fusionar-datos.test.js
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const F = require('./fusionar-datos.js');

const tri = (fin, v = 1) => ({ fecha_fin: fin, kpis: { ventas: { valor: v } } });
const arch = (trimestres, actualizado = null) => ({ v: 1, ticker: 'AAA', actualizado, trimestres });

test('fusionarKpis: add/add (los dos crearon el archivo): se conservan los trimestres de ambos lados, del más reciente al más viejo', () => {
  const suyo = arch({ '2026-Q3': tri('2026-09-30'), '2026-Q2': tri('2026-06-30') }, '2026-12-16T10:00:00Z');
  const mio = arch({ '2026-Q1': tri('2026-03-31'), '2025-Q4': tri('2025-12-31') }, '2026-12-17T01:00:00Z');
  const r = F.fusionarKpis(null, mio, suyo);
  assert.deepStrictEqual(Object.keys(r.trimestres), ['2026-Q3', '2026-Q2', '2026-Q1', '2025-Q4']);
  assert.strictEqual(r.actualizado, '2026-12-17T01:00:00Z');
});

test('fusionarKpis: de lo que ya existía solo se aplica lo que ESTA corrida cambió; lo que cambió el otro lado no se pisa', () => {
  const base = arch({ '2026-Q3': tri('2026-09-30', 1), '2026-Q2': tri('2026-06-30', 1) });
  const mio = arch({ '2026-Q3': tri('2026-09-30', 1), '2026-Q2': tri('2026-06-30', 1), '2026-Q1': tri('2026-03-31', 5) });   // agregué Q1
  const suyo = arch({ '2026-Q3': tri('2026-09-30', 9), '2026-Q2': tri('2026-06-30', 1) });                                  // el otro corrigió Q3
  const r = F.fusionarKpis(base, mio, suyo);
  assert.strictEqual(r.trimestres['2026-Q3'].kpis.ventas.valor, 9);
  assert.strictEqual(r.trimestres['2026-Q1'].kpis.ventas.valor, 5);
  assert.strictEqual(F.fusionarKpis(base, mio, null).trimestres['2026-Q1'].kpis.ventas.valor, 5); // el otro lado no lo tenía: queda el mío entero
});

test('fusionarEstado: procesados en unión, cola sin lo que saqué y con lo que el otro lado sembró, errores con mis cambios', () => {
  const q = (t, trimestre) => ({ ticker: t, trimestre, fecha_fin: '2026-03-31' });
  const base = { v: 1, ultima_corrida: '2026-12-16T00:00:00Z', procesados: { AAA: ['2026-Q3'] }, cola_backfill: [q('AAA', '2026-Q2'), q('AAA', '2026-Q1')], errores: [{ ticker: 'AAA', trimestre: '2026-Q1', mensaje: 'viejo', fecha: '2026-12-01' }] };
  const mio = { v: 1, ultima_corrida: '2026-12-17T01:00:00Z', procesados: { AAA: ['2026-Q3', '2026-Q2'] }, cola_backfill: [q('AAA', '2026-Q1')], errores: [] };   // procesé Q2 y limpié el error de Q1
  const suyo = { ...base, procesados: { AAA: ['2026-Q3'], BBB: [] }, cola_backfill: base.cola_backfill.concat([q('BBB', '2026-Q3'), q('BBB', '2026-Q2')]), historia_sembrada: { BBB: { tope: 40 } } };
  const r = F.fusionarEstado(base, mio, suyo);
  assert.deepStrictEqual(r.procesados, { AAA: ['2026-Q3', '2026-Q2'], BBB: [] });
  assert.deepStrictEqual(r.cola_backfill.map(p => p.ticker + p.trimestre), ['AAA2026-Q1', 'BBB2026-Q3', 'BBB2026-Q2']);
  assert.deepStrictEqual(r.errores, []);
  assert.strictEqual(r.ultima_corrida, '2026-12-17T01:00:00Z');
  assert.deepStrictEqual(r.historia_sembrada, { BBB: { tope: 40 } });
});

test('fusionar (git real): el conflicto add/add de kpis-<T>.json que tiró la corrida 49951406043 ya no pierde la extracción', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fusion-'));
  const g = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'core.autocrlf=false', ...a], { cwd: dir, encoding: 'utf8' }).trim();
  const w = (n, o) => { fs.mkdirSync(path.dirname(path.join(dir, n)), { recursive: true }); fs.writeFileSync(path.join(dir, n), JSON.stringify(o, null, 1) + '\n'); };
  const est = (procesados, cola) => ({ v: 1, ultima_corrida: null, procesados, cola_backfill: cola, errores: [] });
  const q = (t, trimestre, fin) => ({ ticker: t, trimestre, fecha_fin: fin });
  g('init', '-q'); w('README.json', {}); g('add', '.'); g('commit', '-qm', 'base');
  const base = g('rev-parse', 'HEAD');
  // mi corrida: crea kpis-AAA.json con 2 trimestres y marca procesados
  w('kpis-AAA.json', arch({ '2026-Q3': tri('2026-09-30'), '2026-Q2': tri('2026-06-30') }, '2026-12-17T01:00:00Z'));
  w('comunicados/estado.json', est({ AAA: ['2026-Q3', '2026-Q2'] }, []));
  g('add', '.'); g('commit', '-qm', 'mio');
  const mio = g('rev-parse', 'HEAD');
  // en paralelo, otro commit (desde la base) creó el MISMO archivo vacío y sembró la cola
  g('checkout', '-q', '-b', 'origin-main', base);
  w('kpis-AAA.json', arch({}, null));
  w('comunicados/estado.json', est({}, [q('AAA', '2026-Q3', '2026-09-30'), q('AAA', '2026-Q2', '2026-06-30'), q('AAA', '2026-Q1', '2026-03-31')]));
  g('add', '.'); g('commit', '-qm', 'suyo');
  assert.throws(() => g('rebase', mio), /CONFLICT|conflict|could not apply/i); // el camino de antes: falla
  g('rebase', '--abort');
  // el camino nuevo: reset a origin + fusión
  g('checkout', '-q', '-B', 'trabajo', 'origin-main');
  const tocados = F.fusionar({ dir, base, mio, log: () => {} });
  assert.deepStrictEqual(tocados.sort(), ['comunicados/estado.json', 'kpis-AAA.json']);
  const k = JSON.parse(fs.readFileSync(path.join(dir, 'kpis-AAA.json'), 'utf8'));
  assert.deepStrictEqual(Object.keys(k.trimestres), ['2026-Q3', '2026-Q2']);
  const e = JSON.parse(fs.readFileSync(path.join(dir, 'comunicados/estado.json'), 'utf8'));
  assert.deepStrictEqual(e.procesados, { AAA: ['2026-Q3', '2026-Q2'] });
  assert.deepStrictEqual(e.cola_backfill.map(p => p.trimestre), ['2026-Q1']); // lo que procesé sale de la cola que sembró el otro
});

test('subir-cambios.sh (repo remoto de verdad): con carrera add/add en kpis-<T>.json sube las dos cosas y la extracción no se pierde', () => {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'subir-'));
  const sh = (cwd, ...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'core.autocrlf=false', ...a], { cwd, encoding: 'utf8' }).trim();
  const remoto = path.join(raiz, 'remoto.git');
  fs.mkdirSync(remoto); sh(remoto, 'init', '-q', '--bare', '-b', 'main');
  const clonar = n => { const d = path.join(raiz, n); sh(raiz, 'clone', '-q', remoto, d); return d; };
  const w = (d, n, o) => { fs.mkdirSync(path.dirname(path.join(d, n)), { recursive: true }); fs.writeFileSync(path.join(d, n), JSON.stringify(o, null, 1) + '\n'); };
  const a = clonar('a');
  fs.mkdirSync(path.join(a, 'tools', 'radar-job'), { recursive: true });
  fs.copyFileSync(path.join(__dirname, 'fusionar-datos.js'), path.join(a, 'tools', 'radar-job', 'fusionar-datos.js'));
  w(a, 'comunicados/estado.json', { v: 1, ultima_corrida: null, procesados: {}, cola_backfill: [{ ticker: 'AAA', trimestre: '2026-Q3', fecha_fin: '2026-09-30' }, { ticker: 'AAA', trimestre: '2026-Q2', fecha_fin: '2026-06-30' }], errores: [] });
  sh(a, 'add', '.'); sh(a, 'commit', '-qm', 'base'); sh(a, 'branch', '-M', 'main'); sh(a, 'push', '-q', 'origin', 'main');
  const b = clonar('b');   // el «otro proceso»: crea kpis-AAA.json vacío y lo sube primero
  w(b, 'kpis-AAA.json', arch({}, null)); sh(b, 'add', '.'); sh(b, 'commit', '-qm', 'otro'); sh(b, 'push', '-q', 'origin', 'main');
  // la corrida (en `a`, que arrancó antes): extrajo 2 trimestres, creó kpis-AAA.json y sacó los pares de la cola
  w(a, 'kpis-AAA.json', arch({ '2026-Q3': tri('2026-09-30'), '2026-Q2': tri('2026-06-30') }, '2026-12-17T01:00:00Z'));
  w(a, 'comunicados/fuentes/AAA/2026-Q3/meta.json', { estado: 'ok' });
  w(a, 'comunicados/estado.json', { v: 1, ultima_corrida: '2026-12-17T01:00:00Z', procesados: { AAA: ['2026-Q3', '2026-Q2'] }, cola_backfill: [], errores: [] });
  sh(a, 'add', 'kpis-AAA.json', 'comunicados');
  const r = require('child_process').spawnSync('bash', [path.join(__dirname, 'subir-cambios.sh'), 'datos: prueba'], { cwd: a, encoding: 'utf8', env: { ...process.env, GITHUB_REF_NAME: 'main', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } });
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout + r.stderr, /conflicto al rebasar/);
  const v = clonar('verif');
  const k = JSON.parse(fs.readFileSync(path.join(v, 'kpis-AAA.json'), 'utf8'));
  assert.deepStrictEqual(Object.keys(k.trimestres), ['2026-Q3', '2026-Q2']);
  assert.ok(fs.existsSync(path.join(v, 'comunicados/fuentes/AAA/2026-Q3/meta.json')), 'las fuentes de la corrida también se suben');
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(v, 'comunicados/estado.json'), 'utf8')).procesados, { AAA: ['2026-Q3', '2026-Q2'] });
});
