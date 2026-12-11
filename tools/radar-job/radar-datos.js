#!/usr/bin/env node
'use strict';
// ════════════════════════════════════════════════════════════════════════
// RADAR v2 — job diario de DATOS (mercado + historia). Genérico: no sabe qué empresas existen; las lee de radar-config.json
// que vive en la carpeta de datos (repo PRIVADO). Corre en GitHub Actions de ese repo (workflow radar-datos.yml, en esta carpeta).
//
//   node radar-datos.js --datos <carpeta> [--tickers A,B] [--solo mercado|historia]
//   env SEC_USER_AGENT   obligatorio salvo --solo mercado (la SEC exige identificarse; va como secret del repo privado)
//
// Salida en --datos (por empresa de radar-config.json):
//   mercado-<T>.json   Yahoo: precio, ATH, múltiplos, consenso, revisiones, insiders, institucionales, short, próxima fecha…
//   pares-mercado.json mercado mínimo (precio, P/E TTM, P/E fwd NTM, EV/EBITDA, crecimiento esperado) de los pares que lista radar-manual.json (no son fichas)
//   sector-mercado.json mediana y cuartiles de los múltiplos de cada sector APROBADO de radar-manual.json (D4); reutiliza los resúmenes ya pedidos y solo suma los miembros que faltan
//   historia-<T>.json  SEC (+ Yahoo si la SEC no trae trimestres): serie trimestral, P/E TTM por trimestre, medias a 5/10/15 años
//   precio-<T>.json    cierres diarios (ajustados por splits) desde 2010 o la salida a bolsa; sale del mismo `chart` que ya se baja (cero pedidos nuevos). No corre con --solo mercado
//   tasa-10a.json      rendimiento del bono a 10 años de EE.UU. (^TNX, en %), últimos 10 años; un solo pedido nuevo por corrida completa (sin --tickers ni --solo mercado)
// Reglas: un archivo bueno NUNCA se pisa con uno vacío o con error — si una fuente falla se conserva el anterior y se anota
// `stale_since` (fecha de la primera falla) + `ultimo_error`. Un archivo solo se reescribe si su contenido cambió.
// Pausas: SEC ≤10 pedidos/s (usa ~5/s); Yahoo un ticker a la vez, con reintentos y espera creciente.
// ════════════════════════════════════════════════════════════════════════
const fs = require('fs');
const path = require('path');
const Calc = require('../../radar-calc.js');
const Yahoo = require('./yahoo.js');
const Historia = require('./historia.js');
const Sector = require('./sector.js');

const URL_TICKERS = 'https://www.sec.gov/files/company_tickers.json';
const urlFacts = cik => `https://data.sec.gov/api/xbrl/companyfacts/CIK${String(cik).padStart(10, '0')}.json`;
const dormir = ms => new Promise(r => setTimeout(r, ms));
const jsonEstable = o => JSON.stringify(o, null, 1) + '\n';
// Contenido sin la fecha de la corrida: quita `generado`, la `fecha` de cada campo { valor, fuente, fecha } (sello de cuándo se miró; si el
// valor no cambió no hace falta reescribir) y todo `fecha` igual a `generado`. Así, si solo cambió el día, el archivo no se reescribe y el repo
// no suma un commit diario. Una `fecha` dentro de un valor (fecha de resultados, de un insider) sí cuenta como cambio.
function sinGenerado(o) {
  const dia = o && o.generado;
  const limpiar = v => {
    if (Array.isArray(v)) return v.map(limpiar);
    if (v && typeof v === 'object') { const r = {}; for (const k of Object.keys(v)) { if (k === 'fecha' && (v[k] === dia || 'fuente' in v)) continue; r[k] = limpiar(v[k]); } return r; }
    return v;
  };
  const { generado, ...resto } = o || {};
  return JSON.stringify(limpiar(resto));
}
const msg = e => String((e && e.message) || e).slice(0, 200);

// fetchJson(url) → { status, json }. Reintenta 429/5xx con espera creciente; 404 = { status: 404, json: null }.
function crearFetchJson(userAgent, fetchFn = fetch, esperaMs = 1500) {
  return async function fetchJson(url) {
    let ultimo = null;
    for (let i = 0; i < 4; i++) {
      try {
        const res = await fetchFn(url, { headers: { 'User-Agent': userAgent, Accept: 'application/json' } });
        if (res.status === 404) return { status: 404, json: null };
        if (res.status === 429 || res.status >= 500) { ultimo = new Error('HTTP ' + res.status); await dormir(esperaMs * (i + 1)); continue; }
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return { status: 200, json: await res.json() };
      } catch (e) { ultimo = e; await dormir(esperaMs * (i + 1)); }
    }
    throw ultimo || new Error('sin respuesta');
  };
}

