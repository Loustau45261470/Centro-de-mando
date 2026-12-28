// Reportes: lo que quedó de la pantalla vieja (entradas, textos, aprendizajes, veredicto, historial) ahora dentro de «revisiones».
'use strict';
const { test, expect } = require('./support/fixtures');


// Estado de 2-3 meses (sep-nov 2026) con finanzas, hábitos, estudio y foco. "Hoy" = 12/11/2026.
async function sembrar(page) {
  await page.clock.setFixedTime(new Date(2026, 10, 12, 12, 0));
  await page.evaluate(() => {
    const q = (n) => String(n).padStart(2, '0'), f = (y, m, d) => y + '-' + q(m) + '-' + q(d);
    const dias = (desde, hasta) => { const o = []; for (let t = new Date(desde); t <= hasta; t.setDate(t.getDate() + 1)) o.push(f(t.getFullYear(), t.getMonth() + 1, t.getDate())); return o; };
    const todos = dias(new Date(2026, 6, 1), new Date(2026, 10, 12));
    const hab = (id, name, paso) => ({ id, name, emoji: '•', days: Object.fromEntries(todos.map((d, i) => [d, ['done', 'done', 'partial', 'missed', 'rest', 'done', 'done'][(i * paso) % 7]]).filter((_, i) => i % 5 !== 4)) });
    S.habitTrackers = { vida: [hab('h-v1', 'Rezar', 1), hab('h-v2', 'Planificar', 3)], salud: [hab('h-s1', 'Entrenar', 2)], conocimiento: [hab('habit-estudio', 'Calendario de estudio', 1)], finanzas: [hab('h-f1', 'Registro financiero', 4)], ia: [hab('h-i1', 'Practicar con IA', 5)] };
    S.accounts = [
      { id: 'acc-main', name: 'Cuenta Principal', type: 'bank', balance: 850000, currency: 'ARS', icon: '🏦' },
      { id: 'acc-bonos', name: 'Bonos', type: 'invest', balance: 300000, currency: 'ARS', icon: '📈' },
      { id: 'acc-usd', name: 'Ahorro USD', type: 'invest', balance: 1200, currency: 'USD', icon: '💵' },
    ];
    S.accountHistory = []; S.nwHistory = [];
    dias(new Date(2026, 6, 1), new Date(2026, 10, 12)).filter((d, i) => i % 7 === 0 || d === '2026-11-12').forEach((d, i) => {
      S.accountHistory.push({ date: d, accountId: 'acc-main', balance: 600000 + i * 12000 }, { date: d, accountId: 'acc-bonos', balance: 200000 + i * 5000 }, { date: d, accountId: 'acc-usd', balance: 1000 + i * 10 });
      S.nwHistory.push({ date: d, value: 800000 + i * 17000 + 1000 + i * 10, c: 1 });
    });
    S.transactions = [];
    [[9, 12], [10, 12], [11, 12]].forEach(([m, hasta], k) => {
      S.transactions.push({ id: 'i' + m, date: f(2026, m, 5), name: 'Sueldo', type: 'income', amount: 900000 + k * 50000, currency: 'ARS', accountId: 'acc-main', category: 'salary' });
      ['food', 'transport', 'fun'].forEach((c, j) => S.transactions.push({ id: 'g' + m + c, date: f(2026, m, 6 + j), name: 'Gasto ' + c, type: 'expense', amount: 60000 + j * 25000 - k * 8000, currency: 'ARS', accountId: 'acc-main', category: c, verdict: j === 2 ? 'bad' : 'good' }));
    });
    S.budgets = { '2026-09': { fixed: [{ id: 'b1', name: 'Alquiler', category: 'food', unit: 'mes', v1: 1, v2: 1, v3: 150000 }] }, '2026-10': { fixed: [{ id: 'b1', name: 'Alquiler', category: 'food', unit: 'mes', v1: 1, v2: 1, v3: 150000 }] } };
    S.sgc = { finales: [{ id: 'f1', fecha: '2026-09-15', aprobo: true }, { id: 'f2', fecha: '2026-10-20', aprobo: true }, { id: 'f3', fecha: '2026-11-05', aprobo: false }] };
    S.lawProgress.years[0].subjects[0].done = true; S.lawProgress.years[0].subjects[0].doneAt = '2026-10-20'; S.lawProgress.years[0].subjects[0].grade = 8;
    S.lawProgress.years[0].subjects[1].done = true; S.lawProgress.years[0].subjects[1].doneAt = '2026-09-15'; S.lawProgress.years[0].subjects[1].grade = 9;
    S.pomodoroHistory = dias(new Date(2026, 8, 1), new Date(2026, 10, 12)).filter((_, i) => i % 3 === 0).map((d, i) => ({ id: 'p' + i, date: d, minutes: 25, full: true }));
    S.foco = { dias: {}, chequeos: [], pantalla: { '2026-10-05': 14, '2026-10-12': 12, '2026-10-19': 10 }, config: { horas: ['11:00', '15:00', '19:00'] } };
    dias(new Date(2026, 8, 1), new Date(2026, 10, 12)).forEach((d, i) => { S.foco.dias[d] = { atencion: 1 + (i % 5), energia: 1 + ((i + 2) % 5), nota: '' }; });
    ['estudio', 'gym', 'trabajo', 'estudio', 'social', 'estudio', 'descanso'].forEach((c, i) => S.foco.chequeos.push({ id: 'c' + i, fecha: '2026-11-0' + (i + 1), hora: '11:00', categoria: c, energia: 3 }));
    const cats = _prData().categorias;
    const fam = cats.find((c) => c.nombre === 'Familia'), gym = cats.find((c) => c.nombre === 'Gym');
    S.principios.objetivos = [
      { id: 'o1', texto: 'Cena familiar', horizonte: 'mensual', seccion: 'Vida', categoriaId: fam.id, estado: 'cumplido', cumplidoEl: '2026-11-03' },
      { id: 'o2', texto: 'Visita', horizonte: 'mensual', seccion: 'Vida', categoriaId: fam.id, estado: 'cumplido', cumplidoEl: '2026-10-03' },
      { id: 'o3', texto: 'Visita 2', horizonte: 'mensual', seccion: 'Vida', categoriaId: fam.id, estado: 'cumplido', cumplidoEl: '2026-10-09' },
      { id: 'o4', texto: 'Correr 5k', horizonte: 'mensual', seccion: 'Salud', categoriaId: gym.id, estado: 'cumplido', cumplidoEl: '2026-11-08' },
      { id: 'o5', texto: 'Viejo sin fecha', horizonte: 'anual', seccion: 'Salud', categoriaId: '', estado: 'cumplido' },
    ];
    S.monthlyGoals = { vida: { '2026-10': [{ id: 'm1', text: 'Meta suelta', done: true }] } };
    S.reportes = undefined;
  });
}
const OV = '#ov-revision-periodo';
const ver = async (page, periodo, clave) => { await page.evaluate(([p, c]) => ReportesVista.ver(p, c), [periodo, clave]); await expect(page.locator(OV + '.show')).toBeVisible(); };
// En la compu se ve una parte por vez: si el campo no está a la vista, se toca la pestaña de su parte, como haría una persona.
async function ir(page, sel) {
  const campo = page.locator(sel).first();
  const n = await campo.evaluate((e) => ((e.closest('section[id^="rvp-s"]') || {}).id || '').slice(5));
  const tab = page.locator(OV + ' .rsm-toc.nv [data-x="go"][data-k="' + n + '"]');
  if (!(await campo.isVisible()) && await tab.isVisible()) await tab.click();
}

