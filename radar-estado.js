'use strict';
// ════════════════════════════════════════════════════════════════════════
// RADAR — ESTADO DEL USUARIO (S.radar.reglas / S.radar.siguiendo y el «Agendar» de resultados en S.reminders.finanzas).
// Script clásico: usa los globales de app.js (`S`, `saveState`) y `RadarCalc.normalizarTicker` (radar-calc.js, cargado antes).
// Contrato: specs/radar-a-v3.md §2 y §2.1. Todo setter llama a saveState(); los getters no escriben nunca.
// Los setters rellenan lo que falte (`S.radar` entero, `reglas`, `siguiendo`, `S.reminders.finanzas`): _applyRemoteState solo
// completa el primer nivel de S, así que tras un estado remoto viejo esas subclaves pueden no existir. Nunca se reemplaza `S.radar`
// ni se toca `items`.
// «Agendar» NO vive en S.radar: es un recordatorio de finanzas con id 'rd-res-<T>-<YYYY-MM-DD>' (aparece solo en CMDeadlines.collect).
// ════════════════════════════════════════════════════════════════════════
(function (root) {
  const MULT = ['pe', 'pef', 'ps', 'pebit', 'pocf', 'pf', 'ev', 'evs', 'ey', 'fy'];
  const VENTANA = ['1A', '3A', '5A', '10A', 'max'];
  const TRAMO = ['bajo', 'prom', 'alto'];
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const PREF = 'rd-res-';

  // Ticker normalizado (mayúsculas, '.' → '-') con la función única de radar-calc.js; null si no es un ticker válido.
  function norm(t) {
    const C = root.RadarCalc || (typeof require === 'function' ? require('./radar-calc.js') : null);
    if (!C || typeof C.normalizarTicker !== 'function') throw new Error('RadarEstado necesita radar-calc.js cargado antes');
    return C.normalizarTicker(t);
  }
  function normOrThrow(t) { const T = norm(t); if (!T) throw new Error('ticker inválido'); return T; }
  function hoy() { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }

  // Rellena (solo en setters) el camino hasta S.radar[clave] sin reemplazar nada que ya exista.
  function asegurar(clave) {
    S.radar = S.radar || {};
    S.radar[clave] = S.radar[clave] || {};
    return S.radar[clave];
  }
  function leer(clave) { return (S.radar && S.radar[clave]) || null; }

  // ── Reglas (valor justo elegido en Valuación) ──
  function regla(t) {
    const T = norm(t); if (!T) return null;
    const r = leer('reglas'); const x = r && r[T];
    return x ? Object.assign({}, x) : null;
  }
  function setRegla(t, r) {
    const T = normOrThrow(t);
    if (!r || MULT.indexOf(r.mult) < 0 || VENTANA.indexOf(r.ventana) < 0 || TRAMO.indexOf(r.tramo) < 0) throw new Error('regla inválida');
    const desde = typeof r.desde === 'string' && ISO.test(r.desde) ? r.desde : hoy();
    asegurar('reglas')[T] = { mult: r.mult, ventana: r.ventana, tramo: r.tramo, desde };
    saveState();
  }
  function borrarRegla(t) {
    const T = normOrThrow(t);
    const r = asegurar('reglas'); delete r[T];
    saveState();
  }

  // ── Siguiendo (estrella de la barra fija) ──
  function siguiendo(t) {
    const T = norm(t); if (!T) return false;
    const s = leer('siguiendo'); return !!(s && s[T]);
  }
  // `quiero` = lo que pidió el botón tocado (lo que muestra pudo quedar viejo por el otro equipo): si ya está así, no se toca.
  function toggleSiguiendo(t, quiero) {
    const T = normOrThrow(t);
    const s = asegurar('siguiendo');
    const nuevo = quiero === undefined ? !s[T] : !!quiero;
    if (!!s[T] === nuevo) return nuevo;
    if (nuevo) s[T] = { desde: hoy() }; else delete s[T];
    saveState();
    return nuevo;
  }

  // ── Agendar la fecha de resultados (recordatorio de finanzas) ──
  // Coincidencia exacta 'rd-res-<T>-<fecha>': el prefijo solo no alcanza ('BRK' vs 'BRK-B' comparten 'rd-res-BRK-').
  function esDe(T, r) {
    if (!r || typeof r.id !== 'string' || r.id.indexOf(PREF + T + '-') !== 0) return null;
    const f = r.id.slice((PREF + T + '-').length);
    return ISO.test(f) ? f : null;
  }
  function agendado(t, fechaActual) {
    const T = norm(t); if (!T) return null;
    const lista = S.reminders && S.reminders.finanzas;
    if (!Array.isArray(lista)) return null;
    for (let i = 0; i < lista.length; i++) {
      const f = esDe(T, lista[i]);
      if (f) return { id: lista[i].id, fecha: f, cambio: !!fechaActual && fechaActual !== f };
    }
    return null;
  }
  function agendar(t, fecha, nombre) {
    const T = normOrThrow(t);
    if (typeof fecha !== 'string' || !ISO.test(fecha)) throw new Error('fecha inválida');
    S.reminders = S.reminders || {};
    const previos = Array.isArray(S.reminders.finanzas) ? S.reminders.finanzas : [];
    const id = PREF + T + '-' + fecha;
    const item = { id, title: 'Resultados de ' + (nombre || T), datetime: fecha + 'T09:00', priority: 'medium', origen: 'radar' };
    S.reminders.finanzas = previos.filter(r => !esDe(T, r)).concat([item]);   // reemplaza cualquier 'rd-res-<T>-*': nunca se duplica
    saveState();
    return { id, fecha };
  }
  function desagendar(t) {
    const T = normOrThrow(t);
    S.reminders = S.reminders || {};
    S.reminders.finanzas = (Array.isArray(S.reminders.finanzas) ? S.reminders.finanzas : []).filter(r => !esDe(T, r));
    saveState();
  }

  root.RadarEstado = { regla, setRegla, borrarRegla, siguiendo, toggleSiguiendo, agendado, agendar, desagendar };
})(typeof window !== 'undefined' ? window : globalThis);
