'use strict';
// ════════════════════════════════════════════════════════════════════════
// FOCO — sub-pestaña "Foco" dentro de la ventana de Principios (puntos 1, 3 y 4 del "Seguimiento de Foco" de specs/principios-y-revisiones.md).
//   1. Cierre nocturno en 4 pasos (Tu día · Aprendí · Mañana · Cerrar): resumen automático del día, qué repetir / no repetir,
//      hasta 3 DEBO de mañana (se crean como metas de mañana con debo:true) y atención/energía 1-5 + texto libre en `nota`. Un registro por día.
//   3. Tiempo de pantalla semanal: horas totales de la semana, una por semana (clave = lunes en fecha local).
//   4. Cruce: energía/atención contra sueño y entrenamiento; solo con datos suficientes.
//   2. Chequeos durante el día: aviso push (kind 'foco' en deadlines.js) que abre esta sub-pestaña con el chequeo listo
//      (destino '#foco-chequeo'); un toque en categoría + energía 1-5; horas configurables; reparto de los últimos 7 días.
//
// Estado (clave nueva de primer nivel S.foco; el guardado serializa todo S, sin tocar la lógica de sync):
//   S.foco = { dias: { 'YYYY-MM-DD': { atencion, energia, nota, repetir:[texto], noRepetir:[texto], debo:[{texto,hora,goalId}], pregunta, respuesta } },
//              pantalla: { 'YYYY-MM-DD(lunes)': horas },
//              chequeos: [ { fecha:'YYYY-MM-DD', hora:'HH:MM' (hora local de respuesta), categoria, energia } ],
//              config: { horas: ['11:00','15:00','19:00'] } }
// Fuentes del cruce (solo lectura, no se agrega tracking nuevo):
//   sueño        → S.sleepLog['YYYY-MM-DD'].hours        (app.js, tracker de sueño)
//   entrenamiento→ S.workoutLog['YYYY-MM-DD'][ejercicio]  (rutinas.js; día con al menos una serie cargada)
// Las funciones puras (sin DOM) están arriba y se exportan para Node al final del archivo.
// ════════════════════════════════════════════════════════════════════════

const FO_MIN_DIAS = 10;     // mínimo de días con registro para mostrar cualquier cruce
const FO_MIN_GRUPO = 3;     // mínimo de días en cada grupo comparado
const FO_HORAS_BUEN_SUENO = 7;
const FO_MIN_CHEQUEOS = 5;  // mínimo de chequeos en 7 días para mostrar el reparto
const FO_CATEGORIAS = [['estudio', 'Estudio'], ['gym', 'Gym'], ['trabajo', 'Trabajo'], ['pantalla', 'Pantalla/distracción'], ['social', 'Social'], ['descanso', 'Descanso'], ['otro', 'Otro']];
const FO_DEBO_MAX = 3;      // «Mañana DEBO»: hasta 3 cosas que van sí o sí
const FO_PREGUNTAS = ['¿Qué te sacó del foco hoy, y lo viste venir?', '¿Qué hiciste hoy que hace un año no hacías?', '¿Qué cambiarías si mañana fuera igual a hoy?', '¿A quién le debés una respuesta?', '¿Qué te dio energía hoy?'];
const FO_DESTINO = '#foco-chequeo';   // mismo valor que FOCO_URL de deadlines.js

// ── Funciones puras ────────────────────────────────────────────────────────
function foFecha(d) {   // 'YYYY-MM-DD' en hora LOCAL (nunca toISOString)
  const p = n => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}
function foParse(ds) { const [y, m, d] = String(ds).split('-').map(Number); return new Date(y, m - 1, d); }
function foLunes(ds) {   // lunes de la semana de ds (lunes a domingo), en fecha local
  const d = foParse(ds), dow = (d.getDay() + 6) % 7;   // lunes = 0 … domingo = 6
  d.setDate(d.getDate() - dow);
  return foFecha(d);
}
function foSumarDias(ds, n) { const d = foParse(ds); d.setDate(d.getDate() + n); return foFecha(d); }

function foNum15(v) { const n = Math.round(Number(v)); return (n >= 1 && n <= 5) ? n : null; }

// Un registro por día: reabrir el mismo día reemplaza los campos que se guardan (no duplica ni pisa los demás). Devuelve el registro guardado o null si es inválido.
// extra (opcional) = { repetir:[], noRepetir:[], debo:[{texto,hora,goalId}], pregunta, respuesta }; sin respuesta no se guarda la pregunta.
function foGuardarDia(foco, ds, atencion, energia, nota, extra) {
  const a = foNum15(atencion), e = foNum15(energia);
  if (a == null || e == null) return null;
  if (!foco.dias || typeof foco.dias !== 'object') foco.dias = {};
  const prev = foco.dias[ds] && typeof foco.dias[ds] === 'object' ? foco.dias[ds] : {};
  const r = Object.assign({}, prev, { atencion: a, energia: e, nota: String(nota || '').trim().slice(0, 600), cerradoEn: Date.now() });
  if (extra) {
    r.repetir = foLimpiarLista(extra.repetir); r.noRepetir = foLimpiarLista(extra.noRepetir);
    r.debo = (Array.isArray(extra.debo) ? extra.debo : []).filter(x => x && String(x.texto || '').trim()).slice(0, FO_DEBO_MAX)
      .map(x => ({ texto: String(x.texto).trim().slice(0, 90), hora: foHoraValida(x.hora) || '', goalId: x.goalId || '' }));
    const resp = String(extra.respuesta || '').trim().slice(0, 200);
    if (resp) { r.pregunta = String(extra.pregunta || '').trim().slice(0, 200); r.respuesta = resp; } else { delete r.pregunta; delete r.respuesta; }
  }
  foco.dias[ds] = r;
  return r;
}

// Horas de pantalla de una semana (clave = lunes). null/'' borra. Devuelve las horas guardadas o null.
function foGuardarPantalla(foco, ds, horas) {
  if (!foco.pantalla || typeof foco.pantalla !== 'object') foco.pantalla = {};
  const k = foLunes(ds);
  const raw = String(horas == null ? '' : horas).replace(',', '.').trim();
  if (raw === '') { delete foco.pantalla[k]; return null; }
  const h = Number(raw);
  if (!isFinite(h) || h < 0 || h > 168) return null;
  foco.pantalla[k] = Math.round(h * 10) / 10;
  return foco.pantalla[k];
}