test.beforeEach(async ({ cmPage }) => { await cmPage.setViewportSize({ width: 1280, height: 900 }); });   // vista de compu; la de celular va en revisiones-vista.spec.js
test.describe('Reportes: ahora viven en la pantalla de revisiones', () => {
  test('paleta de comandos: "Reportes" lleva a la única pantalla, con los cinco períodos', async ({ cmPage, consoleErrors }) => {
    await sembrar(cmPage);
    await cmPage.keyboard.press('Control+k');
    await cmPage.fill('#cmdk-input', 'reportes');
    await cmPage.locator('.cmdk-item').filter({ has: cmPage.locator('.ci-lbl', { hasText: /^Reportes$/ }) }).click();
    await expect(cmPage.locator(OV + ' .cm-ov-title')).toHaveText('Noviembre 2026');
    await expect(cmPage.locator(OV + ' [data-x="tipo"]')).toHaveCount(5);
    // no se puede ir al futuro; sí al anterior
    await expect(cmPage.locator(OV + ' .riel > [data-x="ir"]').last()).toBeDisabled();
    await cmPage.locator(OV + ' .riel > [data-x="ir"]').first().click();
    await expect(cmPage.locator(OV + ' .cm-ov-title')).toHaveText('Octubre 2026');
    expect(consoleErrors).toEqual([]);
  });

  test('comparaciones con signo, empate en «=», hábito con parcial y mapa de días', async ({ cmPage }) => {
    await sembrar(cmPage);
    await cmPage.evaluate(() => { S.habitTrackers.vida.push({ id: 'h-t1', name: 'Test decimal', emoji: '•', days: { '2026-11-01': 'done', '2026-11-02': 'done', '2026-11-03': 'done', '2026-11-04': 'partial', '2026-10-01': 'done', '2026-10-02': 'done' } }); });
    await ver(cmPage, 'mensual', '2026-11');
    const hab = cmPage.locator(OV + ' .hbs > .hx', { hasText: 'Test decimal' });
    await expect(hab.locator('.mm i')).toHaveCount(30);
    await expect(hab.locator('.mm i.d')).toHaveCount(3); await expect(hab.locator('.mm i.p')).toHaveCount(1);
    await expect(hab.locator('.mm i.p')).toHaveAttribute('title', '4/11: a medias');
    const chips = await cmPage.locator(OV + ' .kr .rsm-d:not(.na)').allInnerTexts();
    expect(chips.length).toBeGreaterThan(8); chips.forEach(c => expect(c).toMatch(/[+−=]/));
    expect(await cmPage.locator(OV + ' .cm-ov-body').innerText()).not.toMatch(/\b20\d\d-\d\d\b/);   // ninguna clave técnica de mes
    // las fichas del ritual semanal siguen usando estos ayudantes
    expect(await cmPage.evaluate(() => [_rvChip({ abs: 0, pct: 0, tono: 'azul' }, 30, _rvPts, false), _rvChip({ abs: 0, pct: 0, tono: 'azul' }, 900, _rvMoney, true)].map((h) => h.replace(/<[^>]+>/g, '')))).toEqual(['= 0 pts', '= $ 0']);
  });

  test('objetivos cumplidos: los de octubre cuentan y el que no tiene fecha va aparte', async ({ cmPage }) => {
    await sembrar(cmPage);
    await ver(cmPage, 'mensual', '2026-10');
    await expect(cmPage.locator(OV + ' [data-s="4"]')).toContainText('Viejo sin fecha');
    await expect(cmPage.locator(OV + ' [data-s="4"]')).toContainText('Familia');
  });

  test('cuentas disponibles: marcar una cambia los números y se guarda en S.reportes.config', async ({ cmPage }) => {
    await sembrar(cmPage);
    await ver(cmPage, 'mensual', '2026-10');
    const chk = cmPage.locator(OV + ' [data-liq]'), liquidos = () => cmPage.evaluate(() => JSON.stringify(RevisionPeriodo.modelo('mensual', '2026-10').plata));
    await expect(chk).toHaveCount(1);   // solo cuentas en pesos que no son efectivo/banco/préstamo
    await expect(cmPage.locator(OV + ' label.ck')).toContainText('Bonos');
    const antes = await liquidos();
    await ir(cmPage, OV + ' [data-liq]');
    await chk.evaluate(e => { e.closest('details').open = true; }); await chk.check();
    expect(await cmPage.evaluate(() => S.reportes.config.cuentasLiquidas)).toEqual(['acc-bonos']);
    expect(await liquidos()).not.toBe(antes);
    await expect(chk).toBeChecked(); await chk.uncheck();
    expect(await cmPage.evaluate(() => S.reportes.config.cuentasLiquidas)).toEqual([]);
  });
});

