// Buscador de fallas de sync en TODAS las secciones. Datos inventados. Nivel A: _mergeStates con miles de secuencias. Nivel B: guardado real.
// Repetir: SEMA=<semilla> (Nivel A) · SEMB=<semilla> (Nivel B, con CIERRE=1 si la corrida lo decía) · TRAZA=1 muestra cada paso del B.
// Cuánto corre: A_N secuencias, A_SEG segundos como tope. Las fallas conocidas (T#) están en tests/support/estado-total.js y no hacen fallar.
'use strict';
const path = require('path');
const { test, expect, idle, abrir, quieto, senal, ss, init, ed, pc, nube, base } = require('./support/nube-realista');
const ET = require('./support/estado-total');
test.skip(({ isMobile }) => isMobile, 'lógica de datos: alcanza con escritorio');

const lista = (v, def) => (v ? v.split(',').map(Number) : def);
async function preparar(p) {
  await p.addScriptTag({ path: path.join(__dirname, 'support', 'estado-total.js') });
  await p.evaluate(() => { window._syncEv = () => {}; window.showToast = () => {}; });
}
function informe(r) {
  const nuevas = [], conocidas = {};
  let conError = 0;
  Object.entries(r.grupos).forEach(([g, G]) => G.casos.forEach(c => {
    if (c.t) conocidas[c.t] = (conocidas[c.t] || 0) + 1;
    else nuevas.push(g);
    if (!c.t && c.clave === 'NUEVA+error' && conError++ >= 8) return;   // todas son la misma causa (confirmación perdida): se muestran unas pocas
    console.log(`[A] ${c.clave} · ${g} · ${G.n} secuencias · SEMA=${c.semilla}\n      pasos: ${c.pasos}\n      ${c.dif}`);
  }));
  console.log(`[A] ${r.n} secuencias, ${r.ops} operaciones en ${(r.ms / 1000).toFixed(1)} s (${Math.round(r.n / Math.max(1, r.ms - r.msReducir) * 60000)}/min sin contar ${(r.msReducir / 1000).toFixed(1)} s de reducir casos) · con falla ${r.conFalla} · orden distinto ${r.orden}`);
  console.log('[A] operaciones por sección: ' + JSON.stringify(r.secciones));
  console.log('[A] conocidas: ' + JSON.stringify(conocidas) + ' · grupos NUEVOS: ' + nuevas.length + ' (de ellos con escritura que dio error: ' + conError + ')');
  return nuevas;
}

test('A modelo: dos equipos, todas las secciones', async ({ cmPage: p }) => {
  test.setTimeout(20 * 60000);
  await preparar(p);
  const n = Number(process.env.A_N || 300), inicio = Number(process.env.A_INICIO || 1000);
  const semillas = lista(process.env.SEMA, Array.from({ length: n }, (_, i) => inicio + i));
  console.log(`[A] semillas ${semillas[0]}..${semillas[semillas.length - 1]} · claves afuera: ${ET.AFUERA.join(', ')}`);
  const r = await p.evaluate(([s, ms]) => window.ET.nivelA(s, { ms }), [semillas, Number(process.env.A_SEG || 60) * 1000]);
  const nuevas = informe(r);
  expect(nuevas, 'fallas que no están en la lista de conocidas (ver los pasos arriba)').toEqual([]);
});

// El buscador tiene que ver una combinación rota: se rompe _merge3 en la memoria de la página (app.js no se toca).
test('A se entera si la combinación está rota', async ({ cmPage: p }) => {
  test.setTimeout(5 * 60000);
  await preparar(p);
  const r = await p.evaluate(() => {
    const bien = window._merge3;
    window._merge3 = function (b, l, c, ruta) { return Array.isArray(l) && Array.isArray(c) && JSON.stringify(l) !== JSON.stringify(c) && JSON.stringify(l) !== JSON.stringify(b) && JSON.stringify(c) !== JSON.stringify(b) ? c : bien(b, l, c, ruta); };   // descarta las altas propias
    const x = window.ET.nivelA(Array.from({ length: 80 }, (_, i) => 5001 + 2 * i), { ms: 60000 });
    window._merge3 = bien;
    return x;
  });
  const nuevos = Object.values(r.grupos).flatMap(G => G.casos).filter(c => !c.t);   // semillas impares: sin escrituras que den error, así sin romper nada no hay casos nuevos
  console.log(`[roto] ${r.conFalla}/${r.n} secuencias con falla, ${nuevos.length} casos no conocidos. Ej.: ${nuevos[0] && nuevos[0].pasos}`);
  expect(nuevos.length).toBeGreaterThan(5);
});

