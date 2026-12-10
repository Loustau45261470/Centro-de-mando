// Radar v2 — P/E adelantado con serie completa (ticket D5): el job guarda `serie_completa` con todo lo que trae la página,
// sin recortar. `serie` (20 trimestres) y la media de 5 años no cambian. Datos INVENTADOS, fetch falso: nunca se pega a Stock Analysis.
'use strict';
const path = require('path');
const { test, expect } = require('./support/fixtures');
const SA = require(path.join(__dirname, '..', 'tools', 'radar-job', 'stockanalysis.js'));

test.beforeEach(({}, testInfo) => { test.skip(testInfo.project.name !== 'chromium-desktop', 'cálculo puro / job con IO falsa: una sola vez'); });

const HOY = '2026-12-10';
// n trimestres terminando el 30/09/2026, del más nuevo al más viejo, con "TTM" al frente (como los trae la página).
function fechas(n) {
  const r = ['TTM'];
  for (let k = 0; k < n; k++) r.push(new Date(Date.UTC(2026, 9 - 3 * k, 0)).toISOString().slice(0, 10));
  return r;
}
// Forward PE inventado: el más viejo 10, 11, 12… y el más nuevo 100 (extremo, igual que radar-sa.spec.js).
const valores = n => { const asc = Array.from({ length: n }, (_, i) => 10 + i); asc[n - 1] = 100; return asc.slice().reverse(); };
// Lo que devuelve parsearRatios: fechas, forward y pe alineados (TTM al frente en los tres).
function parseado(n, fw) {
  return { fechas: fechas(n), forward: [31.25].concat(fw || valores(n)), pe: [40.5].concat(valores(n).map(x => x + 5)) };
}
const emp = (n, fw) => SA.construirEmpresa({ ticker: 'ACME', parseado: parseado(n, fw), hoy: HOY });

// HTML inventado con las mismas claves incrustadas que la página real (datekey / peForward / pe).
function html(n) {
  const f = fechas(n), v = [31.25].concat(valores(n)), p = [40.5].concat(valores(n).map(x => x + 5));
  return `<!doctype html><html><head><title>Acme Test Corp ratios</title></head><body><script>__sveltekit={data:[{type:"data",data:{ratios:{datekey:${JSON.stringify(f)},peForward:${JSON.stringify(v)},pe:${JSON.stringify(p)}}}}]}</script></body></html>`;
}

test.describe('D5 · serie_completa: todo lo que trae la página, sin recortar', () => {
  test('24 trimestres: serie_completa trae los 24 en orden ascendente; serie sigue con los últimos 20', () => {
    const e = emp(24);
    expect(e.serie_completa).toHaveLength(24);
    expect(e.serie_completa[0]).toEqual(['2020-12-31', 10]);
    expect(e.serie_completa[23]).toEqual(['2026-09-30', 100]);
    expect(e.serie).toHaveLength(20);
    expect(e.serie).toEqual(e.serie_completa.slice(-20));
    expect(e.serie[0]).toEqual(['2021-12-31', 14]);
    expect(e.trimestres).toBe(20);
    expect(e.desde).toBe('dic-21');
  });

  test('la media y la mediana de 5 años salen de los 20 de serie, no de serie_completa', () => {
    const e = emp(24);
    const ult20 = e.serie.map(([, v]) => v);
    const media = Math.round((ult20.reduce((s, v) => s + v, 0) / 20) * 100) / 100;
    expect(e.media_5a).toBe(media);
    expect(e.media_5a).not.toBe(Math.round((e.serie_completa.reduce((s, [, v]) => s + v, 0) / 24) * 100) / 100);
  });

  test('30 trimestres: no hay tope, serie_completa tiene los 30', () => {
    const e = emp(30);
    expect(e.serie_completa).toHaveLength(30);
    expect(e.serie).toHaveLength(20);
  });

  test('20 trimestres: serie_completa y serie tienen los mismos puntos', () => {
    const e = emp(20);
    expect(e.serie_completa).toEqual(e.serie);
    expect(e.media_5a).toBe(23.05);
    expect(e.mediana_5a).toBe(19.5);
  });

  test('con menos de 16 trimestres también se guarda serie_completa, sin media de 5 años', () => {
    const e = emp(14);
    expect(e.serie_completa).toHaveLength(14);
    expect(e.media_5a).toBeNull();
    expect(e.media_desde).not.toBeNull();
  });

  test('valores nulos, ≤ 0 o sin dato no entran en serie_completa (mismo filtro que serie)', () => {
    const e = emp(20, valores(20).map((v, i) => (i === 5 ? -3 : i === 6 ? null : v)));
    expect(e.serie_completa).toHaveLength(18);
    expect(e.serie_completa.every(([, v]) => typeof v === 'number' && v > 0)).toBe(true);
    expect(e.serie_completa).toEqual(e.serie);
  });
});

test.describe('D5 · el archivo que escribe el job', () => {
  test('pe-forward-sa.json trae serie_completa de 24 y serie de 20; la página sale por el fetch falso', async () => {
    const fsm = new Map();
    const pedidos = [];
    const fetchFn = async url => { pedidos.push(url); return { status: 200, ok: true, text: async () => html(24) }; };
    const r = await SA.actualizar({
      config: { empresas: [{ ticker: 'ACME' }] },
      leer: n => (fsm.has(n) ? fsm.get(n) : null),
      escribir: (n, t) => fsm.set(n, t),
      fetchFn, hoy: HOY, pausaMs: 0, esperaReintentoMs: 0,
    });
    expect(r.res.ACME).toBe('ok');
    expect(pedidos).toEqual(['https://stockanalysis.com/stocks/acme/financials/ratios/?p=quarterly']);
    const e = JSON.parse(fsm.get(SA.ARCHIVO)).empresas.ACME;
    expect(e.serie_completa).toHaveLength(24);
    expect(e.serie).toHaveLength(20);
    expect(e.serie).toEqual(e.serie_completa.slice(-20));
  });
});