test.describe('Reportes: textos, aprendizajes, veredicto e historial', () => {
  const items = (page) => page.evaluate(() => (S.reportes && S.reportes.items) || {});
  const cerrar = (page) => page.evaluate(() => CMOverlay.close('ov-revision-periodo'));
  const fila = async (page, i, e, a, p) => {
    await ir(page, OV + ' [data-x="apr+"]');
    await page.locator(OV + ' [data-x="apr+"]').click();
    const f = page.locator(OV + ' .fch').nth(i);
    await f.locator('[data-k="error"]').fill(e); await f.locator('[data-k="aprendizaje"]').fill(a); await f.locator('[data-k="propuesta"]').fill(p);
    return f;
  };

  test('un texto por área sobrevive a cambiar de área, a cerrar y a reabrir', async ({ cmPage }) => {
    await sembrar(cmPage);
    await ver(cmPage, 'mensual', '2026-11');
    expect(Object.keys(await items(cmPage))).toHaveLength(0);
    const area = k => cmPage.locator(OV + ' [data-x="area"][data-k="' + k + '"]').click(), est = cmPage.locator(OV + ' [data-w="est"]');
    await ir(cmPage, OV + ' [data-w="est"]');
    await area('Vida'); await est.fill('Me estanqué con la lectura');
    await area('Salud'); await expect(est).toHaveValue(''); await area('Vida');
    await expect(est).toHaveValue('Me estanqué con la lectura');
    await est.fill('Me estanqué con la lectura y el inglés');
    await cerrar(cmPage);   // sin blur ni espera: cerrar guarda
    const it = (await items(cmPage))['mensual:2026-11'];
    expect(it.estancamientos.Vida).toBe('Me estanqué con la lectura y el inglés');
    expect(it).toMatchObject({ periodo: 'mensual', clave: '2026-11', desde: '2026-11-01', hasta: '2026-11-30' }); expect(it.editadoEn).toBeTruthy();
    await ver(cmPage, 'mensual', '2026-11'); await ir(cmPage, OV + ' [data-w="est"]'); await area('Vida');
    await expect(est).toHaveValue('Me estanqué con la lectura y el inglés');
  });

  test('aprendizajes: convertir en principio y en objetivo, sin duplicar', async ({ cmPage }) => {
    await sembrar(cmPage);
    await ver(cmPage, 'mensual', '2026-11');
    const f0 = await fila(cmPage, 0, 'Procrastiné', 'Empezar temprano', 'Bloque fijo a las 8'); await f0.locator('select').selectOption('Salud');
    const f1 = await fila(cmPage, 1, 'Gasté de más', 'Planificar', 'Tope semanal'); await f1.locator('select').selectOption('Vida');
    await f0.locator('[data-x="conv"][data-k="principio"]').click(); await expect(f0.locator('.conf')).toContainText('principio');
    await f1.locator('[data-x="conv"][data-k="objetivo"]').click(); await expect(f1.locator('.conf')).toContainText('objetivo');
    const st = await cmPage.evaluate(() => ({ p: S.principios.principios.filter((x) => x.origen && x.origen.reporte), o: S.principios.objetivos.filter((x) => x.origen && x.origen.reporte), it: S.reportes.items['mensual:2026-11'] }));
    expect(st.p).toHaveLength(1); expect(st.o).toHaveLength(1);
    expect(st.p[0]).toMatchObject({ enunciado: 'Bloque fijo a las 8', porque: 'Empezar temprano', seccion: 'Salud', fuente: 'Revisión Noviembre 2026' });
    expect(st.o[0]).toMatchObject({ texto: 'Tope semanal', horizonte: 'mensual', seccion: 'Vida' });
    expect(st.it.aprendizajes[0].convertidoA).toEqual({ tipo: 'principio', id: st.p[0].id });
    // un segundo intento (como desde otro equipo: fila sin convertidoA) no duplica
    await cerrar(cmPage);
    await cmPage.evaluate(() => { S.reportes.items['mensual:2026-11'].aprendizajes[0].convertidoA = null; });
    await ver(cmPage, 'mensual', '2026-11');
    await ir(cmPage, OV + ' [data-x="apr+"]');
    await f0.locator('[data-x="conv"][data-k="principio"]').click(); await expect(f0.locator('.conf')).toContainText('principio');
    const cuantos = () => cmPage.evaluate(() => [S.principios.principios.filter((x) => x.origen && x.origen.reporte).length, S.principios.objetivos.filter((x) => x.origen && x.origen.reporte).length]);
    expect(await cuantos()).toEqual([1, 1]);
    // editar el objetivo desde Principios conserva el origen
    await cmPage.evaluate(() => { const o = S.principios.objetivos.find((x) => x.origen); Principios.editarObjetivo(o.id); });
    await cmPage.evaluate(() => Principios.guardarObjetivo());
    expect(await cuantos()).toEqual([1, 1]);
  });

  test('horizonte del objetivo según el período: trimestral y anual', async ({ cmPage }) => {
    await sembrar(cmPage);
    for (const [per, clave] of [['trimestral', '2026-T3'], ['anual', '2026']]) {
      await ver(cmPage, per, clave);
      const f = await fila(cmPage, 0, 'e', 'a', 'Objetivo ' + per);
      await f.locator('[data-x="conv"][data-k="objetivo"]').click(); await expect(f.locator('.conf')).toBeVisible();
      expect(await cmPage.evaluate((t) => S.principios.objetivos.find((x) => x.texto === t).horizonte, 'Objetivo ' + per)).toBe(per);
      await cerrar(cmPage);
    }
  });

  test('veredicto: el acuerdo aparece recién con el texto de la IA y guarda fecha y período; el mío se guarda aparte', async ({ cmPage }) => {
    await sembrar(cmPage);
    await ver(cmPage, 'mensual', '2026-11');
    await expect(cmPage.locator(OV + ' [data-h="ia"]')).toContainText('Todavía no lo pediste');
    await expect(cmPage.locator(OV + ' [data-x="conf"]')).toHaveCount(0);
    await ir(cmPage, OV + ' [data-w="man"]');
    await cmPage.locator(OV + ' [data-w="man"]').fill('Mes parejo, bien en salud');
    await cerrar(cmPage);
    expect((await items(cmPage))['mensual:2026-11'].veredicto).toMatchObject({ manual: { texto: 'Mes parejo, bien en salud' }, conformidad: null });
    await cmPage.evaluate(() => { const i = S.reportes.items['mensual:2026-11']; i.veredicto.ia = { estado: 'listo', texto: 'Buen mes en general.', el: new Date().toISOString() }; });
    await ver(cmPage, 'mensual', '2026-11');
    await expect(cmPage.locator(OV + ' [data-h="ia"]')).toContainText('Buen mes en general.');
    await ir(cmPage, OV + ' [data-x="conf"]');
    await cmPage.locator(OV + ' [data-x="conf"]').click();
    await expect(cmPage.locator(OV + ' [data-h="ia"] .conf')).toContainText('Estás de acuerdo');
    await expect(cmPage.locator(OV + ' [data-x="ia"]')).toHaveCount(0);   // de acuerdo: no se vuelve a pedir
    const v = (await items(cmPage))['mensual:2026-11'].veredicto;
    expect(v.conformidad).toMatchObject({ periodo: 'mensual', clave: '2026-11' }); expect(v.conformidad.el).toBeTruthy();
    expect(v.manual.texto).toBe('Mes parejo, bien en salud');   // se conservan los dos
  });

  test('«Hechas» lista lo que tiene algo escrito, lo último primero, y abre sus textos', async ({ cmPage }) => {
    await sembrar(cmPage);
    await ver(cmPage, 'mensual', '2026-11'); await ir(cmPage, OV + ' [data-w="man"]'); await cmPage.locator(OV + ' [data-w="man"]').fill('Mi veredicto'); await cerrar(cmPage);
    await cmPage.clock.setFixedTime(new Date(2026, 10, 13, 12, 1));
    await ver(cmPage, 'mensual', '2026-10'); await ir(cmPage, OV + ' [data-w="agr"]'); await cmPage.locator(OV + ' [data-w="agr"]').fill('Por la salud'); await cerrar(cmPage);
    await ver(cmPage, 'mensual', '2026-11'); await cmPage.locator(OV + ' [data-x="hist"]').click();
    const h = cmPage.locator(OV + ' .hr');
    await expect(h).toHaveCount(2);
    await expect(h.nth(0)).toContainText('Octubre 2026'); await expect(h.nth(1)).toContainText('Noviembre 2026');
    await h.nth(0).locator('button').click();
    await expect(cmPage.locator(OV + ' [data-w="agr"]')).toHaveValue('Por la salud');
  });

  test('dos equipos sobre el mismo texto: avisa y quedan los dos', async ({ cmPage }) => {
    await sembrar(cmPage);
    await ver(cmPage, 'mensual', '2026-11');
    const agr = cmPage.locator(OV + ' [data-w="agr"]'), aviso = cmPage.locator(OV + ' [data-otro]');
    await ir(cmPage, OV + ' [data-w="agr"]');
    await agr.fill('primera'); await agr.blur(); await expect.poll(async () => !!(await items(cmPage))['mensual:2026-11']).toBe(true);
    await expect(aviso).toBeHidden();
    await agr.focus();
    await cmPage.evaluate(() => { const i = S.reportes.items['mensual:2026-11']; i.agradecimientos = 'del otro equipo\nprimera'; i.editadoEn = '2030-01-01T00:00:00.000Z'; });
    await agr.press('Control+End'); await agr.pressSequentially('\nmi cambio tarde');
    await expect(aviso).toBeVisible({ timeout: 8000 });
    await cerrar(cmPage);
    const it = (await items(cmPage))['mensual:2026-11'];
    expect(it.agradecimientos.split('\n').sort()).toEqual(['del otro equipo', 'mi cambio tarde', 'primera']);
    expect(it.editadoEn > '2030-01-01T00:00:00.000Z').toBe(true);
    const ev = await cmPage.evaluate(() => JSON.parse(localStorage.getItem('_syncEvents') || '[]').find((e) => e.tipo === 'reporte-conflicto'));
    expect(ev).toMatchObject({ item: 'mensual:2026-11' });
  });
});