const mercadoValido = m => !!m && m.precio && typeof m.precio.valor === 'number' && isFinite(m.precio.valor);
const historiaValida = h => !!h && Array.isArray(h.trimestres) && h.trimestres.length > 0;

// Escribe `nuevo` si es válido y cambió; si no hay `nuevo` conserva el archivo anterior marcándolo stale. → 'ok' | 'sin_cambios' | 'stale' | 'vacio'
function guardar({ nombre, nuevo, valido, noPeor, error, hoy, leer, escribir, log, serializar = jsonEstable }) {
  let prev = null;
  try { const t = leer(nombre); prev = t ? JSON.parse(t) : null; } catch (_) { prev = null; }
  if (nuevo && valido(nuevo) && prev && valido(prev) && noPeor && !noPeor(prev, nuevo)) { nuevo = null; error = 'los datos nuevos tienen menos historia que los anteriores'; }
  if (nuevo && valido(nuevo)) {
    delete nuevo.stale_since; delete nuevo.ultimo_error;
    if (prev && sinGenerado(prev) === sinGenerado(nuevo)) return 'sin_cambios';
    escribir(nombre, serializar(nuevo));
    return 'ok';
  }
  if (!prev || !valido(prev)) { log(`${nombre}: sin datos y sin archivo previo (${error || 'vacío'})`); return 'vacio'; }
  const marcado = { ...prev, stale_since: prev.stale_since || hoy, ultimo_error: error || 'datos vacíos' };
  if (JSON.stringify(marcado) !== JSON.stringify(prev)) escribir(nombre, serializar(marcado));
  log(`${nombre}: se conserva el anterior (stale desde ${marcado.stale_since}) — ${marcado.ultimo_error}`);
  return 'stale';
}

// ── Series de precios (precio-<T>.json) y tasa a 10 años (tasa-10a.json) ──
const PRECIO_DESDE = '2010-01-01';
const SIMBOLO_TASA = '^TNX';
const FECHA_RE = /^\d{4}-\d{2}-\d{2}$/;
const redondear = (v, d) => Math.round(v * 10 ** d) / 10 ** d;
const cierresValidos = o => !!o && Array.isArray(o.cierres) && o.cierres.length > 0;
// Igual que jsonEstable pero con un par [fecha, valor] por línea en `cierres` (un día nuevo = una línea nueva en el diff de git).
function jsonConCierres(o) {
  const filas = Object.keys(o).map(k => k === 'cierres'
    ? ' "cierres": [\n' + o.cierres.map(c => '  ' + JSON.stringify(c)).join(',\n') + '\n ]'
    : ' ' + JSON.stringify(k) + ': ' + JSON.stringify(o[k]));
  return '{\n' + filas.join(',\n') + '\n}\n';
}
// Un cierre por día (orden ascendente, sin duplicados, solo números > 0) desde `piso`.
function cierresDesde(crudos, piso, decimales) {
  const porFecha = new Map();
  for (const p of crudos || []) if (p && FECHA_RE.test(p.fecha) && p.fecha >= piso && Number.isFinite(p.close) && p.close > 0) porFecha.set(p.fecha, redondear(p.close, decimales));
  return [...porFecha.keys()].sort().map(f => [f, porFecha.get(f)]);
}
// hist = salida de yahoo.precios(t) (la misma que alimenta el ATH). mercado = lo recién parseado de mercado-<T>.json (o null). → { nuevo } | { error }
function construirPrecio({ ticker, hist, mercado, cotizaDesde, hoy, moneda }) {
  if (!hist || !hist.precios || !hist.precios.length) return { error: 'Yahoo sin precios' };
  const piso = [PRECIO_DESDE, cotizaDesde].filter(x => typeof x === 'string' && FECHA_RE.test(x)).sort().pop();
  const cierres = cierresDesde(hist.precios, piso, 4);
  if (!cierres.length) return { error: 'sin cierres desde ' + piso };
  const ult = cierres[cierres.length - 1], pm = mercado && mercado.precio;
  // El último cierre tiene que ser el precio que publica mercado-<T>.json ese mismo día (0,5 %): si no, la serie y el precio no son de la misma foto.
  if (pm && typeof pm.valor === 'number' && pm.valor > 0 && pm.fecha === ult[0] && Math.abs(ult[1] / pm.valor - 1) > 0.005) return { error: `el último cierre (${ult[1]}) no coincide con el precio de mercado (${pm.valor})` };
  return { nuevo: { v: 1, ticker, generado: hoy, moneda: (mercado && mercado.moneda) || moneda || null, ajuste: 'splits', desde: cierres[0][0], cierres } };
}
// hist = yahoo.precios('^TNX'). Yahoo la da en % (4,2 = 4,2 %); si llegara ×10 se divide y se anota. Fuera de 0–20 % no es una tasa: se descarta.
function construirTasa({ hist, hoy }) {
  if (!hist || !hist.precios || !hist.precios.length) return { error: 'Yahoo sin datos de ' + SIMBOLO_TASA };
  const piso = (Number(hoy.slice(0, 4)) - 10) + hoy.slice(4);
  let cierres = cierresDesde(hist.precios, piso, 4);
  if (!cierres.length) return { error: 'sin cierres de ' + SIMBOLO_TASA + ' en los últimos 10 años' };
  let ult = cierres[cierres.length - 1][1], escala = null;
  if (ult > 20 && ult / 10 <= 20) { escala = 10; cierres = cierres.map(([f, v]) => [f, redondear(v / 10, 4)]); ult = cierres[cierres.length - 1][1]; }
  if (!(ult > 0 && ult <= 20)) return { error: `${SIMBOLO_TASA}: el último valor (${ult}) no parece un rendimiento en %` };
  const nuevo = { v: 1, simbolo: SIMBOLO_TASA, generado: hoy, unidad: '%', desde: cierres[0][0], cierres };
  if (escala) nuevo.escala_original = escala;
  return { nuevo };
}

