// Las tiras de 4 KPIs chicos de cada sección (Finanzas, Salud, Conocimiento, IA) se reemplazaron por métricas al nivel de la tarjeta
// «Tendencias» (rótulo, número grande, cambio con signo y color, gráfico de 30 días con punto final), sin repetir datos:
//   Finanzas  = Patrimonio · Gasto diario · Balance del mes · Hábitos de finanzas     (Gasto/prom se fusiona con Gasto diario; Mes ya está en Objetivos)
//   Salud     = Hábitos de salud · Entrenamientos · Energía · Sueño
//   Conocim.  = Horas de estudio · Hábitos de estudio                                  (Tareas/Vencidas ya están en Proyectos y Vencimientos)
//   IA        = Hábitos de IA (la tarjeta no aparece si no hay hábitos)
// Datos inventados SOLO en memoria (saveState no corre). Cada valor se compara contra lo que se calcula a mano de los datos sembrados.
'use strict';
const fs = require('fs');
const { test, expect } = require('./support/fixtures');
const SHOTS = process.env.D5_SHOTS || '';
const foto = async (page, tab, vw) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await page.waitForTimeout(2300); await page.locator(`#tend-${tab}`).screenshot({ path: `${SHOTS}/kpi-${tab}-${vw}.png` }); };

const sembrar = (page) => page.evaluate(() => {
  const hoy = getActiveDate(), dayN = +hoy.slice(8, 10), mk = hoy.slice(0, 7), R = CMReportes, dia = (n) => R.repSumarDias(hoy, -n);
  const [y, m] = mk.split('-').map(Number), pm = m === 1 ? (y - 1) + '-12' : y + '-' + String(m - 1).padStart(2, '0');
  const tx = (id, date, type, amount) => ({ id, date, name: id, type, amount, currency: 'ARS', category: type === 'income' ? 'salary' : 'food' });
  // mes en curso: +1.000.000 y -300.000 el día 1 (y -100.000 el día 2 si ya pasó) · mes pasado: +800.000 y -500.000 el día 1
  const t = [tx('zc1', mk + '-01', 'income', 1000000), tx('zc2', mk + '-01', 'expense', 300000), tx('zp1', pm + '-01', 'income', 800000), tx('zp2', pm + '-01', 'expense', 500000)];
  if (dayN >= 2) t.push(tx('zc3', mk + '-02', 'expense', 100000));
  S.transactions = t; S.cardCharges = []; S.nwHistory = [];
  const h = (id, ds) => ({ id, name: id, days: Object.fromEntries(ds.map((d) => [d, 'done'])) });
  S.habitTrackers = {
    vida: [],
    finanzas: [h('hf1', [dia(2), dia(1)]), h('hf2', [dia(2)])],     // dia(2) 2/2 · dia(1) 1/2 · hoy 0/2  -> 3 de 6 = 50 %
    salud: [h('hs1', [dia(2), dia(1)]), h('hs2', [dia(2)])],
    conocimiento: [h('hc1', [dia(2), dia(1)])],                      // 1/1 · 1/1 · 0/1 -> 2 de 3 = 67 %
    ia: [h('hi1', [dia(1)])],                                        // dia(1) 1/1 · hoy 0/1 -> 50 %
  };
  S.sleepLog = {};
  for (let i = 0; i < 10; i++) S.sleepLog[dia(i)] = { hours: 6 + (i % 3), wellness: { energy: 2 + (i % 3) } };   // horas 6,7,8,… (prom 6,9) · energía 2,3,4,… (prom 2,9)
  S.pomodoroHistory = [];
  const bal = 1000000 - 300000 - (dayN >= 2 ? 100000 : 0), balPrev = 800000 - 500000;
  return { dayN, bal, balPrev, esperaVal: '$' + fmtNum(bal), esperaDl: '+$' + fmtNum(bal - balPrev) };
});
const ir = async (page, tab) => { await page.click(`.nav-btn[data-tab="${tab}"]`); await expect(page.locator(`#tab-${tab}`)).toHaveClass(/active/); await page.waitForTimeout(400); };
const claves = (page, tab) => page.evaluate((t) => [...document.querySelectorAll(`#tend-${t} .tend-row`)].map((r) => r.dataset.k), tab);
const fila = (page, tab, k) => page.locator(`#tend-${tab} .tend-row[data-k="${k}"]`);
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

