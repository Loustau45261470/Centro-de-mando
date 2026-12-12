// Tarjeta «Tendencias» de Finanzas: además de Patrimonio, Gasto diario, Balance del mes y Hábitos de finanzas suma
// «Ingreso» (lo ingresado en los últimos 30 días) y «Rendimiento de cartera» (últimos 30 días, en pesos, desde la serie diaria que calcula IOL).
// Quedan 6 filas = 2×3. La serie vive en el archivo privado rendimiento-iol.json (Worker /datos/…): acá el Worker se simula con page.route
// y nunca se llama a un servicio real. Datos inventados SOLO en memoria (saveState no corre).
'use strict';
const fs = require('fs');
const { test, expect } = require('./support/fixtures');
const SHOTS = process.env.TENDFIN_SHOTS || '';
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization' };

const sembrar = (page, conIngresos = true) => page.evaluate((conIng) => {
  const hoy = getActiveDate(), R = CMReportes, dia = (n) => R.repSumarDias(hoy, -n);
  const tx = (id, n, type, amount, extra) => Object.assign({ id, date: dia(n), name: id, type, amount, currency: 'ARS', category: type === 'income' ? 'salary' : 'food' }, extra || {});
  // Últimos 30 días (dia(29)..hoy): ingresos 1.000.000 (dia 3) + 500.000 (dia 20); gastos 300.000 (dia 5) + 100.000 (dia 25).
  // 30 días previos (dia(59)..dia(30)): ingreso 800.000, gasto 400.000. Un registro viejo (dia 62) hace que exista historia antes de ese tramo.
  // No son ingreso de verdad: una venta de cartera (category invest), un ingreso en USD y un reintegro.
  const t = [tx('zg1', 5, 'expense', 300000), tx('zg2', 25, 'expense', 100000), tx('zgp', 58, 'expense', 400000), tx('zgv', 62, 'expense', 1000)];
  if (conIng) t.push(tx('zi1', 3, 'income', 1000000), tx('zi2', 20, 'income', 500000), tx('zip', 58, 'income', 800000),
    tx('zinv', 2, 'income', 777777, { category: 'invest' }), tx('zusd', 4, 'income', 5000, { currency: 'USD' }), tx('zref', 6, 'income', 100000, { refundOf: 'zg1' }));
  S.transactions = t; S.cardCharges = []; S.nwHistory = [];
  S.habitTrackers = { vida: [], finanzas: [{ id: 'hf1', name: 'hf1', days: { [dia(1)]: 'done' } }], salud: [], conocimiento: [], ia: [] };
  S.sleepLog = {}; S.pomodoroHistory = [];
  _auth.currentUser.getIdToken = async () => 'token-de-prueba';
  return { hoy };
}, conIngresos);