// Todo lo externo se inyecta: yahoo = crearClienteYahoo(...), fetchJson (SEC), leer/escribir (disco), hoy, pausas.
async function procesar({ config, tickers, solo, yahoo, fetchJson, leer, escribir, hoy, log = () => {}, pausaYahooMs = 1500, pausaSecMs = 200 }) {
  const res = { mercado: {}, historia: {} };
  const empresas = ((config && config.empresas) || []).map(e => ({ ...e, ticker: Calc.normalizarTicker(e.ticker) })).filter(e => e.ticker && (!tickers || tickers.includes(e.ticker)));
  if (!empresas.length) throw new Error('radar-config.json no tiene empresas para procesar.');
  const hacerMercado = solo !== 'historia', hacerHistoria = solo !== 'mercado';

  let porTicker = null;       // company_tickers.json de la SEC, se baja una vez
  let secCaida = null;
  if (hacerHistoria) {
    try {
      const l = await fetchJson(URL_TICKERS);
      if (l.status !== 200 || !l.json) throw new Error('company_tickers.json no disponible');
      porTicker = new Map();
      for (const k of Object.keys(l.json)) { const e = l.json[k]; if (e && e.ticker) porTicker.set(String(e.ticker).toUpperCase(), e); }
    } catch (e) { secCaida = msg(e); log('SEC no disponible: ' + secCaida); }
  }

  const resumenes = new Map();   // ticker → resumen de Yahoo de esta corrida (los pares que también son empresas del Radar no se piden dos veces)
  for (const emp of empresas) {
    const t = emp.ticker;
    log(`== ${t}`);
    let resumen = null, hist = null, errMercado = null, errHist = null, errPrecios = null, mercadoNuevo = null;
    if (hacerMercado) try { resumen = await yahoo.resumen(t); resumenes.set(t, resumen); } catch (e) { errMercado = 'Yahoo resumen: ' + msg(e); }
    await dormir(pausaYahooMs / 3);
    try { hist = await yahoo.precios(t); } catch (e) { errPrecios = 'Yahoo precios: ' + msg(e); if (!errMercado) errMercado = errPrecios; hist = null; }

    if (hacerMercado) {
      let nuevo = null;
      if (resumen) { try { nuevo = Yahoo.parsearMercado(resumen, hist, { hoy, financiera: !!emp.financiera }); nuevo.ticker = t; nuevo.generado = hoy; } catch (e) { errMercado = 'parseo: ' + msg(e); } }
      mercadoNuevo = nuevo;
      // Sin precios históricos (chart caído) pero con resumen: se publica sin ATH/drawdown propios, usando el ATH del resumen si lo trae.
      res.mercado[t] = guardar({ nombre: `mercado-${t}.json`, nuevo, valido: mercadoValido, error: errMercado, hoy, leer, escribir, log });
    }

    if (hacerHistoria) {   // precio-<T>.json: la serie de cierres que ya se bajó para el ATH (sin pedidos nuevos a Yahoo)
      let prevP = null; try { const tx = leer(`precio-${t}.json`); prevP = tx ? JSON.parse(tx) : null; } catch (_) { prevP = null; }
      const p = construirPrecio({ ticker: t, hist, mercado: mercadoNuevo, cotizaDesde: emp.cotiza_desde || null, hoy, moneda: prevP && prevP.moneda });
      (res.precio = res.precio || {})[t] = guardar({ nombre: `precio-${t}.json`, nuevo: p.nuevo, valido: cierresValidos, noPeor: (a, n) => n.cierres.length >= a.cierres.length - 2, error: errPrecios || p.error, hoy, leer, escribir, log, serializar: jsonConCierres });
    }

    if (hacerHistoria) {
      let cf = null, cfError = null;
      if (secCaida) cfError = secCaida;
      else {
        try {
          const e = porTicker.get(t);
          if (e) {
            await dormir(pausaSecMs);
            const r = await fetchJson(urlFacts(e.cik_str));
            if (r.status === 200) cf = r.json;
          }
        } catch (e) { cfError = 'SEC: ' + msg(e); }
      }
      let nuevo = null;
      if (cfError) errHist = cfError;
      else if (!hist || !hist.precios || !hist.precios.length) errHist = errMercado || 'Yahoo sin precios';
      else {
        try {
          // La serie trimestral de Yahoo se pide siempre: completa EPS y los insumos de ROIC/rotación/cobertura que la SEC no trae, reemplaza el EPS de los Q4 derivados y, si la SEC no alcanza (<12 trimestres), aporta los trimestres.
          const splits = hist.splits || [];
          const secQs = cf ? Historia.serieSec(cf, splits) : [];
          const nSec = secQs.length;
          let filas = [];
          { try { await dormir(pausaYahooMs / 3); filas = await yahoo.trimestralesYahoo(t); } catch (e) { log(`  ${t}: serie trimestral de Yahoo no disponible (${msg(e)})`); } }
          nuevo = Historia.construirHistoria({ ticker: t, cf, yahooFilas: filas, hist, cotizaDesde: emp.cotiza_desde || null, hoy });
        } catch (e) { errHist = 'cálculo: ' + msg(e); }
      }
      res.historia[t] = guardar({ nombre: `historia-${t}.json`, nuevo, valido: historiaValida, noPeor: (p, n) => n.trimestres.length >= p.trimestres.length - 2, error: errHist, hoy, leer, escribir, log });
    }
    log(`  mercado: ${res.mercado[t] || '-'} · historia: ${res.historia[t] || '-'}`);
    await dormir(pausaYahooMs);
  }
  if (hacerMercado && !tickers) {
    const p = await procesarPares({ config, resumenes, yahoo, leer, escribir, hoy, log, pausaYahooMs }); if (p) res.pares = p;
    const s = await procesarSector({ config, resumenes, yahoo, leer, escribir, hoy, log, pausaYahooMs }); if (s) res.sector = s;
  }
  if (hacerHistoria && !tickers) res.tasa = await procesarTasa({ yahoo, leer, escribir, hoy, log });
  return res;
}