const cajas = (page, tab) => page.evaluate((t) => [...document.querySelectorAll(`#tend-${t} .tend-row`)].map((r) => { const b = r.getBoundingClientRect(); return { l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom), w: Math.round(b.width), h: Math.round(b.height) }; }), tab);
const sinScrollH = (page) => page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));

test.describe('Tendencias reemplazan a las tiras de KPIs', () => {
  test('ninguna sección tiene la tira; cada tarjeta trae sus métricas, sin repetir y con el valor de los datos', async ({ cmPage: page, consoleErrors }) => {
    test.setTimeout(90000);
    await page.waitForTimeout(2800);
    const esp = await sembrar(page);
    // ninguna tira de KPIs en toda la app
    expect(await page.evaluate(() => document.querySelectorAll('.kpi-strip, [id^="kpi-"]').length), 'sin tiras de KPIs').toBe(0);

    // ── Finanzas: Patrimonio · Balance del mes · Ingreso · Gasto diario · Rendimiento de cartera · Hábitos de finanzas
    await ir(page, 'finanzas');
    expect(await claves(page, 'finanzas')).toEqual(['pat', 'bal', 'ing', 'gas', 'ren', 'habf']);
    await expect(page.locator('#tend-finanzas .tend-rows')).toHaveAttribute('data-n', '6');
    const bal = fila(page, 'finanzas', 'bal');
    await expect(bal.locator('.tend-lbl')).toHaveText('Balance del mes');
    await expect(bal.locator('.tend-val')).toHaveText(esp.esperaVal);
    await expect(bal.locator('.tend-dl')).toContainText(esp.esperaDl);
    await expect(bal.locator('.tend-dl')).toContainText('vs el mes pasado a esta fecha');
    await expect(bal.locator('.tend-dl')).toHaveClass(/ok/);
    // el número es el de la función de cálculo existente (jarvis-intel _monthlyFin), no otra cuenta
    expect(await page.evaluate(() => JARVIS_INTEL.monthBalanceTrend().cur.bal)).toBe(esp.bal);
    expect(await page.evaluate(() => JARVIS_INTEL.monthBalanceTrend().serie.length)).toBe(esp.dayN);
    await expect(bal.locator('canvas')).toHaveCount(esp.dayN >= 2 ? 1 : 0);   // el día 1 del mes todavía no hay línea que dibujar
    await expect(fila(page, 'finanzas', 'habf').locator('.tend-lbl')).toHaveText('Hábitos de finanzas');
    await expect(fila(page, 'finanzas', 'habf').locator('.tend-val')).toHaveText('50%');
    await expect(fila(page, 'finanzas', 'habf').locator('canvas')).toHaveCount(1);
    // lo que ya está en otra parte no vuelve: ni «Gasto/prom» (es el Gasto diario) ni «Mes» (Objetivos del mes está en el Análisis)
    const labels = await page.evaluate(() => [...document.querySelectorAll('#tend-finanzas .tend-lbl')].map((e) => e.textContent));
    expect(new Set(labels).size, 'ninguna métrica repetida').toBe(labels.length);
    expect(labels.join('|')).not.toMatch(/Gasto\/prom|^Mes$|\|Mes\|/);
    const tt = await titulos(page, 'finanzas');
    expect(tt.map((x) => x.lbl)).toEqual(labels);
    expect(tt.map((x) => x.title).join(' ')).not.toMatch(/delta|granularidad|KPI|D5/i);

    // ── Salud: Hábitos de salud · Entrenamientos · Energía · Sueño
    await ir(page, 'salud');
    expect(await claves(page, 'salud')).toEqual(['habs', 'ent', 'ene', 'sue']);
    await expect(fila(page, 'salud', 'ene').locator('.tend-lbl')).toHaveText('Energía');
    await expect(fila(page, 'salud', 'ene').locator('.tend-val')).toHaveText('2,9/5');
    await expect(fila(page, 'salud', 'sue').locator('.tend-lbl')).toHaveText('Sueño');
    await expect(fila(page, 'salud', 'sue').locator('.tend-val')).toHaveText('6,9 h');
    await expect(fila(page, 'salud', 'ene').locator('canvas')).toHaveCount(1);
    await expect(fila(page, 'salud', 'sue').locator('canvas')).toHaveCount(1);
    await expect(fila(page, 'salud', 'habs').locator('.tend-val')).toHaveText('50%');
    // sin 30 días previos con registro no se inventa una comparación
    await expect(fila(page, 'salud', 'ene').locator('.tend-dl')).toContainText('sin datos de los 30 días previos');
    // un punto por día registrado, con fecha y valor
    const ps = await page.evaluate(() => document.getElementById('tend-salud')._tend.filas.find((r) => r.k === 'sue').pts.map((p) => p.v));
    expect(ps.length).toBe(10);
    expect(ps.reduce((a, b) => a + b, 0) / 10).toBeCloseTo(6.9, 5);
    const nombres = await page.evaluate(() => [...document.querySelectorAll('#tend-salud .tend-lbl')].map((e) => e.textContent));
    expect(new Set(nombres).size).toBe(nombres.length);
    // el promedio de energía de 30 días tiene el mismo origen que el análisis (wellness.energy)
    expect(await page.evaluate(() => [..."0123456789"].map((i) => _wbVal(S.sleepLog[CMReportes.repSumarDias(getActiveDate(), -i)], 'energy')).reduce((a, b) => a + b, 0) / 10)).toBeCloseTo(2.9, 5);

    // ── Conocimiento: Horas de estudio · Hábitos de estudio (Tareas y Vencidas ya salen en Proyectos y en Vencimientos)
    await ir(page, 'conocimiento');
    expect(await claves(page, 'conocimiento')).toEqual(['est', 'habe']);
    await expect(fila(page, 'conocimiento', 'habe').locator('.tend-lbl')).toHaveText('Hábitos de estudio');
    await expect(fila(page, 'conocimiento', 'habe').locator('.tend-val')).toHaveText('67%');
    await expect(fila(page, 'conocimiento', 'habe').locator('canvas')).toHaveCount(1);

    // ── IA: la tarjeta de hábitos aparece, y desaparece si no hay hábitos (no queda un hueco vacío)
    await ir(page, 'ia');
    await expect(page.locator('#tend-ia')).toBeVisible();
    expect(await claves(page, 'ia')).toEqual(['habi']);
    await expect(fila(page, 'ia', 'habi').locator('.tend-lbl')).toHaveText('Hábitos de IA');
    await expect(fila(page, 'ia', 'habi').locator('.tend-val')).toHaveText('50%');
    await page.evaluate(() => { S.habitTrackers.ia = []; });
    await ir(page, 'vida'); await ir(page, 'ia');
    await expect(page.locator('#tend-ia')).toBeHidden();
    await page.evaluate(() => { S.habitTrackers.finanzas = []; });
    await ir(page, 'vida'); await ir(page, 'finanzas');
    expect(await claves(page, 'finanzas'), 'sin hábitos de finanzas la fila no aparece').toEqual(['pat', 'bal', 'ing', 'gas', 'ren']);
    expect(consoleErrors).toEqual([]);
  });

  test('1280: las 4 métricas forman una cuadrícula 2×2 pareja y sin huecos; 390: una columna sin scroll horizontal', async ({ cmPage: page, consoleErrors }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.waitForTimeout(2800);
    await sembrar(page);
    for (const [tab, n] of [['finanzas', 6], ['salud', 4], ['conocimiento', 2]]) {
      await ir(page, tab);
      await page.locator(`#tend-${tab}`).scrollIntoViewIfNeeded();
      await page.waitForTimeout(200);
      const c = await cajas(page, tab);
      expect(c.length).toBe(n);
      if (n === 4) {
        expect(new Set(c.map((x) => x.l)).size, `${tab}: 2 columnas`).toBe(2);
        expect(new Set(c.map((x) => x.t)).size, `${tab}: 2 filas`).toBe(2);
        expect(Math.abs(c[0].w - c[1].w), 'celdas parejas').toBeLessThanOrEqual(1);
        expect(Math.abs(c[0].h - c[2].h), 'filas parejas').toBeLessThanOrEqual(1);
        expect(Math.abs(c[0].r - c[1].l), 'sin hueco entre columnas').toBeLessThanOrEqual(1);
        expect(Math.abs(c[0].b - c[2].t), 'sin hueco entre filas').toBeLessThanOrEqual(1);
        // la línea divisoria cae entre celdas (no hay bordes dobles ni de menos): una vertical y una horizontal
        const b = await page.evaluate((t) => [...document.querySelectorAll(`#tend-${t} .tend-row`)].map((r) => { const s = getComputedStyle(r); return [s.borderLeftWidth, s.borderTopWidth]; }), tab);
        expect(b).toEqual([['0px', '0px'], ['1px', '0px'], ['0px', '1px'], ['1px', '1px']]);
      } else expect(c[0].t).toBe(c[1].t);
      const s = await sinScrollH(page); expect(s.sw).toBeLessThanOrEqual(s.iw);
      await foto(page, tab, 1280);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    for (const tab of ['finanzas', 'salud', 'conocimiento', 'ia']) {
      await ir(page, tab);
      await page.locator(`#tend-${tab}`).scrollIntoViewIfNeeded();
      await page.waitForTimeout(250);
      const c = await cajas(page, tab);
      expect(new Set(c.map((x) => x.l)).size, `${tab}: una columna`).toBe(1);
      for (let i = 1; i < c.length; i++) expect(Math.abs(c[i].t - c[i - 1].b), 'apiladas sin hueco').toBeLessThanOrEqual(1);
      const s = await sinScrollH(page); expect(s.sw, `${tab}: sin scroll horizontal`).toBeLessThanOrEqual(s.iw);
      const r = await page.evaluate((t) => document.getElementById('tend-' + t).getBoundingClientRect().right, tab);
      expect(r).toBeLessThanOrEqual(390);
      await foto(page, tab, 390);
    }
    expect(consoleErrors).toEqual([]);
  });

  test('con pocos datos: mensajes claros, sin gráficos vacíos ni cifras inventadas', async ({ cmPage: page, consoleErrors }) => {
    test.setTimeout(60000);
    await page.waitForTimeout(2800);
    await page.evaluate(() => { S.transactions = []; S.cardCharges = []; S.sleepLog = {}; S.nwHistory = []; S.habitTrackers = { vida: [], finanzas: [], salud: [], conocimiento: [], ia: [] }; });
    await ir(page, 'finanzas');
    expect(await claves(page, 'finanzas'), 'sin hábitos no hay fila de hábitos').toEqual(['pat', 'bal', 'ing', 'gas', 'ren']);
    await expect(fila(page, 'finanzas', 'bal').locator('.tend-vacio')).toHaveText('No hay movimientos registrados este mes');
    await expect(fila(page, 'finanzas', 'bal').locator('.tend-val')).toHaveText('—');
    await ir(page, 'salud');
    await expect(fila(page, 'salud', 'ene').locator('.tend-vacio')).toHaveText('No cargaste tu energía en los últimos 30 días');
    await expect(fila(page, 'salud', 'sue').locator('.tend-vacio')).toHaveText('No cargaste horas de sueño en los últimos 30 días');
    await expect(fila(page, 'salud', 'ene').locator('.tend-val')).toHaveText('—');
    await expect(page.locator('#tend-salud canvas')).toHaveCount(0);
    // un solo día registrado: el número se muestra, la línea no
    await page.evaluate(() => { S.sleepLog = { [getActiveDate()]: { hours: 7.5, wellness: { energy: 4 } } }; });
    await ir(page, 'vida'); await ir(page, 'salud');
    await expect(fila(page, 'salud', 'sue').locator('.tend-val')).toHaveText('7,5 h');
    await expect(fila(page, 'salud', 'sue').locator('.tend-vacio')).toHaveText('Con dos días de registro se dibuja la tendencia');
    await ir(page, 'conocimiento');
    expect(await claves(page, 'conocimiento')).toEqual(['est']);
    await ir(page, 'ia');
    await expect(page.locator('#tend-ia')).toBeHidden();
    expect(consoleErrors).toEqual([]);
  });
});
