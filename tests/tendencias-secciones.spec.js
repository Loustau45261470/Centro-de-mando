// Tendencias por sección (HUD D5): cada tarjeta vive en su sección con la misma función de dibujo (motion.js renderTendencias):
//   Finanzas = patrimonio y gasto diario · Conocimiento = horas de estudio · Vida = % de hábitos cumplidos por día · Salud = entrenamientos por semana.
// Todo con datos inventados SOLO en memoria (saveState no corre). Reemplaza a tendencias-d5.spec.js (la tarjeta única de Vida).
'use strict';
const fs = require('fs');
const { test, expect } = require('./support/fixtures');
const SHOTS = process.env.D5_SHOTS || '';

// Misma serie que usaba el test de la tarjeta única: 70 días de gastos y Pomodoro, 30 de patrimonio. Devuelve lo que se espera ver.
const cargar = (page) => page.evaluate(() => {
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const hoy = getActiveDate(), dia = (n) => CMReportes.repSumarDias(hoy, -n);
  const nw = []; let v = 7200000;
  for (let i = 29; i >= 0; i--) { v += 9000 + (rnd() - .45) * 60000; nw.push({ date: dia(i), value: Math.round(v), c: 1 }); }
  nw.push({ date: dia(45), value: 1, });   // punto viejo sin c:1 (otro cálculo): no debe entrar
  S.nwHistory = nw;
  S.habitTrackers = { vida: [], finanzas: [], salud: [], conocimiento: [], ia: [] }; S.sleepLog = {};   // sin hábitos ni sueño: solo las métricas de siempre (+ el balance del mes)
  const tx = [];
  for (let i = 69; i >= 0; i--) { const m = Math.round(15000 + rnd() * 20000 + (i > 29 ? 6000 : 0)); tx.push({ id: 'zt' + i, date: dia(i), name: 'Gasto ' + i, type: 'expense', amount: m, currency: 'ARS', category: 'food' }); }
  tx.push({ id: 'zinc', date: dia(3), name: 'Sueldo', type: 'income', amount: 999999, currency: 'ARS' });   // un ingreso no es gasto
  S.transactions = tx;
  const ph = [];
  for (let i = 69; i >= 0; i--) if (rnd() > .25) ph.push({ id: 'zp' + i, date: dia(i), minutes: Math.round(25 + rnd() * 140), full: true });
  S.pomodoroHistory = ph;
  const d30 = (d) => d >= dia(29) && d <= hoy, dAnt = (d) => d >= dia(59) && d <= dia(30);
  const g = tx.filter((t) => t.type === 'expense' && d30(t.date)).reduce((s, t) => s + t.amount, 0);
  const gA = tx.filter((t) => t.type === 'expense' && dAnt(t.date)).reduce((s, t) => s + t.amount, 0);
  const h = ph.filter((e) => d30(e.date)).reduce((s, e) => s + e.minutes, 0) / 60;
  const hA = ph.filter((e) => dAnt(e.date)).reduce((s, e) => s + e.minutes, 0) / 60;
  const a = nw[0].value, b = nw[29].value;
  return {
    pat: '$' + fmtNum(b), patDl: fmtNum(Math.abs((b - a) / a * 100), 1) + '%', gas: '$' + fmtNum(Math.round(g / 30)) + '/día',
    gasDl: fmtNum(Math.abs((g - gA) / gA * 100), 1) + '%', gasBaja: g < gA, est: fmtNum(h / 30, 1) + ' h/día',
    estDl: fmtNum(Math.abs(h - hA) / 30, 1) + ' h',
  };
});
const ir = async (page, tab) => { await page.click(`.nav-btn[data-tab="${tab}"]`); await expect(page.locator(`#tab-${tab}`)).toHaveClass(/active/); await page.waitForTimeout(350); };
const estado = (page, tab) => page.evaluate((t) => { const st = document.getElementById('tend-' + t)._tend; return { t0: st.t0, raf: st.raf, filas: st.filas.filter((r) => r.cv).length, tip: st.tip }; }, tab);
const foto = async (page, tab, nombre) => {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(2300);
  await page.locator(`#tend-${tab}`).screenshot({ path: `${SHOTS}/${nombre}.png` });
};
const sinScrollH = async (page, tab) => {
  const a = await page.evaluate((t) => { const app = document.getElementById('app') || document.body; return { sw: document.documentElement.scrollWidth, iw: window.innerWidth, r: document.getElementById('tend-' + t).getBoundingClientRect().right, app: app.scrollWidth - app.clientWidth }; }, tab);
  expect(a.sw, 'sin scroll horizontal').toBeLessThanOrEqual(a.iw);
  expect(a.r, 'la tarjeta entra en el ancho').toBeLessThanOrEqual(a.iw);
  expect(a.app).toBeLessThanOrEqual(0);
};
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