// tasa-10a.json: el rendimiento del bono a 10 años (^TNX) por el mismo `chart` que los precios. Si Yahoo falla se conserva el anterior (stale_since).
async function procesarTasa({ yahoo, leer, escribir, hoy, log }) {
  let r;
  try { r = construirTasa({ hist: await yahoo.precios(SIMBOLO_TASA), hoy }); } catch (e) { r = { error: 'Yahoo ' + SIMBOLO_TASA + ': ' + msg(e) }; }
  return guardar({ nombre: 'tasa-10a.json', nuevo: r.nuevo, valido: cierresValidos, noPeor: (a, n) => n.cierres.length >= a.cierres.length - 5, error: r.error, hoy, leer, escribir, log, serializar: jsonConCierres });
}

// pares-mercado.json: un solo archivo con el mercado mínimo de los tickers de pares de radar-manual.json (dos a cuatro comparables por empresa).
// Si un par falla se conserva su entrada anterior marcada stale_since; si nunca existió, no aparece (la ficha dice que falta).
function paresDe(manual) {
  const set = new Set();
  const emps = (manual && manual.empresas) || {};
  for (const k of Object.keys(emps)) for (const p of (emps[k] && Array.isArray(emps[k].pares) ? emps[k].pares : [])) { const t = Calc.normalizarTicker(p); if (t) set.add(t); }
  return [...set].sort();
}
function leerManual(leer) {
  try { const t = leer('radar-manual.json'); return t ? JSON.parse(t) : null; } catch (_) { return null; }
}
// Tickers que son bancos/financieras: los de radar-config.json con `financiera` + `financieras_pares` de radar-manual.json (ausente → solo los de la config).
function financierasDe(config, manual) {
  const s = new Set(((config && config.empresas) || []).filter(e => e.financiera).map(e => Calc.normalizarTicker(e.ticker)));
  for (const t of (manual && Array.isArray(manual.financieras_pares) ? manual.financieras_pares : [])) { const n = Calc.normalizarTicker(t); if (n) s.add(n); }
  return s;
}
async function procesarPares({ config, resumenes, yahoo, leer, escribir, hoy, log, pausaYahooMs }) {
  const manual = leerManual(leer);
  const lista = paresDe(manual);
  if (!lista.length) return null;
  let prev = null;
  try { const t = leer('pares-mercado.json'); prev = t ? JSON.parse(t) : null; } catch (_) { prev = null; }
  const financieras = financierasDe(config, manual);
  const empresas = {}; let errores = 0;
  for (const t of lista) {
    let resumen = resumenes.get(t) || null;
    if (!resumen) { try { resumen = await yahoo.resumen(t); await dormir(pausaYahooMs); } catch (e) { log(`  par ${t}: ${msg(e)}`); } resumenes.set(t, resumen); }   // se guarda (también el null) para que el sector no lo pida de nuevo
    let par = null;
    if (resumen) { try { par = Yahoo.parsearPar(resumen, { hoy, financiera: financieras.has(t) }); } catch (e) { log(`  par ${t}: parseo ${msg(e)}`); } }
    if (par && par.precio && typeof par.precio.valor === 'number') empresas[t] = par;
    else { errores++; const ant = prev && prev.empresas && prev.empresas[t]; if (ant) empresas[t] = { ...ant, stale_since: ant.stale_since || hoy }; }
  }
  return guardar({ nombre: 'pares-mercado.json', nuevo: { v: 1, generado: hoy, empresas }, valido: p => !!p && !!p.empresas && Object.keys(p.empresas).length > 0, error: errores ? `${errores} par(es) sin datos` : 'sin datos de pares', hoy, leer, escribir, log });
}