// ── Camino real: la escritura llega a la nube pero da error, y la PC escribe encima antes de que este equipo la vuelva a leer ──
// Falla real del 24/12/2026: el ancestro quedaba viejo y en lo que se volvía a tocar ganaba la nube (confirmacion-perdida en app.js).
async function confirmacionPerdida(p, cambio, enLaPc, despues, reabrir) {
  await base(p); await ss(p, '__sordo', '1'); await ss(p, '__perdido', '1');
  await ed(p, cambio); await p.waitForTimeout(2600); await idle(p);
  await pc(p, enLaPc); await ss(p, '__perdido', null);
  await ed(p, despues);
  if (reabrir) { await p.addInitScript(() => { try { sessionStorage.removeItem('_cmVentana'); } catch (e) {} }); await ss(p, '__sordo', null); await abrir(p); }   // cierre real: ventana nueva
  await quieto(p); await ss(p, '__sordo', null);
  return nube(p);
}
const monto = (id, v) => `st.cardPayments.find(x=>x.id==='${id}').amount=${v}`;
test('C confirmación perdida: la edición siguiente no se revierte', async ({ cmPage: p }) => {
  test.setTimeout(120000);
  expect(await confirmacionPerdida(p, monto('p1', 111), "st.cardPayments.push(P('p9',900))", monto('p1', 222))).toBe('p1:222,p2:200,p9:900');
});
test('C confirmación perdida: lo que la PC borró no revive', async ({ cmPage: p }) => {
  test.setTimeout(120000);
  expect(await confirmacionPerdida(p, "st.cardPayments.push(P('p5',500))", "st.cardPayments=st.cardPayments.filter(x=>x.id!=='p5')", monto('p2', 201))).toBe('p1:100,p2:201');
});

test('C confirmación perdida: lo que se borra acá no revive', async ({ cmPage: p }) => {
  test.setTimeout(120000);   // la PC solo cambia otra cosa (p9): alcanza para que lo recién borrado vuelva
  expect(await confirmacionPerdida(p, "st.cardPayments.push(P('p5',500))", "st.cardPayments.push(P('p9',900))", "st.cardPayments=st.cardPayments.filter(x=>x.id!=='p5')")).toBe('p1:100,p2:200,p9:900');
});

test('C confirmación perdida: cerrar la app antes de guardar y volver a abrirla', async ({ cmPage: p }) => {
  test.setTimeout(120000);
  expect(await confirmacionPerdida(p, monto('p1', 111) + ";st.cardPayments.push(P('p5',500))", "st.cardPayments.push(P('p9',900))", monto('p1', 222) + ";st.cardPayments=st.cardPayments.filter(x=>x.id!=='p5')", true)).toBe('p1:222,p2:200,p9:900');
});
test('C confirmación perdida: ya combinada, lo que el otro equipo agregó se puede borrar acá', async ({ cmPage: p }) => {
  test.setTimeout(120000);   // el envío recordado no puede volver a usarse como ancestro después de combinar
  await confirmacionPerdida(p, monto('p1', 111), "st.cardPayments.push(P('p9',900))", monto('p1', 222));
  await pc(p, "st.cardPayments.push(P('p8',800))"); await quieto(p);
  await ed(p, "st.cardPayments=st.cardPayments.filter(x=>x.id!=='p9')"); await quieto(p);
  expect(await nube(p)).toBe('p1:222,p2:200,p8:800');
});