const pts = (page, tab, k) => page.evaluate(([t, kk]) => document.getElementById('tend-' + t)._tend.filas.find((r) => r.k === kk).pts.map((p) => ({ d: p.d, v: p.v, tip: p.tip })), [tab, k]);

test.describe('Tendencias por sección', () => {
  test('cada tarjeta aparece solo en su sección; finanzas y conocimiento muestran las mismas cifras de antes', async ({ cmPage: page, consoleErrors }) => {
    test.setTimeout(90000);
    const vw = page.viewportSize().width;
    await page.waitForTimeout(2800);
    const esp = await cargar(page);
    // ubicación: una tarjeta por sección, ninguna repetida
    const donde = await page.evaluate(() => [...document.querySelectorAll('.tend-card')].map((c) => c.closest('.tab-panel').id + ':' + c.dataset.tend));
    expect(donde.sort()).toEqual(['tab-conocimiento:conocimiento', 'tab-finanzas:finanzas', 'tab-ia:ia', 'tab-salud:salud', 'tab-vida:vida']);
    expect(await page.locator('#tendCard').count(), 'la tarjeta única de Vida ya no existe').toBe(0);

    await ir(page, 'finanzas');
    await expect(page.locator('#tend-finanzas')).toBeVisible();
    await expect(page.locator('#tend-finanzas .tend-row')).toHaveCount(5);   // patrimonio, balance del mes, ingreso, gasto diario y rendimiento de cartera (sin hábitos de finanzas)
    expect(await estado(page, 'finanzas').then((e) => e.filas)).toBeGreaterThanOrEqual(2);   // el balance no tiene línea el día 1 del mes
    await page.locator('#tend-finanzas').scrollIntoViewIfNeeded();
    await page.waitForTimeout(2600);
    await expect(fila(page, 'finanzas', 'pat').locator('.tend-val')).toHaveText(esp.pat);
    await expect(fila(page, 'finanzas', 'pat').locator('.tend-dl')).toContainText(esp.patDl);
    await expect(fila(page, 'finanzas', 'pat').locator('.tend-dl')).toContainText('desde el');
    await expect(fila(page, 'finanzas', 'gas').locator('.tend-val')).toHaveText(esp.gas);
    await expect(fila(page, 'finanzas', 'gas').locator('.tend-dl')).toContainText(esp.gasDl);
    await expect(fila(page, 'finanzas', 'gas').locator('.tend-dl')).toHaveClass(esp.gasBaja ? /ok/ : /mal/);
    await expect(page.locator('#tend-finanzas .tend-row[data-k="est"]')).toHaveCount(0);
    // cada tendencia dice qué cuenta y de dónde sale, sin jerga
    const tt = await titulos(page, 'finanzas');
    expect(tt.map((x) => x.lbl)).toEqual(expect.arrayContaining(['Patrimonio', 'Gasto diario']));
    expect(tt.map((x) => x.title).join(' ')).not.toMatch(/delta|granularidad|D5/i);
    await sinScrollH(page, 'finanzas');
    // valor al pasar el mouse
    const cv = fila(page, 'finanzas', 'gas').locator('canvas');
    await cv.scrollIntoViewIfNeeded();
    const cb = await cv.boundingBox();
    await page.mouse.move(cb.x + cb.width * 0.6, cb.y + cb.height / 2);
    await page.waitForTimeout(150);
    expect((await estado(page, 'finanzas')).tip, 'semana y promedio por día').toMatch(/^\d{1,2}( [a-z]{3})?–\d{1,2} [a-z]{3} · \$[\d.]+\/día$/);
    await page.mouse.move(2, 2);
    await foto(page, 'finanzas', `finanzas-${vw}`);

    await ir(page, 'conocimiento');
    await expect(page.locator('#tend-conocimiento .tend-row')).toHaveCount(1);
    await page.locator('#tend-conocimiento').scrollIntoViewIfNeeded();
    await page.waitForTimeout(2300);
    await expect(fila(page, 'conocimiento', 'est').locator('.tend-val')).toHaveText(esp.est);
    await expect(fila(page, 'conocimiento', 'est').locator('.tend-dl')).toContainText(esp.estDl);
    expect((await titulos(page, 'conocimiento')).map((x) => x.title).join(' ')).toContain('Pomodoro');
    await sinScrollH(page, 'conocimiento');
    await foto(page, 'conocimiento', `conocimiento-${vw}`);

    // pausa fuera de pantalla y en otra sección
    await ir(page, 'finanzas');
    await page.locator('#tend-finanzas').scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    expect((await estado(page, 'finanzas')).raf, 'late en pantalla').not.toBe(0);
    await ir(page, 'conocimiento');
    expect((await estado(page, 'finanzas')).raf, 'sin loop en otra sección').toBe(0);
    expect(consoleErrors).toEqual([]);
  });

  test('vida: % de hábitos de Vida por día (3 de 4 = 75 %, un día sin hábitos programados no tiene punto); los de salud van a Salud', async ({ cmPage: page, consoleErrors }) => {
    test.setTimeout(60000);
    const vw = page.viewportSize().width;
    await page.waitForTimeout(2800);
    const f = await page.evaluate(() => {
      const hoy = getActiveDate(), dia = (n) => CMReportes.repSumarDias(hoy, -n);
      // 4 hábitos que existen desde dia(2): ese día los 4 hechos, ayer 3 de 4, hoy ninguno. Antes de dia(2) no hay hábitos programados.
      const mk = (id, ayer) => ({ id, name: id, days: Object.assign({ [dia(2)]: 'done' }, ayer ? { [dia(1)]: 'done' } : {}) });
      S.habitTrackers = { vida: [mk('hv1', 1), mk('hv2', 1), mk('hv3', 1), mk('hv4', 0)], finanzas: [], salud: [], conocimiento: [], ia: [] };
      return { d2: dia(2), d1: dia(1), d3: dia(3), hoy };
    });
    await ir(page, 'salud'); await ir(page, 'vida');
    await expect(page.locator('#tend-vida')).toBeVisible();
    // una sola línea: los hábitos de Vida
    await expect(page.locator('#tend-vida .tend-row')).toHaveCount(1);
    const p = await pts(page, 'vida', 'hab');
    expect(p.map((x) => x.d), 'un día sin hábitos programados no tiene punto (ni 0 %)').toEqual([f.d2, f.d1, f.hoy]);
    expect(p.map((x) => x.v)).toEqual([100, 75, 0]);
    expect(p[1].tip).toMatch(/· 75% \(3 de 4\)$/);
    await expect(fila(page, 'vida', 'hab').locator('.tend-val')).toHaveText('58%');   // 7 de 12 en los días con hábitos programados
    expect((await titulos(page, 'vida')).map((x) => x.title).join(' ')).toContain('% de tus hábitos de Vida del día que marcaste hechos');
    await sinScrollH(page, 'vida');
    await foto(page, 'vida', `vida-${vw}`);

    // hábitos de salud (y de otras secciones): NO aparecen en Vida; los de salud van a la tarjeta de Salud
    await page.evaluate(([d2, d1]) => { S.habitTrackers.salud = [{ id: 'hs1', name: 'Agua', days: { [d2]: 'done', [d1]: 'done' } }, { id: 'hs2', name: 'Sueño', days: { [d2]: 'done' } }]; S.habitTrackers.finanzas = [{ id: 'hf1', name: 'Anotar gastos', days: { [d2]: 'done' } }]; }, [f.d2, f.d1]);
    await ir(page, 'salud'); await ir(page, 'vida');
    await expect(page.locator('#tend-vida .tend-row')).toHaveCount(1);
    expect((await pts(page, 'vida', 'hab')).map((x) => x.v), 'Vida no cambia con hábitos de otras secciones').toEqual([100, 75, 0]);
    await ir(page, 'salud');
    await expect(page.locator('#tend-salud .tend-row')).toHaveCount(4);   // hábitos, entrenamientos, energía y sueño
    expect((await pts(page, 'salud', 'habs')).map((x) => x.v), 'salud: 2 de 2, 1 de 2, 0 de 2').toEqual([100, 50, 0]);
    await expect(fila(page, 'salud', 'habs').locator('.tend-lbl')).toHaveText('Hábitos de salud');
    await foto(page, 'salud', `salud-habitos-${vw}`);

    // un día todo en descanso no tiene punto
    await page.evaluate(([d1]) => { S.habitTrackers.salud.forEach((h) => { h.days[d1] = 'rest'; }); }, [f.d1]);
    await ir(page, 'vida'); await ir(page, 'salud');
    expect((await pts(page, 'salud', 'habs')).map((x) => x.v), 'descanso: no cuenta ni como 0').toEqual([100, 0]);
    expect(consoleErrors).toEqual([]);
  });

  test('salud: entrenamientos por semana (últimas 8 semanas) desde los días marcados como hechos', async ({ cmPage: page, consoleErrors }) => {
    test.setTimeout(60000);
    const vw = page.viewportSize().width;
    await page.waitForTimeout(2800);
    const esp = await page.evaluate(() => {
      const hoy = getActiveDate(), dia = (n) => CMReportes.repSumarDias(hoy, -n);
      // semana j = días [-(7j+6) .. -(7j)]. Primer registro en dia(70) (una semana de 8 ya existía): semanas 0..7 completas.
      const hechos = [0, 2, 4, 8, 22, 24, 36, 38, 70];   // sem 0: 3 · sem 1: 1 · sem 3: 2 · sem 5: 2 · (dia 70 = sem 9, fuera de las 8)
      const days = {}; hechos.forEach((n) => { days[dia(n)] = 'done'; }); days[dia(1)] = 'rest'; days[dia(9)] = 'partial';
      S.habitTrackers = { vida: [], finanzas: [], salud: [{ id: 'habit-entrenamientos', name: 'Entrenamientos', days }], conocimiento: [], ia: [] };
      return { fin0: hoy };
    });
    await ir(page, 'salud');
    await expect(page.locator('#tend-salud')).toBeVisible();
    await expect(page.locator('#tend-salud .tend-row')).toHaveCount(4);   // hábitos de salud (el de entrenamiento es uno) + entrenamientos por semana + energía + sueño
    const p = await pts(page, 'salud', 'ent');
    expect(p.map((x) => x.v), 'de la semana más vieja a la actual').toEqual([0, 0, 2, 0, 2, 0, 1, 3]);
    expect(p.length).toBe(8);
    expect(p[7].d).toBe(esp.fin0);
    expect(p[7].tip).toMatch(/· 3 entrenamientos$/);
    expect(p[6].tip).toMatch(/· 1 entrenamiento$/);
    await expect(fila(page, 'salud', 'ent').locator('.tend-val')).toHaveText('1,0/semana');   // 8 entrenamientos en 8 semanas
    expect((await titulos(page, 'salud')).map((x) => x.title).join(' ')).toContain('marcaste «hecho»');
    await sinScrollH(page, 'salud');
    await foto(page, 'salud', `salud-${vw}`);

    // el primer registro es reciente: solo semanas enteras, sin rellenar con ceros las anteriores
    await page.evaluate(() => { const hoy = getActiveDate(); S.habitTrackers.salud[0].days = { [CMReportes.repSumarDias(hoy, -16)]: 'done', [CMReportes.repSumarDias(hoy, -2)]: 'done' }; });
    await ir(page, 'vida'); await ir(page, 'salud');
    expect((await pts(page, 'salud', 'ent')).map((x) => x.v), 'solo las 2 semanas enteras desde el primer registro').toEqual([0, 1]);
    // sin registros: mensaje, sin gráfico
    await page.evaluate(() => { S.habitTrackers.salud[0].days = {}; });
    await ir(page, 'vida'); await ir(page, 'salud');
    await expect(fila(page, 'salud', 'ent').locator('.tend-vacio')).toHaveText('Todavía no hay entrenamientos registrados');
    await expect(fila(page, 'salud', 'ent').locator('.tend-val')).toHaveText('—');
    await expect(fila(page, 'salud', 'ent').locator('canvas')).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
  });

  test('con pocos datos: mensajes claros, sin gráficos vacíos ni cifras inventadas', async ({ cmPage: page, consoleErrors }) => {
    await page.waitForTimeout(2800);
    await page.evaluate(() => {
      S.nwHistory = [{ date: getActiveDate(), value: 5000000, c: 1 }];
      S.pomodoroHistory = [{ id: 'zp', date: getActiveDate(), minutes: 50 }];
      S.habitTrackers = { vida: [], finanzas: [], salud: [], conocimiento: [], ia: [] };
    });
    await ir(page, 'finanzas');
    await expect(fila(page, 'finanzas', 'pat').locator('.tend-vacio')).toHaveText('Falta otro día de registro para ver la tendencia');
    await expect(fila(page, 'finanzas', 'pat').locator('.tend-val')).toHaveText('$5.000.000');
    await expect(fila(page, 'finanzas', 'gas').locator('.tend-vacio')).toHaveText('No hay gastos registrados en los últimos 30 días');
    await ir(page, 'conocimiento');
    await expect(fila(page, 'conocimiento', 'est').locator('.tend-val')).toHaveText('0,8 h/día');
    await expect(fila(page, 'conocimiento', 'est').locator('.tend-vacio')).toHaveText('Con una semana de registros se dibuja la tendencia');
    await ir(page, 'vida');
    await expect(fila(page, 'vida', 'hab').locator('.tend-vacio')).toHaveText('No hay hábitos programados en los últimos 30 días');
    await expect(fila(page, 'vida', 'hab').locator('.tend-val')).toHaveText('—');
    await expect(page.locator('#tend-vida canvas')).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
  });
});

test.describe('Tendencias por sección · reducir movimiento', () => {
  test.use({ reducedMotion: 'reduce' });
  test('aparece completa y quieta, sin loop', async ({ cmPage: page, consoleErrors }) => {
    await page.waitForTimeout(2800);
    await cargar(page);
    await ir(page, 'finanzas');
    const e = await estado(page, 'finanzas');
    expect(e.filas).toBeGreaterThanOrEqual(2);
    expect(e.t0, 'sin dibujo').toBe(-1);
    expect(e.raf, 'sin loop').toBe(0);
    expect(consoleErrors).toEqual([]);
  });
});