// sector-mercado.json (D4): estadística de los múltiplos de los sectores APROBADOS de radar-manual.json. Reutiliza los resúmenes ya pedidos (empresas y pares);
// solo pide los miembros que faltan, con la misma pausa. Sin `sectores` aprobados no escribe nada. Si ningún miembro responde se conserva el archivo anterior (stale_since).
async function procesarSector({ config, resumenes, yahoo, leer, escribir, hoy, log, pausaYahooMs }) {
  const manual = leerManual(leer);
  const sectores = Sector.sectoresAprobados(manual);
  if (!sectores.length) return null;
  const financieras = financierasDe(config, manual);
  const datos = new Map();
  for (const t of Sector.tickersDe(sectores)) {
    let resumen = null;
    if (resumenes.has(t)) resumen = resumenes.get(t);
    else { try { resumen = await yahoo.resumen(t); } catch (e) { log(`  sector ${t}: ${msg(e)}`); } resumenes.set(t, resumen); await dormir(pausaYahooMs); }
    let m = null;
    if (resumen) { try { m = Sector.miembroDe(resumen, { hoy, financiera: financieras.has(t) }); } catch (e) { log(`  sector ${t}: parseo ${msg(e)}`); } }
    datos.set(t, m);
  }
  let prev = null;
  try { const t = leer('sector-mercado.json'); prev = t ? JSON.parse(t) : null; } catch (_) { prev = null; }
  const r = Sector.construirSectorMercado({ manual, datos, prev, hoy });
  const sinMiembros = !r.frescos;
  return guardar({ nombre: 'sector-mercado.json', nuevo: sinMiembros ? null : r.nuevo, valido: Sector.sectorValido, error: sinMiembros ? 'ningún miembro de los sectores respondió' : null, hoy, leer, escribir, log });
}