const CREA = monto('p1', 111) + ";st.cardPayments.push(P('p5',500))", SIGUE = monto('p1', 222) + ";st.cardPayments=st.cardPayments.filter(x=>x.id!=='p5')";
async function perdida(p) { await base(p); await ss(p, '__sordo', '1'); await ss(p, '__perdido', '1'); await ed(p, CREA); await p.waitForTimeout(2600); await idle(p); await ss(p, '__perdido', null); }
test('C confirmación perdida: el otro equipo guarda 60 veces encima', async ({ cmPage: p }) => {
  test.setTimeout(120000); await perdida(p);
  for (let i = 0; i < 60; i++) await pc(p, "st.cardPayments=st.cardPayments.filter(x=>x.id!=='p9').concat(P('p9'," + (900 + i) + "))");
  await ed(p, SIGUE); await quieto(p);
  expect(await nube(p)).toBe('p1:222,p2:200,p9:959');
});
test('C confirmación perdida: el guardado del cierre no llega y no tapa al que sí llegó', async ({ cmPage: p }) => {
  test.setTimeout(120000); await perdida(p);
  await ss(p, '__txno', '1'); await ed(p, SIGUE); await p.evaluate(() => _fbFlush()); await idle(p);   // cierre con mala señal: lee la caché y la escritura falla
  await pc(p, "st.cardPayments.push(P('p9',900))"); await ss(p, '__txno', null);
  await p.evaluate(() => saveState()); await quieto(p);
  expect(await nube(p)).toBe('p1:222,p2:200,p9:900');
});
test('C confirmación perdida: restaurar una versión sin señal se deshace y no la olvida', async ({ cmPage: p }) => {
  test.setTimeout(120000); await perdida(p);
  await pc(p, "st.cardPayments.push(P('p9',900))"); await ss(p, '__red', 'no');
  await ed(p, SIGUE); await p.evaluate(() => { const v = JSON.parse(JSON.stringify(_diario())); v.cardPayments = []; _forceSaveOnce = true; _applyRemoteState(JSON.stringify(v), Date.now()); saveState(); });
  await quieto(p); await senal(p, true); await p.evaluate(() => saveState()); await quieto(p);
  expect(await nube(p)).toBe('p1:222,p2:200,p9:900');
});

// ── Nivel B: el guardado real con cortes, cierres y recargas ──
const DERIVADAS = ['nwHistory', 'accountHistory', '_espacioHist', 'achievementLog', 'streak'];   // las calcula la app sola
// advances (workspace.js, setDone) repite la fecha si se tilda, destilda y tilda el mismo día aun con un solo equipo, y combinar la deja una vez.
// Quien la usa cuenta por mes sin repetir (gamemode.js): se compara como conjunto. Una fecha que falte o sobre se sigue viendo.
const sinRepetidas = n => { if (Array.isArray(n)) n.forEach(sinRepetidas); else if (n && typeof n === 'object') { if (Array.isArray(n.advances)) n.advances = [...new Set(n.advances)]; Object.values(n).forEach(sinRepetidas); } };
const sinDerivadas = s => { const o = ET.clon(s); DERIVADAS.forEach(k => delete o[k]); sinRepetidas(o.proyectos); return o; };
const leerS = p => p.evaluate(() => JSON.parse(JSON.stringify(S)));
const leerNube = p => p.evaluate(async () => JSON.parse(await _docStateRaw(JSON.parse(sessionStorage.getItem('__srv')))));
// Como la app en el otro equipo: escribe solo si la nube sigue en la versión que leyó. Sin eso pisaba un guardado que entraba entre la lectura y la escritura (falso positivo, 24/12/2026).
const versionNube = p => p.evaluate(() => sessionStorage.getItem('__srv'));
const escribirNube = (p, st, leida) => p.evaluate(([st, leida]) => { if (sessionStorage.getItem('__srv') !== leida) return false; const sa = Date.now(); __pc({ state: JSON.stringify(st), _savedAt: sa, _wid: 'pc' + sa + Math.random(), _dev: 'PC', _prev: window._linaje ? _linaje(JSON.parse(sessionStorage.getItem('__srv'))) : [] }); return true; }, [st, leida]);