// Serie ARS inventada: un punto por día, n días atrás → r = (100 − n) × 0,001 (acumulado ponderado por tiempo, fracción). Hasta `corta` días de historia.
const serie = (page, { dias = 100, ultimo = 0 } = {}) => page.evaluate(([d, u]) => {
  const hoy = getActiveDate(), puntos = [];
  for (let n = d; n >= u; n--) puntos.push([CMReportes.repSumarDias(hoy, -n), Math.round((100 - n) * 1) / 1000]);
  return { v: 1, generado: hoy + 'T09:00:00Z', desde: puntos[0][0], ARS: { desde: puntos[0][0], hasta: puntos[puntos.length - 1][0], twr: puntos[puntos.length - 1][1], puntos } };
}, [dias, ultimo]);
// Simula el Worker: /datos/rendimiento-iol.json con el cuerpo/estado dado. Devuelve el contador de llamadas.
const worker = async (page, resp) => {
  const ctl = { llamadas: 0 };
  await page.route('**/cdm-push-worker.tobiasloustau11.workers.dev/**', async (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS });
    if (new URL(r.request().url()).pathname === '/datos/rendimiento-iol.json') {
      ctl.llamadas++;
      return r.fulfill({ status: resp.status, contentType: 'application/json', headers: CORS, body: JSON.stringify(resp.body) });
    }
    return r.fulfill({ status: 404, contentType: 'application/json', headers: CORS, body: JSON.stringify({ error: 'not_found' }) });
  });
  return ctl;
};
const ir = async (page, tab) => { await page.click(`.nav-btn[data-tab="${tab}"]`); await expect(page.locator(`#tab-${tab}`)).toHaveClass(/active/); await page.waitForTimeout(400); };
const fila = (page, k) => page.locator(`#tend-finanzas .tend-row[data-k="${k}"]`);
// Sin nota bajo la tarjeta: cada nombre de fila lleva su explicación como tooltip nativo (title) = la descripción de esa fila.
async function titulos(page, sec) {
  await expect(page.locator('.tend-nota'), 'ya no hay nota bajo ninguna tarjeta').toHaveCount(0);
  const r = await page.evaluate((k) => {
    const card = document.getElementById('tend-' + k);
    return [...card.querySelectorAll('.tend-lbl')].map((e, i) => ({ lbl: e.textContent, title: e.getAttribute('title'), desc: card._tend.filas[i].desc }));
  }, sec);
  expect(r.length).toBeGreaterThan(0);
  for (const x of r) { expect(x.title, x.lbl + ': title no vacío').toBeTruthy(); expect(x.title, x.lbl + ': title = descripción de la fila').toBe(x.desc); }
  return r;
}

const claves = (page) => page.evaluate(() => [...document.querySelectorAll('#tend-finanzas .tend-row')].map((r) => r.dataset.k));
const pts = (page, k) => page.evaluate((kk) => document.getElementById('tend-finanzas')._tend.filas.find((r) => r.k === kk).pts.map((p) => ({ d: p.d, v: p.v, tip: p.tip })), k);