function foPromedio(arr) {
  const v = arr.filter(x => typeof x === 'number' && isFinite(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}
function foFmt(n) { return n == null ? '–' : (Math.round(n * 10) / 10).toFixed(1).replace('.', ','); }

// Días con registro completo (atención y energía válidas), ordenados.
function foDiasValidos(foco) {
  const d = (foco && foco.dias) || {};
  return Object.keys(d).filter(k => foNum15(d[k] && d[k].energia) != null && foNum15(d[k] && d[k].atencion) != null).sort();
}

// Compara dos grupos de días. clasif(ds) → 'a' | 'b' | null (null = no hay dato de ese día).
// Estados: 'faltan' (menos de minDias con registro) · 'sin_datos' (ningún día clasificable) · 'ok'.
// Cada grupo trae ok=true solo si tiene al menos minGrupo días; la comparación solo vale si ambos ok.
function foCruceGrupos(foco, clasif, minDias, minGrupo) {
  minDias = minDias || FO_MIN_DIAS; minGrupo = minGrupo || FO_MIN_GRUPO;
  const dias = foDiasValidos(foco), n = dias.length;
  if (n < minDias) return { estado: 'faltan', n, minDias };
  const g = { a: [], b: [] };
  dias.forEach(ds => { const c = clasif(ds); if (c === 'a' || c === 'b') g[c].push(ds); });
  if (!g.a.length && !g.b.length) return { estado: 'sin_datos', n };
  const nc = g.a.length + g.b.length;   // el mínimo vale sobre los días efectivamente comparados en este cruce
  if (nc < minDias) return { estado: 'faltan', n: nc, minDias };
  const mk = arr => ({ n: arr.length, ok: arr.length >= minGrupo,
    energia: foPromedio(arr.map(ds => foco.dias[ds].energia)), atencion: foPromedio(arr.map(ds => foco.dias[ds].atencion)) });
  const a = mk(g.a), b = mk(g.b);
  return { estado: 'ok', n, a, b, comparable: a.ok && b.ok };
}

// Clasificadores a partir del estado de los otros módulos (solo lectura). ctx = { sleepLog, workoutLog }.
function foClasifSueno(ctx) {
  return ds => { const h = ctx.sleepLog && ctx.sleepLog[ds] && ctx.sleepLog[ds].hours; return typeof h === 'number' && h > 0 ? (h >= FO_HORAS_BUEN_SUENO ? 'a' : 'b') : null; };
}
function foEntrenoDelDia(workoutLog, ds) {
  const w = workoutLog && workoutLog[ds];
  const lleno = v => v != null && String(v).trim() !== '';
  return !!w && Object.keys(w).some(ex => Array.isArray(w[ex]) && w[ex].some(x => x && (lleno(x.reps) || lleno(x.weight))));
}
function foClasifEntreno(ctx, haySeries) {   // sin ninguna serie cargada en los días registrados no se puede distinguir "no entrené" de "no cargué"
  return haySeries ? (ds => foEntrenoDelDia(ctx.workoutLog, ds) ? 'a' : 'b') : (() => null);
}

// Arma los cruces con su texto. Cada item: { clave, titulo, estado, texto, detalle? }.
function foArmarCruces(foco, ctx) {
  const dias = foDiasValidos(foco);
  const haySeries = dias.some(ds => foEntrenoDelDia(ctx.workoutLog, ds));
  const defs = [
    { clave: 'sueno', titulo: 'Sueño', nombre: 'sueño', clasif: foClasifSueno(ctx),
      a: 'dormiste ' + FO_HORAS_BUEN_SUENO + ' horas o más', b: 'dormiste menos de ' + FO_HORAS_BUEN_SUENO + ' horas' },
    { clave: 'entreno', titulo: 'Entrenamiento', nombre: 'entrenamiento', clasif: foClasifEntreno(ctx, haySeries),
      a: 'cargaste rutina de gym', b: 'no cargaste rutina de gym' },
  ];
  return defs.map(d => {
    const r = foCruceGrupos(foco, d.clasif);
    const it = { clave: d.clave, titulo: d.titulo, estado: r.estado, texto: '', r, clasif: d.clasif, a: d.a, b: d.b };
    if (r.estado === 'faltan') it.texto = 'Faltan datos: llevás ' + r.n + ' de ' + r.minDias + ' días';
    else if (r.estado === 'sin_datos') it.texto = 'Sin datos de ' + d.nombre;
    else if (!r.comparable) it.texto = 'Faltan datos de ' + d.nombre + ': hace falta al menos ' + FO_MIN_GRUPO + ' días en cada grupo (' + r.a.n + ' y ' + r.b.n + ' por ahora)';
    else {
      it.comparable = true;
      it.texto = 'Los días que ' + d.a + ', tu energía promedio fue ' + foFmt(r.a.energia) + ' y tu atención ' + foFmt(r.a.atencion) + ' (' + r.a.n + ' días). '
        + 'Los días que ' + d.b + ', tu energía promedio fue ' + foFmt(r.b.energia) + ' y tu atención ' + foFmt(r.b.atencion) + ' (' + r.b.n + ' días).';
    }
    return it;
  });
}

// Energía promedio por hora del día a partir de S.foco.chequeos (forma esperada: { fecha, hora:'HH:MM', energia }).
// Solo cuentan las horas con al menos minGrupo chequeos. Devuelve [] si no hay chequeos (la UI entonces no muestra la parte).
function foFranjas(chequeos, minGrupo) {
  minGrupo = minGrupo || FO_MIN_GRUPO;
  const por = {};
  (Array.isArray(chequeos) ? chequeos : []).forEach(c => {
    const e = foNum15(c && c.energia), m = /^(\d{1,2}):/.exec(String((c && c.hora) || ''));
    if (e == null || !m) return;
    const h = Number(m[1]); if (h > 23) return;
    (por[h] = por[h] || []).push(e);
  });
  return Object.keys(por).map(Number).sort((x, y) => x - y).filter(h => por[h].length >= minGrupo)
    .map(h => ({ hora: h, n: por[h].length, energia: foPromedio(por[h]) }));
}

// Chequeos del día. Devuelve el chequeo guardado o null si algo es inválido.
function foGuardarChequeo(foco, fecha, hora, categoria, energia) {
  const e = foNum15(energia), cat = FO_CATEGORIAS.some(c => c[0] === categoria);
  if (e == null || !cat || !/^\d{4}-\d{2}-\d{2}$/.test(fecha) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) return null;
  if (!Array.isArray(foco.chequeos)) foco.chequeos = [];
  const c = { fecha, hora, categoria, energia: e };
  foco.chequeos.push(c);
  return c;
}
// Horas de aviso: solo 'HH:MM' válidas, sin duplicados, ordenadas (misma regla que deadlines.js).
function foNormalizarHoras(arr) {
  return Array.from(new Set((Array.isArray(arr) ? arr : []).filter(h => typeof h === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(h)))).sort();
}
// Reparto por categoría de los chequeos de los últimos 'dias' días (incluye hoy). suficiente=false → "faltan datos".
function foReparto(chequeos, hoy, dias) {
  const desde = foSumarDias(hoy, -((dias || 7) - 1));
  const lista = (Array.isArray(chequeos) ? chequeos : []).filter(c => c && c.fecha >= desde && c.fecha <= hoy && FO_CATEGORIAS.some(k => k[0] === c.categoria));
  const n = lista.length;
  const filas = FO_CATEGORIAS.map(([id, nombre]) => { const k = lista.filter(c => c.categoria === id).length; return { id, nombre, n: k, pct: n ? Math.round(k * 100 / n) : 0 }; })
    .filter(f => f.n > 0).sort((a, b) => b.n - a.n);
  return { n, filas, suficiente: n >= FO_MIN_CHEQUEOS };
}

// ── Cierre del día: funciones puras ────────────────────────────────────────
function foNorm(t) { return String(t == null ? '' : t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim(); }
// Lista de textos limpia: sin vacíos, sin repetidos (ignora mayúsculas y tildes), con largo máximo.
function foLimpiarLista(v, max) {
  const vistos = new Set(), out = [];
  (Array.isArray(v) ? v : []).forEach(x => {
    const t = String(x == null ? '' : x).replace(/\s+/g, ' ').trim().slice(0, max || 120), k = foNorm(t);
    if (t && !vistos.has(k)) { vistos.add(k); out.push(t); }
  });
  return out.slice(0, 20);
}
// 'HH:MM' válida ('8:00' → '08:00') o '' si no hay hora; null si está mal escrita.
function foHoraValida(h) {
  const s = String(h == null ? '' : h).trim(); if (!s) return '';
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(s);
  return m ? m[1].padStart(2, '0') + ':' + m[2] : null;
}
const _foPal = t => (typeof rgPalabras === 'function' ? rgPalabras(t) : foNorm(t).split(/[^a-z0-9ñ]+/).filter(w => w.length >= 4));
// Dos textos se parecen si comparten al menos 2 palabras clave (o 1 si alguno tiene una sola). Raíz de 5 letras: «video» = «videos».
function foParecido(a, b) {
  const st = t => Array.from(new Set(_foPal(t).map(w => w.slice(0, 5))));
  const pa = st(a), pb = st(b);
  if (!pa.length || !pb.length) return foNorm(a) !== '' && foNorm(a) === foNorm(b);
  return pa.filter(w => pb.includes(w)).length >= Math.min(2, pa.length, pb.length);
}
// «Ya te pasó»: días anteriores con un «no repetir» parecido (S.foco.dias[].noRepetir) y aprendizajes de Registros parecidos (con lo que te habías propuesto).
// → null si no hay nada, o { fechas:['YYYY-MM-DD'] (las últimas 3, de la más vieja a la más nueva), propuesta }.
function foYaTePaso(foco, aprendizajes, ds, texto) {
  const fechas = new Set(); let propuesta = '';
  Object.keys((foco && foco.dias) || {}).sort().forEach(k => {
    if (k >= ds) return;
    const r = foco.dias[k]; if (!r) return;
    if ((Array.isArray(r.noRepetir) ? r.noRepetir : []).some(x => foParecido(texto, x))) fechas.add(k);
  });
  const lista = typeof rgBuscarAprendizajes === 'function' ? rgBuscarAprendizajes(aprendizajes, { texto }, []) : (Array.isArray(aprendizajes) ? aprendizajes : []);
  lista.filter(a => a && String(a.queHago || '').trim() && String(a.fecha || '').slice(0, 10) < ds && foParecido(texto, a.contexto || a.queHago)).forEach(a => {
    fechas.add(String(a.fecha).slice(0, 10));
    if (!propuesta) propuesta = String(a.queHago).replace(/\s+/g, ' ').trim();
  });
  return fechas.size ? { fechas: Array.from(fechas).sort().slice(-3), propuesta } : null;
}
// Días seguidos (hasta ds, que cuenta como el primero) en que el mismo «repetir» (texto igual, sin mayúsculas ni tildes) quedó anotado.
function foRacha(foco, ds, texto) {
  const k = foNorm(texto); if (!k) return 0;
  let n = 1, d = foSumarDias(ds, -1);
  while (n < 400) {
    const r = foco && foco.dias && foco.dias[d];
    if (!r || !(Array.isArray(r.repetir) ? r.repetir : []).some(x => foNorm(x) === k)) break;
    n++; d = foSumarDias(d, -1);
  }
  return n;
}
// Registros del día → columnas de energía y marcas 👍/👎. `entradas` = rgEntradas(...) (de la más nueva a la más vieja).
// cols: una por respuesta del chequeo principal con energía (y por aviso sin responder, como hueco), de la más vieja a la más nueva.
// marcas: cada 👍/👎 con su texto (actividad o pensamiento) de CUALQUIER registro respondido ese día.
function foMarcasDelDia(entradas, nombreCat) {
  const nom = typeof nombreCat === 'function' ? nombreCat : (x => x);
  const lista = (Array.isArray(entradas) ? entradas : []).slice().reverse(), cols = [], marcas = [];
  let respondidos = 0, conMarca = 0;
  lista.forEach(e => {
    if (!e) return;
    if (e.tipo === 'sin_respuesta' && (e.principal || e.registroId === 'reg_principal')) { cols.push({ hora: e.hora, energia: 0, sin: true }); return; }
    if (e.tipo !== 'respuesta') return;
    const cat = e.categoria ? nom(e.categoria) : '';
    if (e.principal && foNum15(e.energia) != null) cols.push({ hora: e.hora, energia: foNum15(e.energia), cat, v: e.valAct || e.valPen || 0, actividad: e.actividad || '', pensamiento: e.pensamiento || '', vAct: e.valAct || 0, vPen: e.valPen || 0 });
    respondidos++;
    let tuvo = false;
    if (e.valAct) { tuvo = true; marcas.push({ v: e.valAct, hora: e.hora, cat, sobre: 'actividad', texto: String(e.actividad || cat || '').trim() }); }
    if (e.valPen) { tuvo = true; marcas.push({ v: e.valPen, hora: e.hora, cat: 'En qué pensabas', sobre: 'pensamiento', texto: String(e.pensamiento || '').trim() }); }
    if (tuvo) conMarca++;
  });
  return { cols, marcas, respondidos, conMarca };
}
// Agenda de un día (mañana) a partir de deadlines.js: clases, finales, vencimientos, recordatorios y actividades con hora; más el próximo final.
// → [{ h:'09:00'|'Vence'|'Llega'|'Todo el día'|'En 6 días', t:'texto', o:orden }]
function foAgendaDelDia(state, fecha, ahoraMs) {
  const D = (typeof CMDeadlines !== 'undefined') ? CMDeadlines : (typeof require === 'function' ? require('./deadlines.js') : null);
  const out = [];
  if (D) {
    const KINDS = ['cursada', 'final', 'tarjeta', 'proy', 'rec', 'actividad', 'pedido'];
    D.collect(state || {}, { now: ahoraMs || Date.now() }).filter(it => it.date === fecha && KINDS.includes(it.kind)).forEach(it => {
      const conHora = !it.allDay && /^\d{2}:\d{2}/.test(it.time || '');
      let t = it.title;
      if (it.kind === 'cursada') t = it.kindLabel + ' de ' + it.title + (it.sub ? ' · ' + it.sub : '');
      else if (it.kind === 'final') t = 'Final de ' + it.title + (it.sub ? ' · ' + it.sub : '');
      else if (it.sub) t = it.title + ' · ' + it.sub;
      out.push({ h: conHora ? it.time.slice(0, 5) : (it.kind === 'pedido' ? 'Llega' : it.kind === 'final' ? 'Final' : (it.kind === 'tarjeta' || it.kind === 'proy' || it.kind === 'rec') ? 'Vence' : 'Todo el día'), t, o: conHora ? it.time.slice(0, 5) : '99:' + it.kind });
    });
  }
  const mas = ((state && state.sgc && state.sgc.finales) || []).filter(f => f && !f.done && /^\d{4}-\d{2}-\d{2}$/.test(f.fecha || '') && f.fecha > fecha).sort((a, b) => a.fecha.localeCompare(b.fecha))[0];
  if (mas) {
    const dias = Math.round((foParse(mas.fecha) - foParse(fecha)) / 86400000);
    if (dias <= 60) out.push({ h: 'En ' + dias + (dias === 1 ? ' día' : ' días'), t: 'Final de ' + (mas.materia || 'materia') + (mas.tipo ? ' · ' + mas.tipo : ''), o: '99:~' });
  }
  return out.sort((a, b) => a.o.localeCompare(b.o));
}
// DEBO → metas de mañana. nuevos = [{texto,hora,goalId}], previos = los del cierre anterior del mismo día (para sacar los que ya no están).
// No duplica: reusa la meta por goalId o, si no, una de mañana con el mismo texto. Devuelve los DEBO con su goalId.
// borrada(id) = este equipo anotó la baja de esa meta (libro _bajasManuales). Sin esa prueba no se la da por borrada.
function foSincronizarDebo(state, manana, nuevos, previos, nuevoId, borrada) {
  if (!state.goals || typeof state.goals !== 'object') state.goals = {};
  const metas = state.goals[manana] = Array.isArray(state.goals[manana]) ? state.goals[manana] : [];
  const quedan = new Set(nuevos.map(x => x.goalId).filter(Boolean));
  (previos || []).forEach(p => {
    if (!p || !p.goalId || quedan.has(p.goalId)) return;
    const i = metas.findIndex(g => g && g.id === p.goalId && g.debo && !g.done);
    if (i < 0) return;
    if (metas[i].deboAdoptada) { delete metas[i].debo; delete metas[i].deboAdoptada; } else metas.splice(i, 1);   // una meta que ya existía antes del DEBO se conserva
  });
  const usadas = new Set();   // dos renglones con el mismo goalId (cada equipo lo cambió distinto): el segundo no pisa al primero
  const existe = id => Object.values(state.goals).some(l => Array.isArray(l) && l.some(m => m && m.id === id));
  return nuevos.map(x => {
    let g = x.goalId && !usadas.has(x.goalId) ? metas.find(m => m && m.id === x.goalId) : null;
    if (!g && x.goalId && !usadas.has(x.goalId)) {   // debo-movida-en-tareas: pasada a otro día es la misma tarea, se queda donde está
      const m = Object.values(state.goals).flatMap(l => Array.isArray(l) ? l : []).find(m => m && m.id === x.goalId);
      // con dos renglones sobre la misma meta, la toma el que dice lo mismo que ella
      if (m && (x.texto === m.text || !nuevos.some(y => y.goalId === x.goalId && y.texto === m.text))) g = m;
    }
    if (g) usadas.add(g.id);
    const nueva = !g;
    let adoptada = false, texto = x.texto, hora = x.hora || '';
    if (g) {   // debo-renombrada-en-tareas: el nombre cambió fuera del cierre y este renglón no se tocó acá → manda el de la meta
      const antes = (previos || []).filter(p => p && p.goalId === g.id), textos = antes.map(p => String(p.texto).trim()), horas = antes.map(p => p.hora || '');
      if (g.text && textos.includes(x.texto) && !textos.includes(g.text)) texto = g.text;
      if (horas.includes(hora) && !horas.includes(g.time || '')) hora = g.time || '';   // debo-hora-de-tareas: lo mismo con la hora
    } else if (borrada && x.goalId && !existe(x.goalId) && borrada(x.goalId)
      && (previos || []).some(p => p && p.goalId === x.goalId && String(p.texto).trim() === x.texto && (p.hora || '') === hora)) {
      // debo-borrada-en-tareas: se borró en Tareas y el renglón no se tocó acá → no vuelve (salvo que otra DEBO de mañana diga lo mismo)
      g = metas.find(m => m && m.debo && !m.repId && foNorm(m.text) === foNorm(x.texto));
      if (!g) return { texto: x.texto, hora, goalId: '', borrada: true };
    }
    if (!g) { g = metas.find(m => m && !m.repId && foNorm(m.text) === foNorm(x.texto)); adoptada = !!g && !g.debo; }
    if (!g) { g = { id: nuevoId(), text: x.texto, done: false, priority: 'high', q: 'ui', time: null }; metas.push(g); }
    if (!nueva || !adoptada) g.text = texto;
    if (adoptada) g.deboAdoptada = true;
    g.debo = true;
    if (hora || !nueva) g.time = hora || null;
    return { texto, hora, goalId: g.id };
  });
}
// debo-una-por-cierre: el cierre hecho en los dos equipos sin verse crea la misma DEBO dos veces. Al combinar (_mergeStatesIn) queda una:
// la de la nube. La otra todavía no la tiene ningún otro equipo, así que no puede volver con un cambio de allá ni por la red de bajas.
// Solo metas nuevas creadas por el cierre del mismo día en cada equipo, que siguen en el mismo día y con el mismo texto. Van de a pares:
// dos iguales anotadas en un solo equipo siguen siendo dos. Cambia `out` recién al final: si algo falla, queda como estaba.
function foUnirDebo(base, local, cloud, out) {
  const dias = s => (s && s.foco && s.foco.dias) || {};
  const metas = s => new Map(Object.keys((s && s.goals) || {}).flatMap(f => (Array.isArray(s.goals[f]) ? s.goals[f] : []).filter(Boolean).map(g => [g.id, { f, g }])));
  if (!out.goals || !Object.keys(base).length) return;   // sin versión en común no se sabe cuáles son nuevas
  const mB = metas(base), mL = metas(local), mC = metas(cloud), hoy = metas(out), par = new Map();   // par: la propia → la que queda (la de la nube)
  const suyas = (s, dia) => [...new Set(((dias(s)[dia] || {}).debo || []).map(x => x && x.goalId))]
    .filter(id => hoy.has(id) && !mB.has(id) && !hoy.get(id).g.deboAdoptada && !hoy.get(id).g.archived);
  Object.keys(dias(local)).forEach(dia => {
    const nube = suyas(cloud, dia), libres = nube.filter(id => !mL.has(id));
    suyas(local, dia).forEach(id => {
      if (nube.includes(id)) { if (!_eq(mL.get(id), mC.get(id))) par.set(id, id); return; }   // ya unida en una combinación anterior: no se pierde lo que se juntó
      if (mC.has(id)) return;
      const a = hoy.get(id), i = libres.findIndex(n => hoy.get(n).f === a.f && foNorm(hoy.get(n).g.text) === foNorm(a.g.text));
      if (i >= 0) par.set(id, libres.splice(i, 1)[0]);
    });
  });
  if (!par.size) return;
  const propia = new Map([...par].map(([a, b]) => [b, a])), goals = Object.assign({}, out.goals), nuevos = Object.assign({}, dias(out));
  new Set([...par.keys()].map(id => hoy.get(id).f)).forEach(f => {
    goals[f] = goals[f].filter(g => !g || !par.has(g.id) || propia.has(g.id)).map(g => {
      if (!g || !propia.has(g.id)) return g;
      // Contra la meta recién creada por el cierre: hecha si alguna lo está; hora, prioridad y lo demás, lo que se haya puesto en cualquiera.
      const creada = { id: g.id, text: g.text, done: false, priority: 'high', q: 'ui', time: null, debo: true };
      return _merge3(creada, Object.assign({}, mL.get(propia.get(g.id)).g, { id: g.id, text: g.text }), g);
    });
  });
  Object.keys(nuevos).forEach(dia => {
    const l = nuevos[dia] && nuevos[dia].debo;
    if (!Array.isArray(l) || !l.some(x => x && par.has(x.goalId))) return;
    const r = [];   // un renglón por meta unida, con la hora de cualquiera de los dos
    l.forEach(x => {
      const id = x && (par.get(x.goalId) || x.goalId), i = propia.has(id) ? r.findIndex(y => y && y.goalId === id) : -1;
      if (i < 0) r.push(x && id !== x.goalId ? Object.assign({}, x, { goalId: id }) : x);
      else if (!r[i].hora && x.hora) r[i] = Object.assign({}, r[i], { hora: x.hora });
    });
    nuevos[dia] = Object.assign({}, nuevos[dia], { debo: r });
  });
  out.goals = goals;
  out.foco = Object.assign({}, out.foco, { dias: nuevos });
}

// ── Datos ──────────────────────────────────────────────────────────────────
function _foData() {
  if (typeof S === 'undefined') return { dias: {}, pantalla: {}, chequeos: [], config: { horas: ['11:00', '15:00', '19:00'] } };
  let d = S.foco;
  if (!d || typeof d !== 'object' || Array.isArray(d)) d = S.foco = {};
  if (!d.dias || typeof d.dias !== 'object' || Array.isArray(d.dias)) d.dias = {};
  if (!d.pantalla || typeof d.pantalla !== 'object' || Array.isArray(d.pantalla)) d.pantalla = {};
  if (!Array.isArray(d.chequeos)) d.chequeos = [];
  if (!d.config || typeof d.config !== 'object') d.config = {};
  if (!Array.isArray(d.config.horas)) d.config.horas = ['11:00', '15:00', '19:00'];
  return d;
}
function _foCtx() {
  return {
    sleepLog: (typeof S !== 'undefined' && S.sleepLog) || {},
    workoutLog: (typeof S !== 'undefined' && S.workoutLog) || {},
  };
}
// Chequeos para los cruces: los propios de Foco + las respuestas del registro principal (registros.js), que lo reemplazó como chequeo del día.
function _foChequeosTodos(d) {
  const resp = (typeof S !== 'undefined' && Array.isArray(S.registroRespuestas)) ? S.registroRespuestas : [];
  const extra = resp.filter(r => r && r.registroId === 'reg_principal' && (r.categoria || r.energia)).map(r => {
    const cuando = r.slot || ((r.fecha || '') + 'T' + (r.hora || '00:00'));
    return { fecha: cuando.slice(0, 10), hora: cuando.slice(11, 16), categoria: r.categoria || '', energia: r.energia || null };
  });
  return d.chequeos.concat(extra);
}
function _foPrincipal() { return (typeof S !== 'undefined' && Array.isArray(S.registros)) ? S.registros.find(r => r && r.principal) : null; }
function _foSave() { if (typeof saveState === 'function') saveState(); }
function _foToast(m) { if (typeof showToast === 'function') showToast(m); }
const _foEsc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ── UI ─────────────────────────────────────────────────────────────────────
let _foDraft = null;   // borrador del cierre del día abierto (ver _foDraftHoy)
let _foChOpen = false;            // chequeo abierto (desde el aviso o desde "Anotar ahora")
let _foCh = { categoria: null };  // categoría elegida, a la espera de la energía
let _foNueva = '';                // foco-hora-nueva-sin-perder: lo escrito en «Agregar hora», para que sobreviva a los redibujos
let _foPendiente = false;         // destino '#foco-chequeo' recibido antes de que la app termine de arrancar

// El día del cierre cambia a las 04:00 (las 00:00 es la hora de dormir): antes de las 04:00 cuenta como el día anterior.
function foHoyCierre(ahora) { return foFecha(new Date((ahora == null ? Date.now() : ahora) - 4 * 3600e3)); }
function _foHoy() { return foHoyCierre(); }
// Borrador del cierre del día abierto (en memoria; lo tipeado no se pierde al cerrar la ventana a mitad).
function _foPregIdx(ds, pregunta) {
  const i = FO_PREGUNTAS.indexOf(pregunta);
  if (i >= 0) return i;
  let h = 0; for (const c of ds) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % FO_PREGUNTAS.length;
}
// Lo que el formulario toma del cierre guardado de ese día (o vacío). vacio = los valores de un formulario sin cierre.
function _foCampos(ds, vacio) {
  const r = (!vacio && _foData().dias[ds]) || {};
  const deb = (Array.isArray(r.debo) ? r.debo : []).filter((x, i, l) => !x || !x.goalId || l.findIndex(y => y && y.goalId === x.goalId && foNorm(y.texto) === foNorm(x.texto)) === i)   // misma meta y texto con distinta hora: un renglón
    .slice(0, FO_DEBO_MAX).map(x => ({ texto: String((x && x.texto) || ''), hora: String((x && x.hora) || ''), goalId: (x && x.goalId) || '' }));
  return { atencion: foNum15(r.atencion), energia: foNum15(r.energia), notaTmp: r.nota || '',
    repetir: foLimpiarLista(r.repetir), noRepetir: foLimpiarLista(r.noRepetir), debo: _foTresDebo(deb),
    pi: _foPregIdx(ds, r.pregunta), respuesta: r.respuesta || '' };
}
function _foTresDebo(l) { while (l.length < FO_DEBO_MAX) l.push({ texto: '', hora: '', goalId: '' }); return l; }
function _foDraftHoy() {
  const hoy = _foHoy();
  if (!_foDraft || _foDraft.ds !== hoy) {
    // base = lo guardado que el borrador tiene a la vista; sirve para saber qué tocó el usuario (_foRebasar).
    _foDraft = Object.assign({ ds: hoy, paso: 1, sel: null, aviso: '', hecho: false, choque: [], base: _foCampos(hoy) }, _foCampos(hoy));
    _foDraftLeer(_foDraft);
  }
  return _foDraft;
}
// borrador-no-pisa: si el cierre guardado cambió (llegó el del otro equipo), lo que no se tocó toma lo nuevo y lo tocado queda.
// Solo se llama antes de redibujar o de guardar: nunca con la pantalla mostrando valores viejos que se vuelvan a volcar.
function _foRebasar(dr) {
  const base = dr.base, hay = _foCampos(dr.ds), igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  if (igual(base, hay)) return;
  const choque = c => { if (!dr.choque.includes(c)) dr.choque.push(c); };
  [['atencion', 'atención'], ['energia', 'energía']].forEach(([k, nom]) => {
    if (dr[k] === base[k]) dr[k] = hay[k];
    else if (hay[k] != null && hay[k] !== base[k] && hay[k] !== dr[k]) choque(nom);
  });
  [['notaTmp', 'nota'], ['respuesta', 'respuesta']].forEach(([k, nom]) => {
    if (dr[k] === base[k]) { dr[k] = hay[k]; if (k === 'respuesta') dr.pi = hay.pi; }   // la pregunta viaja con su respuesta
    else if (hay[k] && hay[k] !== base[k] && hay[k] !== dr[k]) choque(nom);
  });
  ['repetir', 'noRepetir'].forEach(k => {   // se suman las dos listas; sale solo lo que se sacó acá
    const en = (l, t) => l.some(x => foNorm(x) === foNorm(t));
    dr[k] = foLimpiarLista(hay[k].filter(t => en(dr[k], t) || !en(base[k], t)).concat(dr[k].filter(t => !en(base[k], t))));
  });
  if (igual(hay.debo, base.debo)) { dr.base = hay; return; }   // las DEBO no cambiaron afuera: los renglones quedan como están
  if (igual(dr.debo, base.debo)) { dr.debo = hay.debo.map(x => Object.assign({}, x)); dr.base = hay; return; }
  const llenas = l => l.filter(x => x.texto.trim());
  const par = (l, x) => l.find(y => x.goalId && y.goalId === x.goalId) || l.find(y => foNorm(y.texto) === foNorm(x.texto));
  const antes = llenas(base.debo), mias = llenas(dr.debo), otras = llenas(hay.debo);
  const distinta = (a, b) => a.texto !== b.texto || a.hora !== b.hora;
  const tocadas = mias.filter(m => { const b = par(antes, m); return !b || distinta(m, b); });
  const quitadas = [], res = [], deAca = new Set();
  const poner = x => { const c = Object.assign({}, x); res.push(c); deAca.add(c); };
  otras.forEach(o => {
    const m = par(mias, o), b = par(antes, o);
    if (b && !m) { quitadas.push(o); return; }
    if (m && tocadas.includes(m)) { if (b && distinta(o, b) && distinta(o, m)) choque('una DEBO'); poner(Object.assign({}, m, { goalId: o.goalId || m.goalId })); tocadas.splice(tocadas.indexOf(m), 1); }
    else res.push(o);
  });
  tocadas.forEach(poner);
  // Con más de 3 entran primero las de acá. La que queda afuera no está «a la vista»: sale de la base y su meta no se toca.
  let libres = FO_DEBO_MAX - deAca.size;
  const entran = res.filter(x => deAca.has(x) || libres-- > 0);
  if (entran.length < res.length) choque('las DEBO que no entraron (siguen en las metas de mañana)');
  const vistas = otras.filter(o => quitadas.includes(o) || par(entran, o));
  dr.debo = _foTresDebo(entran.map(x => ({ texto: x.texto, hora: x.hora, goalId: x.goalId })));
  dr.base = Object.assign({}, hay, { debo: _foTresDebo(vistas.map(x => Object.assign({}, x))) });
}
// Lo tipeado a mitad del cierre sobrevive a recargar la página: copia local en este dispositivo (no pasa por el sync; se borra al cerrar el día).
const FO_DRAFT_KEY = 'cm_fo_draft';
function _foDraftGuardar() {
  try {
    const dr = _foDraft; if (!dr || dr.hecho) return;
    localStorage.setItem(FO_DRAFT_KEY, JSON.stringify({ ds: dr.ds, t: Date.now(), paso: dr.paso, atencion: dr.atencion, energia: dr.energia, notaTmp: dr.notaTmp, repetir: dr.repetir, noRepetir: dr.noRepetir, debo: dr.debo, pi: dr.pi, respuesta: dr.respuesta, base: dr.base, choque: dr.choque }));
  } catch (e) {}
}
function _foDraftBorrar() { try { localStorage.removeItem(FO_DRAFT_KEY); } catch (e) {} }
function _foDraftLeer(dr) {
  try {
    const x = JSON.parse(localStorage.getItem(FO_DRAFT_KEY) || 'null'); if (!x || x.ds !== dr.ds) return;
    // Un borrador sin base (formato anterior) con el día cerrado después es viejo: manda lo guardado. El resto se combina (_foRebasar).
    const conBase = x.base && ['debo', 'repetir', 'noRepetir'].every(k => Array.isArray(x.base[k]));
    const r = _foData().dias[dr.ds]; if (!conBase && r && +r.cerradoEn > (+x.t || 0)) { _foDraftBorrar(); return; }
    // Sin base no se sabe qué vio: se toma como base el formulario vacío. Lo vacío queda como está guardado, lo escrito se conserva
    // (listas y DEBO se suman) y de ahí no puede salir el borrado de ninguna meta.
    dr.base = conBase ? x.base : _foCampos(dr.ds, true);
    if (conBase) dr.choque = Array.isArray(x.choque) ? x.choque : [];
    dr.paso = Math.max(1, Math.min(4, Math.round(+x.paso) || 1));
    dr.atencion = foNum15(x.atencion); dr.energia = foNum15(x.energia);
    dr.notaTmp = String(x.notaTmp || '').slice(0, 5000); dr.respuesta = String(x.respuesta || '').slice(0, 200);
    dr.repetir = foLimpiarLista(x.repetir); dr.noRepetir = foLimpiarLista(x.noRepetir);
    if (Number.isInteger(x.pi) && x.pi >= 0 && x.pi < FO_PREGUNTAS.length) dr.pi = x.pi;
    const deb = (Array.isArray(x.debo) ? x.debo : []).slice(0, FO_DEBO_MAX).map(y => ({ texto: String((y && y.texto) || '').slice(0, 90), hora: String((y && y.hora) || '').slice(0, 5), goalId: String((y && y.goalId) || '') }));
    dr.debo = _foTresDebo(deb);
  } catch (e) {}
}
function _foFechaCorta(ds) { const d = foParse(ds); return d.getDate() + '/' + (d.getMonth() + 1); }

// ── Cierre del día: ventana de 4 pasos + aviso nocturno (mismo mecanismo que la Revisión semanal: revision-semanal.js) ──
// Paso 1 «Tu día» (todo automático, solo lectura) · 2 «Qué aprendí» (repetir / no repetir) · 3 «Mañana» (DEBO → metas de mañana) · 4 «Cerrar».
// Fuentes del paso 1 (nada se carga a mano): registros → rgEntradas (registros.js) · hábitos → habitHeatDay (habitos.js) · metas → S.goals[día] ·
// comida sana → _comPlatoDatos (comidas.js) · estudio → S.pomodoroHistory (como Tendencias, motion.js) · entreno → S.routineLog / S.workoutLog (rutinas.js) ·
// sueño → S.sleepLog · gasto → _repGastos (reportes.js, el mismo cálculo neto de Finanzas) · días parecidos → foArmarCruces.
const _foDiaNom = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
function _foFechaLarga(ds) { const d = foParse(ds); return _foDiaNom[d.getDay()] + ' ' + d.getDate() + '/' + (d.getMonth() + 1); }
const _foPesos = n => '$ ' + (typeof fmtNum === 'function' ? fmtNum(n) : Math.round(n).toLocaleString('es-AR'));
const _foNum = n => (Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10).replace('.', ','));
function _foDur(min) { const h = Math.floor(min / 60), m = Math.round(min % 60); return h ? (m ? h + ' h ' + String(m).padStart(2, '0') : h + ' h') : m + ' min'; }
const _foNomCat = c => (typeof rgCategoriaNombre === 'function' ? rgCategoriaNombre(c) : c);
function _foEntradasHoy(ds) {
  if (typeof rgEntradas !== 'function' || typeof S === 'undefined') return [];
  return rgEntradas(S, ds, ds, typeof rgAhoraStr === 'function' ? rgAhoraStr() : '');
}

// Los números del día, todos de datos que la app ya tiene. null = ese dato no existe ese día.
function _foNumeros(ds) {
  const o = {}, st = S;
  const ht = st.habitTrackers;
  if (ht && typeof habitHeatDay === 'function') {
    let n = 0, t = 0;
    (Array.isArray(ht) ? [ht] : Object.keys(ht).map(k => ht[k])).forEach(l => { if (Array.isArray(l)) { const h = habitHeatDay(l, ds, ds); n += h.pts; t += h.den; } });
    o.habitos = t ? { n, t } : null;
  } else o.habitos = null;
  const metas = Array.isArray(st.goals && st.goals[ds]) ? st.goals[ds] : [];
  const mc = metas.filter(g => g && CMDeadlines.tareaCuenta(g));   // en proceso: ni hecha ni no hecha
  o.metas = mc.length ? { n: mc.filter(g => g.done).length, t: mc.length } : null;
  if (typeof _comPlatoDatos === 'function') { const c = _comPlatoDatos(ds), t = c.reduce((a, x) => a + x.t, 0); o.comida = t ? { n: c.reduce((a, x) => a + x.s, 0), t } : null; } else o.comida = null;
  const ses = (Array.isArray(st.pomodoroHistory) ? st.pomodoroHistory : []).filter(e => e && e.date === ds), pm = {};
  let min = 0; ses.forEach(e => { const m = +e.minutes || 0; min += m; if (e.materia) pm[e.materia] = (pm[e.materia] || 0) + m; });
  o.estudio = min > 0 ? { min, materia: Object.keys(pm).sort((a, b) => pm[b] - pm[a])[0] || '' } : null;
  const rl = st.routineLog && typeof st.routineLog === 'object' ? st.routineLog : {}, rs = [];
  Object.keys(rl).forEach(id => (Array.isArray(rl[id]) ? rl[id] : []).forEach(x => { if (x && x.date === ds) rs.push({ id, sets: +x.sets || 0 }); }));
  if (rs.length) o.entreno = { nombre: rs.map(r => ((st.routines || []).find(x => x && x.id === r.id) || {}).name || 'Rutina').join(' + '), series: rs.reduce((a, r) => a + r.sets, 0) };
  else if (foEntrenoDelDia(st.workoutLog, ds)) {
    let series = 0; Object.keys(st.workoutLog[ds]).forEach(ex => { if (Array.isArray(st.workoutLog[ds][ex])) series += st.workoutLog[ds][ex].filter(x => x && (String(x.reps || '').trim() || String(x.weight || '').trim())).length; });
    o.entreno = { nombre: 'Entrenaste', series };
  } else o.entreno = null;
  const sl = st.sleepLog && st.sleepLog[ds]; o.sueno = sl && +sl.hours > 0 ? +sl.hours : null;
  o.gasto = null;
  if (typeof _repGastos === 'function' && typeof _repEsGasto === 'function') {
    const gd = { transactions: st.transactions || [], cardCharges: st.cardCharges || [] };
    const tx = gd.transactions.filter(t => _repEsGasto(t) && t.date === ds), total = _repGastos(gd, { desde: ds, hasta: ds }, true).total;
    if (tx.length || total) {
      const pc = {}; tx.forEach(t => { const c = t.category || 'other'; pc[c] = (pc[c] || 0) + (+t.amount || 0); });
      const nom = c => ((st.txnCategories && st.txnCategories[c] && st.txnCategories[c].label) || c);
      const top = Object.keys(pc).sort((a, b) => pc[b] - pc[a]).slice(0, 2).map(nom);
      o.gasto = { total, n: tx.length, cats: top.join(' y ') };
    }
  }
  return o;
}

// ── Cierre del día: piezas de pantalla ──
function _foTile(lbl, num, sub, leds) {
  let h = '<div class="cd-tile"><span class="cd-lbl">' + _foEsc(lbl) + '</span>';
  if (num == null) return h + '<span class="cd-num cd-na">–</span><span class="cd-mt">' + _foEsc(sub) + '</span></div>';
  h += '<span class="cd-num">' + num + '</span>';
  if (leds) {
    const t = Math.min(leds.t, 12), on = leds.t > 12 ? Math.round(leds.n / leds.t * 12) : Math.round(leds.n);
    h += '<span class="cd-ml">' + Array.from({ length: t }, (_, i) => '<i class="' + (i < on ? 'on' : '') + '"></i>').join('') + '</span>';
  } else if (sub) h += '<span class="cd-mt">' + _foEsc(sub) + '</span>';
  return h + '</div>';
}
function _foNumerosHtml(ds) {
  const n = _foNumeros(ds), frac = (a, b) => _foNum(a) + '<small>/' + b + '</small>';
  let h = '<div class="cd-tiles">'
    + (n.habitos ? _foTile('Hábitos', frac(n.habitos.n, n.habitos.t), '', n.habitos) : _foTile('Hábitos', null, 'Sin hábitos hoy'))
    + (n.metas ? _foTile('Metas', frac(n.metas.n, n.metas.t), '', n.metas) : _foTile('Metas', null, 'Sin metas hoy'))
    + (n.comida ? _foTile('Comida sana', frac(n.comida.n, n.comida.t), '', n.comida) : _foTile('Comida sana', null, 'Sin comidas cargadas'))
    + (n.estudio ? _foTile('Estudio', _foDur(n.estudio.min), n.estudio.materia) : _foTile('Estudio', null, 'Sin estudio hoy'))
    + (n.entreno ? _foTile('Entreno', _foEsc(n.entreno.nombre), n.entreno.series + (n.entreno.series === 1 ? ' serie' : ' series')) : _foTile('Entreno', null, 'Sin entreno hoy'))
    + (n.sueno != null ? _foTile('Sueño', '<span class="' + (n.sueno < FO_HORAS_BUEN_SUENO ? 'cd-am' : '') + '">' + _foDur(n.sueno * 60) + '</span>', 'anoche') : _foTile('Sueño', null, 'Sin dato de anoche'))
    + '</div>';
  h += n.gasto
    ? '<div class="cd-gasto"><span class="cd-lbl">Gastaste hoy</span><span class="cd-num">' + _foPesos(n.gasto.total) + '</span><span class="cd-mt">' + n.gasto.n + (n.gasto.n === 1 ? ' movimiento' : ' movimientos') + (n.gasto.cats ? ' · ' + _foEsc(n.gasto.cats) : '') + '</span></div>'
    : '<div class="cd-gasto"><span class="cd-lbl">Gastaste hoy</span><span class="cd-mt">No cargaste gastos hoy.</span></div>';
  return h;
}

function _foSelDefault(cols) {
  let i = cols.findIndex(c => !c.sin && c.v);
  if (i < 0) for (let k = cols.length - 1; k >= 0; k--) if (!cols[k].sin) { i = k; break; }
  return i < 0 ? 0 : i;
}
function _foDetHtml(c) {
  if (!c) return '';
  if (c.sin) return '<div class="cd-m">' + _foEsc(c.hora) + '</div><div>No respondiste este aviso.</div>';
  const pul = v => (v > 0 ? ' · 👍' : v < 0 ? ' · 👎' : '');
  let h = '<div class="cd-m">' + _foEsc(c.hora) + (c.cat ? ' · ' + _foEsc(c.cat) : '') + ' · energía ' + c.energia + ' de 5' + pul(c.vAct) + '</div>'
    + (c.actividad ? '<div>«' + _foEsc(c.actividad) + '»</div>' : '<div class="cd-m">Sin texto de actividad.</div>');
  if (c.pensamiento) h += '<div class="cd-m" style="margin-top:6px">En qué pensabas' + pul(c.vPen) + '</div><div>«' + _foEsc(c.pensamiento) + '»</div>';
  return h;
}
function _foEnergiaHtml(dr, m) {
  const cols = m.cols;
  if (!cols.length || cols.every(c => c.sin)) return '<div class="cd-empty">Hoy todavía no respondiste ningún registro de energía.</div>';
  const sel = dr.sel != null && cols[dr.sel] ? dr.sel : _foSelDefault(cols);
  return '<div class="cd-ecols" style="--n:' + cols.length + '">' + cols.map((c, i) =>
      '<button type="button" class="cd-ecol' + (c.sin ? ' na' : '') + (i === sel ? ' sel' : '') + '" data-act="sel" data-i="' + i + '" aria-label="Registro de las ' + _foEsc(c.hora) + '">'
      + '<span class="cd-seg">' + [5, 4, 3, 2, 1].map(n => '<i class="' + (c.energia >= n ? 'on' : '') + '" style="--k:' + (i + 5 - n) + '"></i>').join('') + '</span>'
      + '<span class="cd-th' + (c.v > 0 ? ' up' : c.v < 0 ? ' dn' : '') + '"></span><span class="cd-h">' + _foEsc(c.hora.slice(0, 2)) + '</span></button>').join('') + '</div>'
    + '<div class="cd-leg"><span><i class="cd-sq"></i>energía de 1 a 5</span><span><i class="cd-th up"></i>salió bien</span><span><i class="cd-th dn"></i>salió mal</span></div>'
    + '<div class="cd-edet" id="cd-edet" aria-live="polite">' + _foDetHtml(cols[sel]) + '</div>';
}
function _foMarcasHtml(m) {
  if (!m.marcas.length) return '<div class="cd-empty">Hoy no marcaste ningún 👍 ni 👎 en tus registros.</div>';
  return m.marcas.map(x => '<div class="cd-mk"><span class="cd-e">' + (x.v > 0 ? '👍' : '👎') + '</span><div><div class="cd-m">' + _foEsc(x.hora) + ' · ' + _foEsc(x.cat || 'Registro') + '</div><div class="cd-q">'
    + (x.texto ? _foEsc(x.texto) : '<span class="cd-m">Sin texto</span>') + '</div></div></div>').join('');
}
function _foCrucesHtml(dr) {
  const d = _foData(), n = foDiasValidos(d).length;
  let h = '<div class="cd-ch">Días parecidos <small>' + n + (n === 1 ? ' día cargado' : ' días cargados') + '</small></div>';
  if (n < FO_MIN_DIAS) return h + '<div class="cd-empty">Faltan datos: llevás ' + n + ' de ' + FO_MIN_DIAS + ' días cargados. Con más cierres vas a ver cómo te fue en días parecidos.</div>';
  const cr = foArmarCruces(d, _foCtx()), ok = cr.filter(c => c.comparable);
  if (!ok.length) return h + Array.from(new Set(cr.map(c => c.texto))).map(t => '<div class="cd-empty">' + _foEsc(t) + '</div>').join('');
  const G = { sueno: ['Tu atención promedio, según cuánto dormiste', '7 h o más', 'Menos de 7 h'], entreno: ['Tu atención promedio, según si entrenaste', 'Con rutina de gym', 'Sin rutina de gym'] };
  ok.forEach((c, i) => {
    const g = G[c.clave], hoy = c.clasif(dr.ds), filas = [['a', g[1]], ['b', g[2]]];
    if (hoy === 'b') filas.reverse();
    h += '<div class="cd-lbl" style="margin:' + (i ? '14px' : '-4px') + ' 0 10px">' + _foEsc(g[0]) + '</div><div class="cd-cmp">' + filas.map(([k, nom]) => {
      const x = c.r[k], pct = Math.max(2, Math.min(100, (x.atencion || 0) / 5 * 100));
      return '<div class="cd-row"><span class="cd-n2">' + _foEsc(nom) + (hoy === k ? '<em>como hoy</em>' : '') + '</span><span class="cd-v">' + foFmt(x.atencion) + '</span>'
        + '<div class="cd-bar cd-track"><div class="cd-fill' + (hoy && hoy !== k ? ' dim' : '') + '" style="width:' + pct + '%"></div></div>'
        + '<span class="cd-mt" style="grid-column:1/-1">energía ' + foFmt(x.energia) + ' · ' + x.n + (x.n === 1 ? ' día' : ' días') + '</span></div>';
    }).join('') + '</div>';
  });
  return h + '<p class="cd-note">Muestra qué coincide con qué, no qué lo causa.</p>';
}
function _foPaso1(dr, m) {
  return '<div class="cd-card"><div class="cd-ch">Energía en cada registro <small>tocá una hora</small></div>' + _foEnergiaHtml(dr, m) + '</div>'
    + '<div class="cd-card"><div class="cd-ch">Los números de hoy</div>' + _foNumerosHtml(dr.ds) + '</div>'
    + '<div class="cd-card flat"><div class="cd-ch">Lo que marcaste <small>' + (m.respondidos ? m.conMarca + ' de ' + m.respondidos + (m.respondidos === 1 ? ' registro' : ' registros') : '') + '</small></div>' + _foMarcasHtml(m) + '</div>'
    + '<div class="cd-card flat">' + _foCrucesHtml(dr) + '</div>';
}

// ── Paso 2 · Qué aprendí ──
const _foListaFechas = fs => { const f = fs.map(k => 'el ' + _foFechaCorta(k)); return f.length > 1 ? f.slice(0, -1).join(', ') + ' y ' + f[f.length - 1] : f[0]; };
const _foAprId = t => 'cierre:' + foNorm(t).slice(0, 80);
const _foPrincipioDe = aid => ((typeof S !== 'undefined' && S.principios && S.principios.principios) || []).some(p => p && p.aprendizajeId === aid);
function _foSemanaHtml(dr, texto) {
  const lunes = foLunes(dr.ds), k = foNorm(texto), d = _foData();
  return '<div class="cd-wk" style="--c:var(--ok)">' + ['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((l, i) => {
    const f = foSumarDias(lunes, i), r = d.dias[f];
    const on = f === dr.ds || (f < dr.ds && r && (Array.isArray(r.repetir) ? r.repetir : []).some(x => foNorm(x) === k));
    return '<span class="' + (on ? 'on' : f > dr.ds ? 'fut' : '') + '"><i></i><b>' + l + '</b></span>';
  }).join('') + '</div>';
}
function _foCajaHtml(dr, m, rep) {
  const k = rep ? 'repetir' : 'noRepetir', box = rep ? 'rep' : 'nor', d = _foData();
  const vistos = new Set(), sug = m.marcas.filter(x => x.v === (rep ? 1 : -1) && x.texto).filter(x => { const q = foNorm(x.texto); if (vistos.has(q)) return false; vistos.add(q); return true; });
  let h = '<div class="cd-card ' + (rep ? 'g' : 'r') + '"><div class="cd-ch">' + (rep ? 'Repetir' : 'No repetir') + ' <small>' + (dr[k].length || '') + '</small></div>';
  h += '<div class="cd-sublbl">De tus ' + (rep ? '👍' : '👎') + ' de hoy</div>';
  h += sug.length ? '<div class="cd-chips">' + sug.map(x => { const t = x.texto.slice(0, 120); return '<button type="button" class="cd-chip' + (dr[k].some(y => foNorm(y) === foNorm(t)) ? ' used' : '') + '" data-act="chip" data-box="' + box + '" data-t="' + _foEsc(t) + '">' + (rep ? '👍 ' : '👎 ') + _foEsc(t) + '</button>'; }).join('') + '</div>'
    : '<div class="cd-empty">Hoy no marcaste ' + (rep ? '👍' : '👎') + ' en tus registros.</div>';
  h += dr[k].length ? dr[k].map((t, i) => {
    let sub = '';
    if (rep) {
      const n = foRacha(d, dr.ds, t);
      sub = (n >= 2 ? _foSemanaHtml(dr, t) : '') + '<div class="cd-srow"><span>' + (n >= 2 ? n + ' días seguidos' : '') + '</span>'
        + (_foPrincipioDe(_foAprId(t)) ? '<button type="button" class="cd-gb g" disabled>Está en Principios</button>' : '<button type="button" class="cd-gb g" data-act="principio" data-i="' + i + '">Hacer principio</button>') + '</div>';
    } else {
      const ya = foYaTePaso(d, (typeof S !== 'undefined' && S.aprendizajes) || [], dr.ds, t);
      if (ya) {
        const prop = ya.propuesta.slice(0, 90), yaEsta = dr.debo.some(x => foNorm(x.texto) === foNorm(prop));
        sub = '<div class="cd-mem"><b>Ya te pasó ' + _foListaFechas(ya.fechas) + '.</b>'
          + (prop ? ' Esa vez te propusiste: «' + _foEsc(prop) + '».<br>' + (yaEsta ? '<button type="button" class="cd-gb l" disabled>Ya está en mañana</button>' : '<button type="button" class="cd-gb l" data-act="usar" data-i="' + i + '">Usarlo mañana</button>') : '') + '</div>';
      }
    }
    return '<div class="cd-it"><div class="cd-t">' + _foEsc(t) + '</div><button type="button" class="cd-x" data-act="quitar" data-box="' + box + '" data-i="' + i + '" aria-label="Sacar">×</button>' + sub + '</div>';
  }).join('') : '<div class="cd-empty">Vacía. Tocá algo de arriba o escribí.</div>';
  h += '<form class="cd-add" data-box="' + box + '"><input class="cd-in" maxlength="120" placeholder="' + (rep ? 'Algo que salió bien' : 'Algo que salió mal') + '" aria-label="Agregar a ' + (rep ? 'Repetir' : 'No repetir') + '"><button class="cd-addb" aria-label="Agregar a ' + (rep ? 'Repetir' : 'No repetir') + '">+</button></form>';
  return h + '</div>';
}
function _foPaso2(dr, m) { return _foCajaHtml(dr, m, true) + _foCajaHtml(dr, m, false); }

// ── Paso 3 · Mañana ──
function _foAgendaManana(ds) {
  if (typeof S === 'undefined') return [];
  const man = foSumarDias(ds, 1), filas = foAgendaDelDia(S, man, Date.now());
  const P = window.PlanEntreno;
  if (P && P.itemsDelDia && S.planEntreno) {
    P.itemsDelDia(S.planEntreno, man).filter(i => i && i.tipo === 'rutina').forEach(i => {
      const r = (S.routines || []).find(x => x && x.id === i.id);
      filas.push({ h: 'Entreno', t: r ? r.name : 'Rutina', o: '98:' + (i.franja || '') });
    });
    filas.sort((a, b) => a.o.localeCompare(b.o));
  }
  return filas;
}
function _foPaso3(dr) {
  const ag = _foAgendaManana(dr.ds), usados = dr.debo.map(x => foNorm(x.texto));
  const sin = (typeof S !== 'undefined' && Array.isArray(S.goals && S.goals[dr.ds]) ? S.goals[dr.ds] : []).filter(g => g && !g.done && CMDeadlines.tareaCuenta(g) && String(g.text || '').trim()).slice(0, 8);
  const n = dr.debo.filter(x => x.texto.trim()).length;
  let h = '<div class="cd-card flat"><div class="cd-ch">Mañana ya tenés</div>'
    + (ag.length ? ag.map(a => '<div class="cd-ag"><b>' + _foEsc(a.h) + '</b><span>' + _foEsc(a.t) + '</span></div>').join('') : '<div class="cd-empty">No hay nada en tu agenda de mañana.</div>') + '</div>';
  h += '<div class="cd-card l"><div class="cd-ch">Mañana DEBO <small id="cd-dcount">' + n + ' de ' + FO_DEBO_MAX + '</small></div>'
    + dr.debo.map((x, i) => '<div class="cd-ds' + (dr.flash === i ? ' pop' : '') + '"><span class="cd-dn">' + (i + 1) + '</span>'
      + '<input class="cd-in cd-dt" data-i="' + i + '" maxlength="90" value="' + _foEsc(x.texto) + '" placeholder="Algo concreto" aria-label="DEBO ' + (i + 1) + '">'
      + '<input class="cd-in cd-hr" data-i="' + i + '" maxlength="5" inputmode="numeric" value="' + _foEsc(x.hora) + '" placeholder="hora" aria-label="Hora de DEBO ' + (i + 1) + '"></div>').join('');
  dr.flash = null;
  h += '<div class="cd-sublbl" style="margin-top:14px">Quedó sin hacer hoy</div>';
  h += sin.length ? '<div class="cd-chips" id="cd-dchips">' + sin.map(g => { const t = String(g.text).trim().slice(0, 90); return '<button type="button" class="cd-chip' + (usados.includes(foNorm(t)) ? ' used' : '') + '" data-act="debochip" data-t="' + _foEsc(t) + '">' + _foEsc(t) + '</button>'; }).join('') + '</div>'
    : '<div class="cd-empty">No te quedó nada sin hacer hoy.</div>';
  h += '<p class="cd-dfull" id="cd-dfull" aria-live="polite">' + _foEsc(dr.aviso) + '</p><p class="cd-note">Pasan a tus metas de mañana, marcadas como DEBO.</p></div>';
  return h;
}

// ── Paso 4 · Cerrar ──
function _foEscalaHtml(campo, val) {
  return '<div class="cd-scale">' + [1, 2, 3, 4, 5].map(i => '<button type="button" class="fo-n cd-n' + (val === i ? ' on' : val != null && i < val ? ' lit' : '') + '" data-act="esc" data-f="' + campo + '" data-n="' + i + '" aria-label="' + i + ' de 5">' + i + '</button>').join('') + '</div>';
}
function _foPaso4(dr, reg) {
  const nd = dr.debo.filter(x => x.texto.trim()).length;
  let h = '<div class="cd-card"><div class="cd-ch">Cómo estuviste</div>'
    + '<div class="cd-qrow"><b>Atención</b><span>' + (dr.atencion != null ? dr.atencion + ' de 5' : '–') + '</span></div>' + _foEscalaHtml('atencion', dr.atencion)
    + '<div class="cd-ends"><span>dispersa</span><span>enfocada</span></div>'
    + '<div class="cd-qrow"><b>Energía</b><span>' + (dr.energia != null ? dr.energia + ' de 5' : '–') + '</span></div>' + _foEscalaHtml('energia', dr.energia)
    + '<div class="cd-ends last"><span>agotado</span><span>con pila</span></div></div>';
  h += '<div class="cd-card"><div class="cd-ch">Para vaciar la cabeza</div><textarea id="fo-nota" class="cd-in cd-nota" rows="4" maxlength="600" placeholder="Lo que te queda dando vueltas. No hace falta ordenarlo." aria-label="Para vaciar la cabeza">' + _foEsc(dr.notaTmp) + '</textarea></div>';
  h += '<div class="cd-card flat"><div class="cd-ch">Pregunta de hoy <small>se puede saltear</small></div><div class="cd-pq"><span>' + _foEsc(FO_PREGUNTAS[dr.pi]) + '</span><button type="button" class="cd-gb v" data-act="otra">Otra</button></div>'
    + '<input id="fo-resp" class="cd-in cd-resp" maxlength="200" placeholder="Una línea" value="' + _foEsc(dr.respuesta) + '" aria-label="Respuesta a la pregunta de hoy"></div>';
  h += '<div class="cd-card flat"><div class="cd-ch">Se guarda</div><div class="cd-sum">'
    + '<span>Para repetir</span><b style="color:var(--ok)">' + dr.repetir.length + '</b>'
    + '<span>Para no repetir</span><b style="color:var(--danger)">' + dr.noRepetir.length + '</b>'
    + '<span>Mañana DEBO</span><b style="color:var(--cd-laser-in)">' + nd + '</b>'
    + '<span>Atención · energía</span><b>' + (dr.atencion || '–') + ' · ' + (dr.energia || '–') + '</b></div></div>';
  return h;
}

function foCierreHtml() {
  const d = _foData(), dr = _foDraftHoy(), n = dr.paso, reg = d.dias[dr.ds];
  const m = (n === 1 || n === 2) ? foMarcasDelDia(_foEntradasHoy(dr.ds), _foNomCat) : null;
  const TT = [['Tu día', _foFechaLarga(dr.ds) + ' · armado con lo que cargaste'], ['Qué aprendí', 'Tocá algo de hoy para pasarlo a su caja, o escribilo.'],
    ['Mañana', _foFechaLarga(foSumarDias(dr.ds, 1)) + ' · hasta ' + FO_DEBO_MAX + ' cosas que van sí o sí'], ['Cerrar', reg ? 'Ya cerraste este día: podés corregirlo' : 'Dos toques y lo que te quede en la cabeza']];
  const PASOS = ['Tu día', 'Aprendí', 'Mañana', 'Cerrar'], SIG = ['Seguir · Qué aprendí', 'Seguir · Mañana', 'Seguir · Cerrar'];
  let h = '<div class="cd-ovh"><div class="cd-eb">Vida · Cierre del día</div><div class="cd-ovt">' + TT[n - 1][0] + '</div><div class="cd-ovd">' + _foEsc(TT[n - 1][1]) + '</div></div>'
    + '<div class="cd-steps" role="group" aria-label="Paso ' + n + ' de 4">' + PASOS.map((p, i) => '<button type="button" class="cd-st' + (i + 1 < n ? ' done' : i + 1 === n ? ' on' : '') + '" data-act="paso" data-n="' + (i + 1) + '"' + (i + 1 === n ? ' aria-current="step"' : '') + '><i></i><em>' + p + '</em></button>').join('') + '</div>';
  h += n === 1 ? _foPaso1(dr, m) : n === 2 ? _foPaso2(dr, m) : n === 3 ? _foPaso3(dr) : _foPaso4(dr, reg);
  h += '<div class="cd-act">' + (n > 1 && !dr.hecho ? '<button type="button" class="cd-back" data-act="atras">Volver</button>' : '');
  if (n < 4) h += '<button type="button" class="cd-go" data-act="seguir">' + SIG[n - 1] + '</button>';
  else if (dr.hecho) h += '<div class="cd-done show" aria-live="polite"><div class="cd-dt2">Día cerrado</div><p>Tu lista de mañana quedó guardada.</p><div class="cd-sweep">' + Array.from({ length: 24 }, (_, i) => '<i style="--k:' + i + '"></i>').join('') + '</div></div>';
  else h += '<button type="button" class="cd-go p" data-act="cerrar">' + (reg ? 'Actualizar el cierre' : 'Cerrar el día') + '</button>';
  return h + '</div>';
}
function _foCierreVuelca() {   // lo tipeado pasa al borrador antes de redibujar o cerrar: nunca se pierde
  const dr = _foDraftHoy(), q = s => document.querySelector('#fo-cierre-host ' + s);
  const n = q('#fo-nota'); if (n) dr.notaTmp = n.value;
  const r = q('#fo-resp'); if (r) dr.respuesta = r.value;
  document.querySelectorAll('#fo-cierre-host .cd-dt').forEach(e => { if (dr.debo[+e.dataset.i]) dr.debo[+e.dataset.i].texto = e.value; });
  document.querySelectorAll('#fo-cierre-host .cd-hr').forEach(e => { if (dr.debo[+e.dataset.i]) dr.debo[+e.dataset.i].hora = e.value; });
}
function _foCierreRender(anim) {
  const h = document.getElementById('fo-cierre-host'); if (!h) return;
  h.classList.toggle('cd-anim', !!anim);
  h.innerHTML = foCierreHtml();
}
function _foIrPaso(n) {
  const dr = _foDraftHoy(); dr.paso = Math.max(1, Math.min(4, n)); dr.aviso = '';
  _foCierreRender(true); _foDraftGuardar();
  const b = document.querySelector('#ov-foco-cierre .cm-ov-body'); if (b) b.scrollTop = 0;
}
function _foAddDebo(dr, t) {   // true si quedó en mañana (o ya estaba)
  t = String(t || '').replace(/\s+/g, ' ').trim().slice(0, 90); if (!t) return false;
  if (dr.debo.some(x => foNorm(x.texto) === foNorm(t))) return true;
  const i = dr.debo.findIndex(x => !x.texto.trim());
  if (i < 0) { dr.aviso = 'Ya tenés ' + FO_DEBO_MAX + '. Si esto pesa más, borrá una.'; return false; }
  dr.debo[i].texto = t; dr.flash = i; dr.aviso = '';
  return true;
}
function _foAgregarA(dr, k, t) {
  t = String(t || '').replace(/\s+/g, ' ').trim().slice(0, 120); if (!t) return;
  dr[k] = foLimpiarLista(dr[k].concat(t));
}
function _foCierreClick(e) {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const dr = _foDraftHoy(), a = b.dataset.act, k = b.dataset.box === 'rep' ? 'repetir' : 'noRepetir';
  _foCierreVuelca();
  if (a === 'paso') return _foIrPaso(+b.dataset.n);
  if (a === 'seguir') return _foIrPaso(dr.paso + 1);
  if (a === 'atras') return _foIrPaso(dr.paso - 1);
  if (a === 'sel') {   // sin redibujar: solo cambia la columna elegida y su detalle
    dr.sel = +b.dataset.i;
    document.querySelectorAll('#fo-cierre-host .cd-ecol').forEach((c, i) => c.classList.toggle('sel', i === dr.sel));
    const det = document.getElementById('cd-edet'), m = foMarcasDelDia(_foEntradasHoy(dr.ds), _foNomCat);
    if (det) det.innerHTML = _foDetHtml(m.cols[dr.sel]);
    return;
  }
  if (a === 'chip') _foAgregarA(dr, k, b.dataset.t);
  else if (a === 'quitar') dr[k].splice(+b.dataset.i, 1);
  else if (a === 'esc') dr[b.dataset.f] = +b.dataset.n;
  else if (a === 'otra') dr.pi = (dr.pi + 1) % FO_PREGUNTAS.length;
  else if (a === 'debochip') _foAddDebo(dr, b.dataset.t);
  else if (a === 'usar') {
    const ya = foYaTePaso(_foData(), (typeof S !== 'undefined' && S.aprendizajes) || [], dr.ds, dr.noRepetir[+b.dataset.i]);
    if (ya && ya.propuesta) _foAddDebo(dr, ya.propuesta);
    if (dr.aviso) { b.textContent = 'Mañana ya tiene ' + FO_DEBO_MAX + ': sacá una en el paso 3'; dr.aviso = ''; return; }
  } else if (a === 'principio') Foco.hacerPrincipio(+b.dataset.i);
  else if (a === 'cerrar') return Foco.guardarDia();
  _foCierreRender(false); _foDraftGuardar();
}
function _foCierreInput(e) {
  const t = e.target, dr = _foDraftHoy();
  if (t.id === 'fo-nota') dr.notaTmp = t.value;
  else if (t.id === 'fo-resp') dr.respuesta = t.value;
  else if (t.classList.contains('cd-dt') || t.classList.contains('cd-hr')) {
    dr.debo[+t.dataset.i][t.classList.contains('cd-dt') ? 'texto' : 'hora'] = t.value; dr.aviso = '';
    const c = document.getElementById('cd-dcount'); if (c) c.textContent = dr.debo.filter(x => x.texto.trim()).length + ' de ' + FO_DEBO_MAX;
    const f = document.getElementById('cd-dfull'); if (f) f.textContent = '';
    const us = dr.debo.map(x => foNorm(x.texto));
    document.querySelectorAll('#cd-dchips .cd-chip').forEach(ch => ch.classList.toggle('used', us.includes(foNorm(ch.dataset.t))));
  }
  _foDraftGuardar();
}
function _foCierreSubmit(e) {
  const f = e.target.closest('form.cd-add'); if (!f) return;
  e.preventDefault();
  const inp = f.querySelector('input'), dr = _foDraftHoy();
  if (!inp.value.trim()) return;
  _foAgregarA(dr, f.dataset.box === 'rep' ? 'repetir' : 'noRepetir', inp.value);
  _foCierreRender(false); _foDraftGuardar();
}
function foAbrirCierre() {
  if (typeof CMOverlay === 'undefined') return;
  const { overlay, body } = CMOverlay.build({ id: 'ov-foco-cierre', accent: 'var(--c-vida)', onClose: _foCierreVuelca });
  if (!overlay._foBuilt) {
    body.innerHTML = '<div id="fo-cierre-host" class="cd"></div>';
    const h = body.querySelector('#fo-cierre-host');
    h.addEventListener('click', _foCierreClick); h.addEventListener('input', _foCierreInput); h.addEventListener('submit', _foCierreSubmit);
    overlay._foBuilt = true;
  }
  if (_foDraft && _foDraft.hecho) _foDraft = null;   // un cierre ya hecho se reabre desde lo guardado
  _foRebasar(_foDraftHoy());
  document.body.appendChild(overlay);   // queda por encima de otra ventana abierta (Principios)
  _foCierreRender(true); CMOverlay.open(overlay);
}
function _foNudgeToca() {   // de 20:00 a 04:00, sin registro de ese día y sin haberlo descartado
  const hr = new Date().getHours(); if (!(hr >= 20 || hr < 4)) return false;
  const hoy = _foHoy(); if (_foData().dias[hoy]) return false;
  try { if (localStorage.getItem('cm_fo_dismiss_' + hoy) === '1') return false; } catch (e) {}
  return true;
}
// El aviso ya no es un cartel flotante: vive como ítem «Para hacer» en el panel de la campanita (principios.js, CMRituales).
function _foRefrescarAviso() { if (typeof prChequearAvisos === 'function') prChequearAvisos(); }
function _foDismissNudge() { try { localStorage.setItem('cm_fo_dismiss_' + _foHoy(), '1'); } catch (e) {} _foRefrescarAviso(); }
function foCheckNudge() { _foRefrescarAviso(); }
if (typeof window !== 'undefined') (window.CMRituales = window.CMRituales || []).push(() => _foNudgeToca()
  ? { k: 'ritual:cierre', titulo: 'Cerrá el día', sub: 'Todavía no hiciste el cierre de hoy', label: 'Cerrar', abrir: foAbrirCierre, descartar: _foDismissNudge } : null);

function foHtml() {
  const d = _foData(), hoy = _foHoy(), reg = d.dias[hoy];
  let h = '';

  // 2. Chequeo del momento
  h += '<div class="pr-card" id="fo-chequeo"><div class="pr-form-t">¿En qué estuviste?</div>';
  if (!_foChOpen) h += '<div class="pr-nota">Anotá en qué usaste las últimas horas. Es un toque.</div><div class="pr-form-f"><button type="button" class="pr-btn pr-btn-p fo-btn" onclick="Foco.abrirChequeo()">Anotar ahora</button></div>';
  else {
    h += '<div class="pr-nota">Elegí la categoría y después tu energía.</div><div class="fo-cats">'
      + FO_CATEGORIAS.map(c => '<button type="button" class="fo-cat' + (_foCh.categoria === c[0] ? ' on' : '') + '" data-cat="' + c[0] + '" onclick="Foco.elegirCategoria(\'' + c[0] + '\')">' + _foEsc(c[1]) + '</button>').join('') + '</div>'
      + '<label class="pr-l">Energía ahora (1 = agotado, 5 = con pila)</label><div class="fo-escala" id="fo-ch-en">'
      + [1, 2, 3, 4, 5].map(i => '<button type="button" class="fo-n" data-en="' + i + '" onclick="Foco.elegirEnergia(' + i + ')">' + i + '</button>').join('') + '</div>'
      + '<div class="pr-form-f"><button type="button" class="pr-btn fo-btn" onclick="Foco.cerrarChequeo()">Cancelar</button></div>';
  }
  h += '</div>';

  // 1. Cierre nocturno: el formulario vive en su propia ventana (foCierreHtml); acá solo el acceso.
  h += '<div class="pr-card"><div class="pr-form-t">Cierre del día</div>'
    + '<div class="pr-nota">' + (reg ? 'Ya registraste hoy. Podés corregirlo.' : 'Todavía no hiciste el de hoy. Aparece solo a la noche; si querés, hacelo ahora.') + '</div>'
    + '<div class="pr-form-f"><button type="button" class="pr-btn pr-btn-p fo-btn" onclick="Foco.abrirCierre()">Hacer el cierre de hoy</button></div></div>';

  // 3. Tiempo de pantalla semanal
  const lunes = foLunes(hoy);
  h += '<div class="pr-card"><div class="pr-form-t">Tiempo de pantalla</div><div class="pr-nota">Horas totales de la semana (lunes a domingo), según el reporte del celular.</div>';
  for (let i = 0; i < 6; i++) {
    const k = foSumarDias(lunes, -7 * i), v = d.pantalla[k];
    h += '<div class="pr-cat"><span>' + (i === 0 ? 'Esta semana' : 'Semana del ' + _foFechaCorta(k)) + ' <small class="pr-meta">desde el ' + _foFechaCorta(k) + '</small></span>'
      // foco-horas-sin-perder: data-chg → cmRedibujarSinPerder les saca el foco antes de redibujar (se guardan por su onchange de siempre)
      + '<input id="fo-pant-' + k + '" data-chg="1" class="pr-in fo-hs" type="text" inputmode="decimal" autocomplete="off" placeholder="horas" value="' + (v == null ? '' : _foEsc(v)) + '" onchange="Foco.guardarPantalla(\'' + k + '\',this.value,this.validity.badInput)"></div>';
  }
  h += '</div>';

  // 4. Cruce
  const n = foDiasValidos(d).length;
  h += '<div class="pr-card"><div class="pr-form-t">Cruce con sueño y entrenamiento</div>';
  if (n < FO_MIN_DIAS) h += '<div class="pr-nota">Faltan datos: llevás ' + n + ' de ' + FO_MIN_DIAS + ' días</div>';
  else {
    h += '<div class="pr-nota">Son promedios de tus días registrados (' + n + '). Muestran qué coincide con qué, no qué causa qué.</div>';
    h += foArmarCruces(d, _foCtx()).map(c => '<div class="pr-cat fo-cruce"><b>' + _foEsc(c.titulo) + '</b><div class="fo-txt' + (c.estado === 'ok' && !/^Faltan/.test(c.texto) ? '' : ' fo-sin') + '">' + _foEsc(c.texto) + '</div></div>').join('');
    const fr = foFranjas(_foChequeosTodos(d));
    if (fr.length) h += '<div class="pr-cat fo-cruce"><b>Horas del día</b><div class="fo-txt">' + fr.map(f => 'A las ' + f.hora + ' h tu energía promedio fue ' + foFmt(f.energia) + ' (' + f.n + ' chequeos)').map(_foEsc).join('. ') + '.</div></div>';
  }
  h += '</div>';

  // 2. Reparto de los últimos 7 días + horas de los avisos
  const rp = foReparto(_foChequeosTodos(d), foFecha(new Date()), 7);
  h += '<div class="pr-card" id="fo-reparto"><div class="pr-form-t">Reparto de los últimos 7 días</div>';
  if (!rp.suficiente) h += '<div class="pr-nota">Faltan datos: llevás ' + rp.n + ' de ' + FO_MIN_CHEQUEOS + ' chequeos en los últimos 7 días.</div>';
  else h += '<div class="pr-nota">Sobre ' + rp.n + ' chequeos. Es una muestra, no un cronómetro.</div>' + rp.filas.map(f => '<div class="pr-cat fo-rep"><span>' + _foEsc(f.nombre) + '</span><b>' + f.n + ' · ' + f.pct + '%</b></div>').join('');
  h += '</div>';
  const hs = foNormalizarHoras(d.config.horas), prin = _foPrincipal();
  if (prin && prin.frecuencia && prin.frecuencia.tipo !== 'horas') h += '<div class="pr-card" id="fo-horas"><div class="pr-form-t">Horas de los chequeos</div><div class="pr-nota">El chequeo ahora es el registro «' + _foEsc(prin.nombre) + '» y avisa con su propio horario. Cambialo desde Registros, en la pestaña Vida.</div></div>';
  else h += '<div class="pr-card" id="fo-horas"><div class="pr-form-t">Horas de los chequeos</div><div class="pr-nota">' + (hs.length ? 'Te aviso a estas horas todos los días.' : 'Sin horas: no hay avisos.') + '</div>'
    + hs.map(x => '<div class="pr-cat"><input data-chg="1" data-h="' + _foEsc(x) + '" class="pr-in fo-hs fo-hora" type="time" value="' + _foEsc(x) + '" onchange="Foco.cambiarHora(this)" onblur="Foco.cambiarHora(this,true);this.value=this.dataset.h"><button type="button" class="pr-btn pr-btn-d fo-btn" onclick="Foco.quitarHora(this)">Quitar</button></div>').join('')
    + '<div class="pr-cat"><input id="fo-nueva" class="pr-in fo-hs fo-hora" type="time" value="' + _foEsc(_foNueva) + '" oninput="Foco.nuevaHora(this.value)"><button type="button" class="pr-btn pr-btn-p fo-btn" onclick="Foco.agregarHora()">Agregar hora</button></div></div>';

  // Últimos cierres
  const ult = Object.keys(d.dias).sort().reverse().slice(0, 7);
  if (ult.length) h += '<div class="pr-card"><div class="pr-form-t">Últimos cierres</div>' + ult.map(k => {
    const r = d.dias[k];
    return '<div class="pr-cat"><span>' + _foFechaCorta(k) + ' · atención ' + _foEsc(r.atencion) + ' · energía ' + _foEsc(r.energia) + (r.nota ? '<br><small class="pr-meta">' + _foEsc(r.nota) + '</small>' : '') + '</span></div>';
  }).join('') + '</div>';
  return h;
}

const Foco = {
  html: foHtml,
  abrirCierre: foAbrirCierre,
  descartarAviso: _foDismissNudge,
  chequearAviso: foCheckNudge,
  guardarDia() {
    _foCierreVuelca();
    const dr = _foDraftHoy();
    _foRebasar(dr);
    if (dr.atencion == null || dr.energia == null) { dr.paso = 4; _foCierreRender(false); _foToast('Elegí atención y energía'); return; }
    const debo = dr.debo.map(x => ({ texto: x.texto.trim(), hora: foHoraValida(x.hora), goalId: x.goalId })).filter(x => x.texto);
    if (debo.some(x => x.hora === null)) { dr.paso = 3; _foCierreRender(true); _foToast('La hora va así: 08:30'); return; }
    const d = _foData(), uid_ = () => (typeof uid === 'function' ? uid() : Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
    // Las DEBO pasan a metas de mañana (S.goals[mañana], con debo:true): reeditar el cierre actualiza las mismas, no las duplica.
    const borrada = id => typeof _bajasLeer === 'function' && !!_bajasLeer()['goals|' + id];
    const conMeta = typeof S !== 'undefined' ? foSincronizarDebo(S, foSumarDias(dr.ds, 1), debo, dr.base.debo, uid_, borrada) : debo;
    foGuardarDia(d, dr.ds, dr.atencion, dr.energia, dr.notaTmp, { repetir: dr.repetir, noRepetir: dr.noRepetir, debo: conMeta.filter(c => !c.borrada), pregunta: FO_PREGUNTAS[dr.pi], respuesta: dr.respuesta });
    let k = 0;   // conMeta va en el orden de los renglones con texto (texto y hora pueden volver cambiados: los de Tareas)
    dr.debo.forEach(x => { const c = x.texto.trim() ? conMeta[k++] : null; x.goalId = (c && c.goalId) || ''; if (c) { x.texto = c.borrada ? '' : c.texto; x.hora = c.borrada ? '' : c.hora || ''; } });
    _foSave(); if (typeof renderGoals === 'function') renderGoals(); _foRefrescarAviso();
    if (typeof prRender === 'function') prRender();
    dr.hecho = true; _foDraftBorrar(); _foCierreRender(false); _foToast('Cierre guardado' + (dr.choque.length ? '. El otro equipo tenía otra versión de: ' + dr.choque.join(', ') + '. Quedó la de acá' : ''));
    const quieta = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    setTimeout(() => { if (_foDraft === dr && typeof CMOverlay !== 'undefined') { CMOverlay.close('ov-foco-cierre'); _foDraft = null; } }, quieta ? 400 : 1500);
  },
  // «Hacer principio» en Repetir: usa la misma función que Registros (principios.js); un principio por texto, sin duplicar.
  hacerPrincipio(i) {
    const dr = _foDraftHoy(), t = dr.repetir[i];
    if (!t || typeof prCrearDesdeAprendizaje !== 'function') return;
    const r = prCrearDesdeAprendizaje({ id: _foAprId(t), queHago: t, contexto: '' });
    if (!r.ok) { _foToast('No se pudo crear el principio'); return; }
    if (!r.ya) {
      const p = ((S.principios && S.principios.principios) || []).find(x => x && x.id === r.id);
      if (p) { p.fuente = 'Cierre del día'; p.porque = 'Lo anoté en el cierre del ' + _foFechaCorta(dr.ds) + '.'; _foSave(); }
    }
    _foToast(r.ya ? 'Ya está en Principios' : 'Quedó en Principios');
    _foCierreRender(false);
  },
  abrirChequeo() { _foChOpen = true; _foCh = { categoria: null }; if (typeof prRender === 'function') prRender(); },
  cerrarChequeo() { _foChOpen = false; if (typeof prRender === 'function') prRender(); },
  elegirCategoria(c) { _foCh.categoria = c; if (typeof prRender === 'function') prRender(); },
  elegirEnergia(e) {
    if (!_foCh.categoria) { _foToast('Elegí primero la categoría'); return; }
    const ahora = new Date(), p = n => String(n).padStart(2, '0');
    if (!foGuardarChequeo(_foData(), foFecha(ahora), p(ahora.getHours()) + ':' + p(ahora.getMinutes()), _foCh.categoria, e)) { _foToast('No se pudo guardar el chequeo'); return; }
    _foChOpen = false; _foCh = { categoria: null }; _foSave(); if (typeof prRender === 'function') prRender(); _foToast('Chequeo guardado');
  },
  _guardarHoras(arr, sinDibujar) { _foData().config.horas = foNormalizarHoras(arr); if (window.Registros && Registros.sincDesdeFoco) Registros.sincDesdeFoco(_foData().config.horas); _foSave(); if (!sinDibujar && typeof prRender === 'function') prRender(); },
  // foco-hora-sin-redibujar: en el iPhone el cambio llega en medio del toque, y redibujar acá borraba el botón tocado. No se redibuja:
  // cada fila se reconoce por su hora guardada (data-h), no por su posición. Al salir se guarda lo que falte (por si el cambio no se avisó antes) y lo rechazado vuelve a la hora guardada.
  cambiarHora(el, alSalir) {
    const hs = foNormalizarHoras(_foData().config.horas), antes = el.dataset.h, v = el.value;
    if (v === antes) return;
    const valida = foNormalizarHoras([v]).length > 0;
    if (!valida || hs.includes(v)) {
      if (!alSalir) _foToast(valida ? 'Esa hora ya está' : 'Hora inválida');
      if (document.activeElement !== el) el.value = antes;
      return;
    }
    el.dataset.h = v;
    Foco._guardarHoras(hs.filter(x => x !== antes).concat(v), true);
  },
  quitarHora(b) { const h = b.previousElementSibling.dataset.h; Foco._guardarHoras(foNormalizarHoras(_foData().config.horas).filter(x => x !== h)); },
  nuevaHora(v) { _foNueva = v; },
  agregarHora() {
    const el = document.getElementById('fo-nueva'), v = el ? el.value : '', hs = foNormalizarHoras(_foData().config.horas);
    if (!foNormalizarHoras([v]).length) { _foToast('Elegí una hora'); return; }
    if (hs.includes(v)) { _foToast('Esa hora ya está'); return; }
    _foNueva = '';
    Foco._guardarHoras(hs.concat(v));
  },
  // Destino del aviso: ventana de Principios > Foco con el chequeo abierto.
  abrirDestino() {
    _foChOpen = true; _foCh = { categoria: null };
    if (window.Principios) window.Principios.abrir('foco');
  },
  // Lo inválido vuelve a lo guardado en el mismo campo, sin redibujar: el cambio llega en medio del toque y el botón tocado desaparecía.
  guardarPantalla(k, v, badInput) {
    const raw = String(v).trim();
    if (badInput || (raw !== '' && foGuardarPantalla(_foData(), k, raw) == null)) {   // pantalla-invalida-sin-redibujar
      const el = document.getElementById('fo-pant-' + k), antes = _foData().pantalla[k];
      if (el) el.value = antes == null ? '' : antes;   // no se borra lo ya cargado
      _foToast('Número de horas inválido'); return;
    }
    if (raw === '') foGuardarPantalla(_foData(), k, '');
    _foSave(); _foToast('Guardado');
  },
};
if (typeof window !== 'undefined') window.Foco = Foco;

// Aviso nocturno: mismo enganche que la Revisión semanal (renderGoals corre en cada arranque post-login) + un repaso cada 5 min
// por si la app queda abierta y cruza las 20:00.
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  const hook = () => {
    if (typeof window.renderGoals !== 'function' || window._foBootHooked) return false;
    window._foBootHooked = true;
    const orig = window.renderGoals;
    window.renderGoals = function () { const r = orig.apply(this, arguments); try { foCheckNudge(); } catch (e) {} return r; };
    return true;
  };
  if (!hook()) document.addEventListener('DOMContentLoaded', hook);
  setInterval(() => { try { if (typeof _appBooted !== 'undefined' && _appBooted) foCheckNudge(); } catch (e) {} }, 300000);
}

// Deep-link del aviso push: '#foco-chequeo' en la URL (app cerrada → openWindow) o mensaje del SW (app abierta).
// Se aplica cuando la app ya arrancó: engancha aplicarAccionPendiente(), que app.js llama al final de _initApp().
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  if (location.hash === FO_DESTINO) { _foPendiente = true; history.replaceState(null, '', location.pathname + location.search); }
  const enganchar = () => {
    const orig = window.aplicarAccionPendiente;
    window.aplicarAccionPendiente = function () {
      if (typeof orig === 'function') orig.apply(this, arguments);
      if (_foPendiente) { _foPendiente = false; Foco.abrirDestino(); }
    };
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', enganchar); else enganchar();
  if (navigator.serviceWorker) navigator.serviceWorker.addEventListener('message', e => {
    const m = e.data;
    if (!m || m.tipo !== 'abrir-destino' || !String(m.url || '').endsWith(FO_DESTINO)) return;
    if (typeof _appBooted !== 'undefined' && _appBooted) Foco.abrirDestino(); else _foPendiente = true;
  });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { foFecha, foLunes, foSumarDias, foGuardarDia, foGuardarPantalla, foPromedio, foDiasValidos, foCruceGrupos, foArmarCruces, foFranjas, foEntrenoDelDia, foHoyCierre, foGuardarChequeo, foNormalizarHoras, foReparto, foNorm, foLimpiarLista, foHoraValida, foParecido, foYaTePaso, foRacha, foMarcasDelDia, foAgendaDelDia, foSincronizarDebo, foUnirDebo };
}