// Acciones con las funciones de la app (corren en la página). Devuelven false si no había sobre qué actuar.
const REALES = {
  'habito': a => { const h = (S.habitTrackers.salud || [])[0]; if (!h) return false; setHabitDay('salud', h.id, a.dia, (h.days || {})[a.dia] ? '' : 'done'); return true; },
  'gasto': a => {
    const set = (id, v) => { const e = document.getElementById(id); if (!e) return; if (e.tagName === 'SELECT' && ![...e.options].some(o => o.value === v)) e.add(new Option(v, v)); e.value = v; };
    set('txnName', a.texto); set('txnType', a.n % 2 ? 'income' : 'expense'); set('txnAmount', String(1 + a.n % 500)); set('txnCurrency', 'ARS'); set('txnAccount', 's1'); set('txnCategory', ''); addTransaction(); return true; },
  'borrar-gasto': () => { const t = S.transactions.find(x => !String(x.id).startsWith('b') && x.accountId === 's1'); if (!t) return false; window.confirm = () => true; deleteTransaction(t.id); return true; },
  'tarea-nueva': a => { document.getElementById('newGoalText').value = a.texto; addGoal('today'); return true; },
  'tarea-tildar': () => { const d = getActiveDate(), i = (S.goals[d] || []).findIndex(g => !String(g.id).startsWith('b')); if (i < 0) return false; toggleGoal(d, i); return true; },
  'tarea-borrar': () => { const d = getActiveDate(), i = (S.goals[d] || []).findIndex(g => !String(g.id).startsWith('b')); if (i < 0) return false; deleteGoal(d, i); return true; },
  'comida': a => { const ok = !(((S.comidas.registro[a.dia] || {}).cena || {}).s0 || {}).ok; comSetOk(a.dia, 'cena', 's0', ok); saveState(); return true; },
  'proyecto-nuevo': a => { const c = window.Proyectos.get('vida').find(n => n.id === 'c0vida'); if (!c) return false; const n = window.Proyectos.newNode(a.texto); n.id = 'w' + a.n + a.texto; c.children.push(n); window.Proyectos.save('vida'); return true; },
  'proyecto-tildar': () => { const c = window.Proyectos.get('vida').find(n => n.id === 'c0vida'), x = c && c.children.find(n => String(n.id).startsWith('w')); if (!x) return false; window.Proyectos.setDone('vida', x.id, !x.done); return true; },
  'proyecto-borrar': () => { const c = window.Proyectos.get('vida').find(n => n.id === 'c0vida'), x = c && c.children.find(n => String(n.id).startsWith('w')); if (!x) return false; window.Proyectos.removeById('vida', x.id); return true; },
};
// La foto de antes, la acción y la de después van en el mismo paso de la página: nada de la sync se puede colar en el medio.
const real = (p, nombre, arg) => p.evaluate(([src, a]) => { const f = eval('(' + src + ')'), antes = JSON.stringify(S), ok = f(a); return { ok, antes: JSON.parse(antes), despues: JSON.parse(JSON.stringify(S)) }; }, [REALES[nombre].toString(), arg]);

// Operaciones de lo real, sacadas comparando S antes y después, para aplicarlas a la verdad. Lo que se vació se borra hoja por hoja.
function opsDe(antes, despues, ruta, out) {
  if (JSON.stringify(antes) === JSON.stringify(despues)) return out;
  const esObj = v => !!v && typeof v === 'object' && !Array.isArray(v), conId = a => Array.isArray(a) && a.every(x => esObj(x) && x.id != null);
  if (ruta[0] === 'accounts' && ruta[ruta.length - 1] === 'balance') out.push({ k: 'inc', p: ruta, d: despues - antes });
  else if (ruta[0] === 'comidas' && esObj(antes) && despues === undefined) Object.keys(antes).forEach(k => opsDe(antes[k], undefined, ruta.concat(k), out));
  else if (despues === undefined) out.push({ k: 'del', p: ruta, poda: ruta[0] === 'comidas' ? 3 : 0 });
  else if ((Array.isArray(antes) || Array.isArray(despues)) && conId(antes || []) && conId(despues || [])) {
    const a = new Map((antes || []).map(x => [x.id, x])), d = new Map(despues.map(x => [x.id, x]));
    a.forEach((x, id) => { if (!d.has(id)) out.push({ k: 'del', p: ruta.concat({ id }) }); });
    d.forEach((x, id) => { if (!a.has(id)) out.push({ k: 'add', p: ruta.concat({ id }), v: x }); else opsDe(a.get(id), x, ruta.concat({ id }), out); });
  } else if (Array.isArray(despues) && (Array.isArray(antes) || antes === undefined)) {
    const t = x => JSON.stringify(x), a = (antes || []).map(t), d = despues.map(t);
    (antes || []).forEach(x => { if (!d.includes(t(x))) out.push({ k: 'pull', p: ruta, v: x }); });
    despues.forEach(x => { if (!a.includes(t(x))) out.push({ k: 'push', p: ruta, v: x }); });
  } else if (esObj(despues) && (esObj(antes) || antes === undefined)) new Set([...Object.keys(antes || {}), ...Object.keys(despues)]).forEach(k => opsDe((antes || {})[k], despues[k], ruta.concat(k), out));
  else out.push({ k: 'set', p: ruta, v: despues });
  return out;
}