// `malos` = archivos sin actualizar de CUALQUIER fuente (mercado, historia, precio, tasa, sector): solo alimenta el ::warning::.
// `todosMalos` (lo que tira «Ninguna fuente respondió») se decide SOLO con mercado + historia, como antes de D4: precio, tasa, sector y pares nunca cambian el código de salida.
function contarResultados(r) {
  const malo = v => v === 'stale' || v === 'vacio';
  const nucleo = [...Object.values(r.mercado), ...Object.values(r.historia)];
  const otros = [...Object.values(r.precio || {}), ...(r.tasa ? [r.tasa] : []), ...(r.sector ? [r.sector] : [])];
  return { malos: [...nucleo, ...otros].filter(malo).length, todosMalos: nucleo.length > 0 && nucleo.every(malo) };
}

async function main(argv, env) {
  const arg = n => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
  const dir = arg('--datos');
  if (!dir || !fs.existsSync(dir)) throw new Error('Falta --datos <carpeta del repo de datos>.');
  const solo = arg('--solo');
  if (solo && solo !== 'mercado' && solo !== 'historia') throw new Error('--solo admite "mercado" o "historia".');
  const ua = env.SEC_USER_AGENT;
  if (solo !== 'mercado' && (!ua || !/\S+@\S+|\S+\s+\S+/.test(ua))) throw new Error('Falta el secret SEC_USER_AGENT (la SEC exige un User-Agent con nombre y contacto).');
  let tickers = null;
  const t = (arg('--tickers') || '').trim();
  if (t) { tickers = t.split(',').map(x => Calc.normalizarTicker(x)).filter(Boolean); if (!tickers.length) throw new Error('--tickers no trae ningún ticker válido.'); }
  const leer = n => { try { return fs.readFileSync(path.join(dir, n), 'utf8'); } catch (_) { return null; } };
  const escribir = (n, txt) => fs.writeFileSync(path.join(dir, n), txt);
  const cfgTxt = leer('radar-config.json');
  if (!cfgTxt) throw new Error('No hay radar-config.json en ' + dir);
  const config = JSON.parse(cfgTxt);

  const YF = require('yahoo-finance2');
  const yf = new (YF.default || YF)({ suppressNotices: ['yahooSurvey'] });
  const yahoo = Yahoo.crearClienteYahoo(yf, { log: m => console.log(m) });
  const hoy = new Date().toISOString().slice(0, 10);
  const r = await procesar({ config, tickers, solo, yahoo, fetchJson: crearFetchJson(ua || 'sin-user-agent'), leer, escribir, hoy, log: m => console.log(m) });

  const cuenta = o => Object.values(o).reduce((a, v) => (a[v] = (a[v] || 0) + 1, a), {});
  console.log('Resumen mercado:', JSON.stringify(cuenta(r.mercado)), '· historia:', JSON.stringify(cuenta(r.historia)), r.pares ? '· pares: ' + r.pares : '', r.precio ? '· precio: ' + JSON.stringify(cuenta(r.precio)) : '', r.tasa ? '· tasa: ' + r.tasa : '', r.sector ? '· sector: ' + r.sector : '');
  const { malos, todosMalos } = contarResultados(r);
  if (malos) console.log(`::warning::${malos} archivo(s) sin actualizar (se conservó el anterior o no existe).`);
  if (todosMalos) throw new Error('Ninguna fuente respondió: no se actualizó nada.');
}

if (require.main === module) main(process.argv.slice(2), process.env).catch(e => { console.error('::error::' + e.message); process.exit(1); });
module.exports = { procesar, procesarPares, procesarSector, procesarTasa, paresDe, financierasDe, contarResultados, construirPrecio, construirTasa, jsonConCierres, guardar, crearFetchJson, mercadoValido, historiaValida, urlFacts, main };