test.describe('Tendencias de Finanzas: Ingreso y Rendimiento de cartera', () => {
  test('aparecen las 2 filas nuevas (6 en total); Ingreso = suma de ingresos de los 30 días; Rendimiento = 30 días de la serie de IOL', async ({ cmPage: page, consoleErrors }) => {
    test.setTimeout(90000);
    await page.waitForTimeout(2800);
    await sembrar(page);
    const ctl = await worker(page, { status: 200, body: await serie(page) });
    await ir(page, 'finanzas');
    await expect(fila(page, 'ren').locator('.tend-val')).toHaveText('+2,80%');   // espera a que llegue la serie
    expect(await claves(page)).toEqual(['pat', 'bal', 'ing', 'gas', 'ren', 'habf']);
    await expect(page.locator('#tend-finanzas .tend-rows')).toHaveAttribute('data-n', '6');
    await page.locator('#tend-finanzas').scrollIntoViewIfNeeded();
    await page.waitForTimeout(1500);

    // Ingreso: 1.000.000 + 500.000 (no cuentan la venta de cartera, el ingreso en USD ni el reintegro); vs 800.000 de los 30 días previos
    await expect(fila(page, 'ing').locator('.tend-lbl')).toHaveText('Ingreso');
    await expect(fila(page, 'ing').locator('.tend-val')).toHaveText('$1.500.000');
    await expect(fila(page, 'ing').locator('.tend-dl')).toContainText('+$700.000');
    await expect(fila(page, 'ing').locator('.tend-dl')).toContainText('vs 30 días previos');
    await expect(fila(page, 'ing').locator('.tend-dl')).toHaveClass(/ok/);
    await expect(fila(page, 'ing').locator('canvas')).toHaveCount(1);
    const p = await pts(page, 'ing');
    expect(p.length, 'un punto por día').toBe(30);
    expect(p[p.length - 1].v, 'el último punto es el total del período').toBe(1500000);
    expect(p.every((q, i) => i === 0 || q.v >= p[i - 1].v), 'acumulado: nunca baja').toBe(true);
    expect(p[0].v, 'antes del primer ingreso, 0 (acumulado del período)').toBe(0);
    // el número es el de la cuenta de Reportes (misma regla de qué es un ingreso)
    expect(await page.evaluate(() => { const R = CMReportes, hoy = getActiveDate(); return S.transactions.filter((t) => _repEsIngreso(t) && t.date >= R.repSumarDias(hoy, -29) && t.date <= hoy).reduce((s, t) => s + t.amount, 0); })).toBe(1500000);

    // Rendimiento de cartera: r(n días atrás) = (100 − n) × 0,001. A mano: inicio = hace 30 días (r = 0,070), hoy r = 0,100 → 1,100 / 1,070 − 1 = 2,8037 %.
    // 30 días previos: de r(60) = 0,040 a r(30) = 0,070 → 1,070 / 1,040 − 1 = 2,8846 % → −0,08 puntos (se muestra «−0,1 puntos»).
    await expect(fila(page, 'ren').locator('.tend-lbl')).toContainText('Rendimiento');
    await expect(fila(page, 'ren').locator('.tend-val')).toHaveText('+2,80%');
    await expect(fila(page, 'ren').locator('.tend-dl')).toContainText('−0,1 puntos');
    await expect(fila(page, 'ren').locator('.tend-dl')).toContainText('vs 30 días previos');
    await expect(fila(page, 'ren').locator('.tend-dl')).toHaveClass(/mal/);
    await expect(fila(page, 'ren').locator('canvas')).toHaveCount(1);
    const r = await pts(page, 'ren');
    expect(r.length, 'un punto por día de los 30').toBe(30);
    expect(r[r.length - 1].v).toBeCloseTo((1.1 / 1.07 - 1) * 100, 6);
    expect(r[0].v, 'primer día: r(29) = 0,071 sobre el inicio 0,070').toBeCloseTo((1.071 / 1.07 - 1) * 100, 6);
    expect(r[r.length - 1].tip).toMatch(/· \+2,80% en pesos$/);
    // una sola lectura del archivo, aunque se vuelva a entrar a la sección (nada de bucles de pintado)
    await ir(page, 'vida'); await ir(page, 'finanzas');
    await page.waitForTimeout(800);
    expect(ctl.llamadas, 'el archivo se pide una vez').toBe(1);
    await expect(fila(page, 'ren').locator('.tend-val')).toHaveText('+2,80%');

    // lo que ya estaba sigue ahí, sin repetir métricas, y cada una explica de dónde sale (la de rendimiento aclara «en pesos»)
    const labels = await page.evaluate(() => [...document.querySelectorAll('#tend-finanzas .tend-lbl')].map((e) => e.textContent));
    expect(labels).toEqual(['Patrimonio', 'Balance del mes', 'Ingreso', 'Gasto diario', 'Rendimiento de cartera', 'Hábitos de finanzas']);
    const tt = await titulos(page, 'finanzas');
    expect(tt.map((x) => x.lbl)).toEqual(labels);
    const nota = tt.map((x) => x.title).join(' ');
    expect(tt.find((x) => x.lbl === 'Rendimiento de cartera').title).toContain('en pesos');
    expect(nota).not.toMatch(/delta|granularidad|KPI|D5|twr/i);
    // al pasar el mouse: fecha y valor
    const cv = fila(page, 'ren').locator('canvas');
    await cv.scrollIntoViewIfNeeded();
    const cb = await cv.boundingBox();
    // el valor solo aparece cuando el dibujo terminó: se espera ese estado, no un instante fijo
    await expect.poll(async () => {
      await page.mouse.move(cb.x + cb.width * 0.6, cb.y + cb.height / 2 + 1); await page.mouse.move(cb.x + cb.width * 0.6, cb.y + cb.height / 2);
      return page.evaluate(() => document.getElementById('tend-finanzas')._tend.tip);
    }, { message: 'fecha y rendimiento al pasar el mouse', timeout: 8000 }).toMatch(/^\d{1,2} [a-z]{3} · \+\d,\d{2}% en pesos$/);
    await page.mouse.move(2, 2);
    expect(consoleErrors).toEqual([]);
  });

  test('sin ingresos y sin serie de IOL: las filas lo dicen, sin $0 ni 0 % inventados ni gráfico; la tarjeta sigue entera (5 filas sin hábitos)', async ({ cmPage: page, consoleErrors }) => {
    test.setTimeout(60000);
    await page.waitForTimeout(2800);
    await sembrar(page, false);
    await page.evaluate(() => { S.habitTrackers.finanzas = []; });
    await worker(page, { status: 500, body: { error: 'caido' } });   // el archivo no llega
    await ir(page, 'finanzas');
    await expect(fila(page, 'ren').locator('.tend-vacio')).toHaveText('Todavía no llegó la serie de IOL');
    expect(await claves(page)).toEqual(['pat', 'bal', 'ing', 'gas', 'ren']);
    await expect(fila(page, 'ing').locator('.tend-vacio')).toHaveText('No hay ingresos registrados en los últimos 30 días');
    await expect(fila(page, 'ing').locator('.tend-val')).toHaveText('—');
    await expect(fila(page, 'ing').locator('canvas')).toHaveCount(0);
    await expect(fila(page, 'ren').locator('.tend-val')).toHaveText('—');
    await expect(fila(page, 'ren').locator('canvas')).toHaveCount(0);
    const txt = await page.locator('#tend-finanzas .tend-rows').innerText();
    expect(txt).not.toContain('$0');
    for (const k of ['ing', 'ren']) expect(await fila(page, k).innerText(), k + ': sin 0 % inventado').not.toMatch(/(^|\s)[+−-]?0(,0+)?%/);
    await expect(fila(page, 'gas').locator('.tend-val')).not.toHaveText('—');   // lo demás sigue funcionando
    expect(consoleErrors.filter((e) => !/Failed to load resource/.test(e))).toEqual([]);
  });

  test('serie de IOL que no cubre 30 días o está vencida: no se inventa el rendimiento', async ({ cmPage: page, consoleErrors }) => {
    test.setTimeout(60000);
    await page.waitForTimeout(2800);
    await sembrar(page);
    await worker(page, { status: 200, body: await serie(page, { dias: 12 }) });   // solo 12 días de historia
    await ir(page, 'finanzas');
    await expect(fila(page, 'ren').locator('.tend-vacio')).toHaveText('La serie de IOL todavía no cubre los últimos 30 días');
    await expect(fila(page, 'ren').locator('.tend-val')).toHaveText('—');
    await expect(fila(page, 'ren').locator('canvas')).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
  });

  test('serie vencida (último dato de hace 20 días): lo avisa en vez de mostrar un número viejo como si fuera de hoy', async ({ cmPage: page, consoleErrors }) => {
    test.setTimeout(60000);
    await page.waitForTimeout(2800);
    await sembrar(page);
    await worker(page, { status: 200, body: await serie(page, { dias: 120, ultimo: 20 }) });
    await ir(page, 'finanzas');
    await expect(fila(page, 'ren').locator('.tend-vacio')).toContainText('La serie de IOL no está al día');
    await expect(fila(page, 'ren').locator('.tend-val')).toHaveText('—');
    expect(consoleErrors).toEqual([]);
  });

  test('6 filas: 1280 = 2 columnas × 3 filas parejas, 390 = una columna sin scroll horizontal; sin historia anterior no se inventa la comparación', async ({ cmPage: page, consoleErrors }) => {
    test.setTimeout(90000);
    await page.waitForTimeout(2800);
    await sembrar(page);
    // sin registros anteriores a los 30 días previos: no hay con qué comparar el ingreso
    await page.evaluate(() => { S.transactions = S.transactions.filter((t) => t.date >= CMReportes.repSumarDias(getActiveDate(), -29)); });
    await worker(page, { status: 200, body: await serie(page, { dias: 45 }) });   // 45 días de historia: cubre 30, no los 30 previos
    await ir(page, 'finanzas');
    await expect(fila(page, 'ing').locator('.tend-val')).toHaveText('$1.500.000');
    await expect(fila(page, 'ing').locator('.tend-dl')).toContainText('sin datos de los 30 días previos');
    await expect(fila(page, 'ren').locator('.tend-val')).toHaveText('+2,80%');
    await expect(fila(page, 'ren').locator('.tend-dl')).toContainText('sin datos de los 30 días previos');
    await sembrar(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await ir(page, 'vida'); await ir(page, 'finanzas');
    await page.locator('#tend-finanzas').scrollIntoViewIfNeeded();
    await page.waitForTimeout(2500);
    const cajas = () => page.evaluate(() => [...document.querySelectorAll('#tend-finanzas .tend-row')].map((r) => { const b = r.getBoundingClientRect(); return { l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom), w: Math.round(b.width), h: Math.round(b.height) }; }));
    let c = await cajas();
    expect(c.length).toBe(6);
    expect(new Set(c.map((x) => x.l)).size, '2 columnas').toBe(2);
    expect(new Set(c.map((x) => x.t)).size, '3 filas').toBe(3);
    expect(Math.abs(c[0].w - c[1].w), 'celdas parejas').toBeLessThanOrEqual(1);
    expect(Math.abs(c[0].r - c[1].l), 'sin hueco entre columnas').toBeLessThanOrEqual(1);
    expect(Math.abs(c[0].b - c[2].t), 'sin hueco entre filas').toBeLessThanOrEqual(1);
    expect(Math.abs(c[2].b - c[4].t), 'sin hueco entre filas').toBeLessThanOrEqual(1);
    const bordes = await page.evaluate(() => [...document.querySelectorAll('#tend-finanzas .tend-row')].map((r) => { const s = getComputedStyle(r); return [s.borderLeftWidth, s.borderTopWidth]; }));
    expect(bordes).toEqual([['0px', '0px'], ['1px', '0px'], ['0px', '1px'], ['1px', '1px'], ['0px', '1px'], ['1px', '1px']]);
    // el rótulo largo no se corta
    expect(await page.evaluate(() => [...document.querySelectorAll('#tend-finanzas .tend-lbl')].every((e) => e.scrollWidth <= e.clientWidth + 1)), 'rótulos completos a 1280').toBe(true);
    let s = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
    expect(s.sw).toBeLessThanOrEqual(s.iw);
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.locator('#tend-finanzas').screenshot({ path: `${SHOTS}/finanzas-1280.png` }); }

    await page.setViewportSize({ width: 390, height: 844 });
    await ir(page, 'vida'); await ir(page, 'finanzas');
    await page.locator('#tend-finanzas').scrollIntoViewIfNeeded();
    await page.waitForTimeout(2500);
    c = await cajas();
    expect(c.length).toBe(6);
    expect(new Set(c.map((x) => x.l)).size, 'una columna').toBe(1);
    for (let i = 1; i < c.length; i++) expect(Math.abs(c[i].t - c[i - 1].b), 'apiladas sin hueco').toBeLessThanOrEqual(1);
    expect(await page.evaluate(() => [...document.querySelectorAll('#tend-finanzas .tend-lbl')].every((e) => e.scrollWidth <= e.clientWidth + 1)), 'rótulos completos a 390 (bajan de línea, no se cortan)').toBe(true);
    s = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth, r: document.getElementById('tend-finanzas').getBoundingClientRect().right }));
    expect(s.sw).toBeLessThanOrEqual(s.iw); expect(s.r).toBeLessThanOrEqual(390);
    if (SHOTS) await page.locator('#tend-finanzas').screenshot({ path: `${SHOTS}/finanzas-390.png` });
    expect(consoleErrors).toEqual([]);
  });
});