async function sembrar(p) {
  await idle(p);
  const base = ET.estadoBase();
  // tareas y comidas reales van sobre el día activo
  await p.evaluate(base => {
    const st = Object.assign(JSON.parse(JSON.stringify(S)), base);
    st.quarterlyObjectives.activePeriod = base.quarterlyObjectives.periods[0].id;
    const s = JSON.stringify(st); localStorage.setItem('lifedash_v2', s); ['_pendingCloudSave', '_lastSyncedStateStr', '_bajasManuales'].forEach(k => localStorage.removeItem(k));
    sessionStorage.setItem('__srv', JSON.stringify({ state: s, _savedAt: Date.now() - 5000, _wid: 'v0', _dev: 'PC' }));
  }, base);
  await p.addInitScript(init);
  await p.addInitScript({ path: path.join(__dirname, 'support', 'estado-total.js') });
  await abrir(p); await quieto(p);
}

for (const semilla of lista(process.env.SEMB, [71])) test('B guardado real ' + semilla, async ({ cmPage: p, consoleErrors }) => {
  test.setTimeout(6 * 60000);
  const rnd = ET.azar(semilla), tr = [], usadas = {}, vaciados = new Set();   // días de comidas de los que alguien borró algo (T7)
  // Comida tildada en los dos equipos y con cantidad en uno solo: queda la cantidad y está bien. Por comida: qué puso cada uno.
  const tildes = new Map();
  // Un equipo borra algo y el otro lo edita DESPUÉS sin haber visto el borrado: la edición gana y vuelve (_merge3, a propósito). Solo ese
  // orden: si la edición fue antes del borrado, que vuelva se sigue viendo como falla.
  const borro = new Map(), editoTrasBorrado = new Set();
  const anotar = (o, lado) => (o.ops || [o]).forEach(x => {
    const ids = x.p.map(q => q && typeof q === 'object' ? String(q.id) : null), ult = ids[ids.length - 1];
    if (x.k === 'del' && ult) borro.set(ult, lado);
    else if (x.k === 'add' && ult) borro.delete(ult);
    else ids.forEach(id => { if (id && borro.has(id) && borro.get(id) !== lado) editoTrasBorrado.add(id); });
    if (x.p[0] !== 'comidas') return;
    const k = x.p.slice(0, 5).join('/');
    if (x.k === 'del') { vaciados.add(x.p[2]); tildes.delete(k); return; }
    const cant = x.p[5] === 'cant' ? x.v : x.p.length === 5 && x.v ? x.v.cant : undefined;
    if (cant !== undefined) tildes.set(k, Object.assign(tildes.get(k) || {}, { [lado]: cant }));
  });
  await sembrar(p);
  const verdad = await leerNube(p), inicio = ET.clon(verdad);
  let k = 0;
  for (let i = 0; i < Number(process.env.B_PASOS || 30); i++) {
    const q = rnd(12);
    if (q === 0) { const s = rnd(2); tr.push('señal' + s); await senal(p, !!s); await p.waitForTimeout(150); }
    else if (q === 1) { const s = rnd(2); tr.push('sordo' + s); await ss(p, '__sordo', s ? '1' : null); }
    else if (q === 2) { const s = rnd(2), w = [0, 100, 600, 2700][rnd(4)]; tr.push('abre' + (s ? 'Con' : 'Sin') + w); await ss(p, '__red', s ? '' : 'no'); await abrir(p, w); }
    else if (q <= 5) {   // la PC cambia cosas sobre lo que hay en la nube
      let leida = await versionNube(p), st = await leerNube(p); const ops = [];
      for (let j = 0, n = 1 + rnd(4); j < n; j++) { const op = ET.generar(rnd, st, () => 'b' + semilla + '_' + k++, { pre: 'b', par: 1 }); if (op && ET.aplicar(st, op)) ops.push(op); }
      if (process.env.CRUCE) { await p.waitForTimeout(2600); await idle(p); }   // deja entrar un guardado de la app entre la lectura y la escritura
      let hechas = ops;
      while (!await escribirNube(p, st, leida)) { leida = await versionNube(p); st = await leerNube(p); hechas = ops.filter(op => ET.aplicar(st, op)); }
      hechas.forEach(op => { ET.aplicarVerdad(verdad, op); anotar(op, 'pc'); });
      tr.push('PC[' + hechas.map(op => op.sec + ':' + ET.texto((op.ops ? op.ops[0] : op).p)).join(' ') + ']'); await p.waitForTimeout(80);
    } else {
      let nombre, ops;
      if (q <= 8) {
        const nombres = Object.keys(REALES); nombre = nombres[rnd(nombres.length)];
        const r = await real(p, nombre, { n: rnd(100000), texto: 'inv' + semilla + '_' + k++, dia: ET.DIAS[2 * rnd(3)] });
        if (!r.ok) continue;
        ops = opsDe(sinDerivadas(r.antes), sinDerivadas(r.despues), [], []);
      } else {   // cualquier otra sección: se escribe S y se guarda, y a la verdad va la misma operación
        const op = ET.generar(rnd, await leerS(p), () => 'a' + semilla + '_' + k++, { pre: 'a', par: 0 });
        if (!op || !await p.evaluate(op => { const x = window.ET.aplicar(S, op); if (x) saveState(); return x; }, op)) continue;
        nombre = op.sec; ops = [op];
      }
      ops.forEach(o => { ET.aplicarVerdad(verdad, o); anotar(o, 'yo'); });
      usadas[nombre] = (usadas[nombre] || 0) + 1; tr.push('yo:' + nombre + (process.env.TRAZA ? '[' + ops.flatMap(o => o.ops || [o]).map(o => o.k + ' ' + ET.texto(o.p)).join(' | ') + ']' : ''));
      await p.waitForTimeout([0, 0, 800, 2700][rnd(4)]);
    }
    if (process.env.TRAZA) console.log('## ' + tr[tr.length - 1]);
  }
  await ss(p, '__sordo', null);
  if (rnd(2)) { tr.push('fin-señal'); await senal(p, true); } else { tr.push('fin-recarga'); await ss(p, '__red', ''); await abrir(p); }
  await quieto(p);
  const n = await leerNube(p), v = await leerS(p);
  const revisar = (st, donde) => ET.comparar(sinDerivadas(verdad), sinDerivadas(st), inicio).map(d => Object.assign(d, { donde }));
  let difs = revisar(n, 'nube').concat(revisar(v, 'pantalla'));
  difs = difs.filter(d => !(d.ruta.startsWith('control/saldo'))  || !difs.some(x => x !== d && /balance/.test(x.ruta)));
  // Conocidas acá: T7 (día de comidas vaciado en un equipo y tocado en el otro).
  // Si no quedó ningún día, la diferencia sale en la raíz del registro: vale solo si todos los días que faltan son de esos.
  const T7 = d => (d.ruta.startsWith('comidas/registro') && [...vaciados].some(f => d.ruta.includes(f)))
    || (d.ruta === 'comidas/registro' && d.tipo === 'falta' && !!d.esp && Object.keys(d.esp).every(f => vaciados.has(f)));
  const edicionGana = d => d.tipo === 'sobra' && editoTrasBorrado.has((d.ruta.match(/\/#([^/]+)$/) || [])[1]);
  const conocidas = difs.filter(T7);
  const cantidad = d => { const t = d.ruta.endsWith('/cant') && tildes.get(d.ruta.slice(0, -5)); return !!t && d.tipo === 'distinto' && d.esp === null && typeof d.hay === 'number' && ((t.pc === null && t.yo === d.hay) || (t.yo === null && t.pc === d.hay)); };
  // Los dos cargaron la misma comida sin verse, con cantidades distintas: queda una de las dos, la misma en la nube y en la pantalla.
  const empate = d => { const t = d.ruta.endsWith('/cant') && tildes.get(d.ruta.slice(0, -5)); return !!t && d.tipo === 'distinto' && typeof t.pc === 'number' && typeof t.yo === 'number' && [t.pc, t.yo].includes(d.esp) && [t.pc, t.yo].includes(d.hay) && difs.filter(x => x.ruta === d.ruta && x.hay === d.hay).length === 2; };
  // La tarea de hoy o de mañana que la app crea sola de una repetición cargada en el otro equipo: está bien si la regla existe, cae ese día y no se salteó.
  const deLaRepeticion = d => { const m = d.tipo === 'sobra' && d.ruta.match(/^goals\/(\d{4}-\d\d-\d\d)\/#rep:(.+):\1$/), r = m && (verdad.goalRepeats || []).find(x => x.id === m[2]);
    return !!r && (r.byDays || []).includes(new Date(m[1] + 'T12:00:00').getDay()) && m[1] >= (r.startDate || '') && !(r.skips || []).includes(m[1]); };
  // La PC simulada escribe la compra o el fondo directo en la nube, sin el gasto del mes ni el «no cumplido» que la app anota sola al abrirse.
  // La verdad se recalcula con las funciones de la app sobre las compras y fondos que tienen que quedar: vale solo si lo que hay es
  // exactamente eso (el gasto del mes = lo que dice la compra). Cualquier otro monto, o el gasto de una compra borrada, sigue siendo falla.
  const sola = await p.evaluate(v => {
    v.transactions = (v.transactions || []).filter(t => !String(t.id).startsWith('cc:'));
    Object.values(v.purchaseFundLog || {}).forEach(meses => Object.keys(meses).forEach(m => { const r = meses[m]; if (r && r.met === false && !r.credited && !r.txnId && !r.manual) delete meses[m]; }));
    return JSON.parse(JSON.stringify(autoRehacer(v)));
  }, ET.clon(verdad));
  const difsSola = [[n, 'nube'], [v, 'pantalla']].flatMap(([st, donde]) => ET.comparar(sinDerivadas(sola), sinDerivadas(st), inicio).map(d => Object.assign(d, { donde })));
  const dentro = (a, b) => a === b || a.startsWith(b + '/');
  // El monto se controla además sin funciones de la app: las compras de esta prueba son en un pago, así que el gasto vale lo mismo que la compra.
  const montoDeLaCompra = d => { const m = d.ruta.match(/^transactions\/#cc:([^:/]+):/); if (!m) return true;
    const c = (verdad.cardCharges || []).find(x => x.id === m[1]); return !!c && c.amount === (d.tipo === 'sobra' ? d.hay && d.hay.amount : d.hay); };
  const anotaSola = d => (d.tipo === 'sobra' ? /^(transactions\/#cc:[^/]+|purchaseFundLog\/.+)$/ : d.tipo === 'distinto' ? /^transactions\/#cc:[^/]+\/amount$/ : /^$/).test(d.ruta) && montoDeLaCompra(d)
    && !difsSola.some(x => x.donde === d.donde && (dentro(x.ruta, d.ruta) || dentro(d.ruta, x.ruta)));
  const nuevas = difs.filter(d => !conocidas.includes(d) && !cantidad(d) && !empate(d) && !edicionGana(d) && !deLaRepeticion(d) && !anotaSola(d));
  console.log(`[B${semilla}] ${nuevas.length ? 'MAL' : 'OK'} · conocidas(T7) ${conocidas.length} · acciones ${JSON.stringify(usadas)} · errores de consola ${consoleErrors.length}\n  ${tr.join(' ')}`);
  nuevas.slice(0, 12).forEach(d => console.log(`[B${semilla}] NUEVA ${d.donde}: ${JSON.stringify(d).slice(0, 300)}`));
  if (consoleErrors.length) console.log(`[B${semilla}] consola: ${consoleErrors.slice(0, 3).join(' | ').slice(0, 500)}`);
  expect(nuevas.map(d => d.donde + ' ' + d.tipo + ' ' + d.ruta), 'SEMB=' + semilla).toEqual([]);
});
