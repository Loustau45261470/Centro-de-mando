'use strict';
// Subpestañas en tres ventanas largas: Revisiones (compu: una parte por vez), Plan de carrera (Mapa | Materias) e Historial del Presupuesto (Movimientos | Acumulado).
// Todos los datos son inventados (la semilla de las revisiones es la de revisiones-vista.spec.js).
const fs = require('fs');
const { test, expect } = require('./support/fixtures');

const src = fs.readFileSync(__dirname + '/revisiones-vista.spec.js', 'utf8');
const semilla = new Function('return (' + src.slice(src.indexOf('function semilla(desde)'), src.indexOf('const VACIO =')) + ')')();
const SEM = '#ov-revision-semana', MES = '#ov-revision-periodo';
const TAM = [[1397, 800], [390, 844]];

const foto = async (page, nombre, w) => { if (!process.env.CAP) return; await page.waitForTimeout(1900); await page.screenshot({ path: `${process.env.CAP}/${nombre}-${w}.png` }); };
const sinDesborde = async (page, ov) => expect(await page.locator(ov + ' .cm-ov-body').evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
const pintado = (page, sel) => page.evaluate((s) => { const c = document.querySelector(s); return !!c && c.clientWidth > 40 && c.width > 40 && c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some((v, i) => i % 4 === 3 && v > 0); }, sel);
// Otro equipo: cambia la copia, la deja en la nube simulada y llega como cualquier cambio remoto.
const remoto = (page, fn) => page.evaluate(async (f) => {
  const o = JSON.parse(JSON.stringify(S)); (0, eval)('(' + f + ')')(o);
  const d = firebase.firestore().collection('appdata').doc('lifedash_v2'), v = (await d.get()).data() || {}, t = Math.max(Date.now(), (v._savedAt || 0) + 1), str = JSON.stringify(o);
  await d.set({ state: str, _savedAt: t, _wid: 'otro-' + t, _dev: 'otro', ...(v._cv ? { _cv: v._cv } : {}) }); _applyRemoteState(str, t);
}, String(fn));

async function datosRevision(page, w, h) {
  await page.setViewportSize({ width: w, height: h });
  await page.clock.setFixedTime(new Date(2027, 0, 3, 12, 0));
  await page.evaluate(semilla, '2025-08-01');
}

for (const [w, h] of TAM) test(`revisión semanal a ${w}: una parte por vez en la compu, el celular igual que antes`, async ({ cmPage: page, consoleErrors }) => {
  test.setTimeout(120000);
  await datosRevision(page, w, h);
  await page.evaluate(() => RevisionSemanalVista.abrir('2026-W50'));
  const ov = page.locator(SEM), desk = ov.locator('.rsm-desk'), tab = (n) => desk.locator(`.rsm-toc [data-rsm-go="${n}"]`), parte = (n) => desk.locator('#rsm-s' + n);
  await expect(ov).toHaveClass(/show/);
  if (w < 760) {   // celular: las tres pestañas de siempre, y lo del viejo reporte abajo
    await expect(desk).toBeHidden();
    await expect(ov.locator('.rsm-phone [role="tab"]')).toHaveCount(3);
    await expect(ov.locator('.rvp-viejos')).toBeVisible();
    await ov.locator('[data-rsm-tab="c"]').click();
    await expect(ov.locator('.rsm-pane[data-pane="c"]')).toBeVisible();
    await sinDesborde(page, SEM);
    expect(consoleErrors).toEqual([]);
    return;
  }
  await expect(desk.locator('.rsm-toc[role="tablist"] [role="tab"]')).toHaveCount(8);
  await expect(desk.locator('[role="tabpanel"]')).toHaveCount(8);
  const soloVe = async (n) => {
    for (let i = 1; i <= 8; i++) { await expect(parte(i))[i === n ? 'toBeVisible' : 'toBeHidden'](); await expect(tab(i)).toHaveAttribute('aria-selected', String(i === n)); }
    await expect(desk.locator('.rsm-notas'))[n === 2 ? 'toBeVisible' : 'toBeHidden']();
    await expect(ov.locator('.rvp-viejos'))[n === 8 ? 'toBeVisible' : 'toBeHidden']();
  };
  await soloVe(1);
  for (let n = 1; n <= 8; n++) {
    await tab(n).click();
    await soloVe(n);
    expect((await parte(n).innerText()).length).toBeGreaterThan(40);
    await sinDesborde(page, SEM);
    await foto(page, 'semana-' + n, w);
  }
  await expect(parte(2).locator('.rsm-kt')).toHaveCount(1);
  await expect(parte(3).locator('.rsm-dg')).toHaveCount(1);

  // al cambiar de parte desde abajo de todo, el índice y el comienzo de la parte quedan a la vista
  await tab(2).click();
  await ov.locator('.cm-ov-body').evaluate((e) => { e.scrollTop = e.scrollHeight; });
  await tab(4).click();
  await expect.poll(() => page.evaluate((s) => { const o = document.querySelector(s), t = o.querySelector('.rsm-desk .rsm-toc').getBoundingClientRect(), p = o.querySelector('#rsm-s4').getBoundingClientRect(); return p.top >= t.bottom - 1 && p.top < innerHeight - 200; }, SEM)).toBe(true);

  // lo que se está escribiendo sigue ahí al volver
  await tab(7).click();
  await parte(7).locator('form[data-k="pro"] input').fill('Algo a medio escribir');
  await tab(8).click();
  await parte(8).locator('.rsm-nota').fill('Una respuesta mía');
  await ov.locator('.rvp-viejos [data-w="agr"]').fill('Gracias por el viaje');
  await tab(1).click();
  await tab(7).click();
  await expect(parte(7).locator('form[data-k="pro"] input')).toHaveValue('Algo a medio escribir');
  await tab(8).click();
  await expect(parte(8).locator('.rsm-nota')).toHaveValue('Una respuesta mía');
  await expect(ov.locator('.rvp-viejos [data-w="agr"]')).toHaveValue('Gracias por el viaje');

  // repintar (marcar una promesa de la semana pasada) conserva la parte
  await tab(4).click();
  const sinHacer = await parte(4).locator('.rsm-mh').first().innerText();
  await parte(4).locator('[data-a="mover"]').first().click();   // «Al lunes»: rehace toda la revisión
  await expect.poll(() => parte(4).locator('.rsm-mh').first().innerText()).not.toBe(sinHacer);
  await soloVe(4);
  // un cambio del otro equipo no mueve de parte
  await tab(6).click();
  await remoto(page, (o) => { o.reportes.items['semanal:2026-W50'].agradecimientos = 'Desde el otro equipo'; o.reportes.items['semanal:2026-W50'].editadoEn = '2027-01-03T20:00:00.000Z'; });
  await expect.poll(() => ov.locator('.rvp-viejos [data-w="agr"]').inputValue()).toContain('Desde el otro equipo');
  await soloVe(6);
  // cambiar de semana vuelve al Resumen
  await ov.locator('.rvp-top .riel > [data-x="ir"]').last().click();
  await expect(ov.locator('.cm-ov-title').first()).toContainText('Semana 51');
  await soloVe(1);
  expect(consoleErrors).toEqual([]);
});

for (const [w, h] of TAM) test(`revisión del mes a ${w}: parte por parte, sin nada vacío ni mal medido`, async ({ cmPage: page, consoleErrors }) => {
  test.setTimeout(120000);
  await datosRevision(page, w, h);
  await page.evaluate(() => RevisionPeriodo.abrir('mensual', '2026-12'));
  const ov = page.locator(MES), tab = (n) => ov.locator(`.rsm-toc.nv [data-k="${n}"]`), parte = (n) => ov.locator('#rvp-s' + n);
  await expect(ov).toHaveClass(/show/);
  await expect(ov.locator('.rsm-sec[data-t]')).toHaveCount(8);
  const reactor = () => pintado(page, MES + ' canvas[data-rx]');
  await ov.locator('canvas[data-rx]').scrollIntoViewIfNeeded();   // en el celular queda más abajo: se dibuja al verse
  await expect.poll(reactor).toBe(true);
  if (w < 760) {   // celular: las tres pestañas de siempre
    await expect(ov.locator('.rsm-toc.nv')).toBeHidden();
    await expect(parte(1)).toBeVisible(); await expect(parte(2)).toBeVisible(); await expect(parte(4)).toBeHidden();
    await ov.locator('[data-x="apreg"]').click();
    await expect(ov.locator('.tabsm [data-k="c"]')).toHaveAttribute('aria-selected', 'true');
    await expect(ov.locator('[data-h="preg"]')).toBeVisible();
    await sinDesborde(page, MES);
    expect(consoleErrors).toEqual([]);
    return;
  }
  const soloVe = async (n) => { for (let i = 1; i <= 8; i++) { await expect(parte(i))[i === n ? 'toBeVisible' : 'toBeHidden'](); await expect(tab(i)).toHaveAttribute('aria-selected', String(i === n)); } };
  await expect(ov.locator('.rsm-toc.nv[role="tablist"] [role="tab"]')).toHaveCount(8);
  await soloVe(1);
  for (let n = 1; n <= 8; n++) {
    await tab(n).click();
    await soloVe(n);
    expect((await parte(n).innerText()).length).toBeGreaterThan(40);
    // lo que entra animado terminó de entrar y las cuentas llegan a su valor
    await ov.locator('.cm-ov-body').evaluate((e) => { e.scrollTop = e.scrollHeight; });
    await expect.poll(() => parte(n).evaluate((s) => [...s.querySelectorAll('.rv:not(.in)')].filter((e) => e.getClientRects().length).length)).toBe(0);
    await expect.poll(() => parte(n).evaluate((s) => [...s.querySelectorAll('[data-cu]')].filter((e) => e.getClientRects().length && +e.dataset.cu !== 0 && /^\D*0(,0)?\D*$/.test(e.textContent)).length)).toBe(0);
    await sinDesborde(page, MES);
    await ov.locator('.cm-ov-body').evaluate((e) => { e.scrollTop = 0; });
    await foto(page, 'mes-' + n, w);
  }
  await tab(1).click();
  await expect.poll(reactor).toBe(true);

  // la pastilla de preguntas abre su parte
  await ov.locator('[data-x="apreg"]').click();
  await soloVe(8);
  await expect(ov.locator('[data-h="preg"]')).toBeInViewport();

  // lo escrito sigue al volver; repintar conserva la parte
  await ov.locator('[data-w="man"]').fill('Un buen mes en general');
  await tab(7).click();
  await ov.locator('form[data-k="pro"] input').fill('A medio escribir');
  await tab(2).click();
  await tab(7).click();
  await expect(ov.locator('form[data-k="pro"] input')).toHaveValue('A medio escribir');
  await tab(8).click();
  await expect(ov.locator('[data-w="man"]')).toHaveValue('Un buen mes en general');
  await tab(7).click();
  await ov.locator('form[data-k="pro"] button').click();   // agregar: repinta los bloques
  await expect(ov.locator('[data-h="mcp"] .hx.v')).toContainText('Lo agregaste vos.');
  await soloVe(7);
  await page.setViewportSize({ width: 700, height: h });   // pasar a angosto y volver rehace toda la pantalla
  await expect(ov.locator('.tabsm')).toBeVisible();
  await page.setViewportSize({ width: w, height: h });
  await soloVe(7);
  await remoto(page, (o) => { const it = o.reportes.items['mensual:2026-12']; it.agradecimientos = 'Desde el otro equipo'; it.editadoEn = '2027-01-03T23:00:00.000Z'; });
  await expect.poll(() => ov.locator('[data-w="agr"]').inputValue()).toContain('Desde el otro equipo');
  await soloVe(7);
  // cambiar de período vuelve al Resumen, y el reactor se dibuja
  await ov.locator('.rvp-top .riel > [data-x="ir"]').first().click();
  await expect(ov.locator('.cm-ov-title')).toHaveText('Noviembre 2026');
  await soloVe(1);
  await expect.poll(reactor).toBe(true);
  expect(consoleErrors).toEqual([]);
});

for (const [periodo, clave] of [['trimestral', '2026-T4'], ['semestral', '2026-S2'], ['anual', '2026']]) test(`revisión ${periodo} a 1397: parte por parte, con gráficos y cuentas bien`, async ({ cmPage: page, consoleErrors }) => {
  test.setTimeout(150000);
  await datosRevision(page, 1397, 800);
  await page.evaluate(([p, c]) => RevisionPeriodo.abrir(p, c), [periodo, clave]);
  const ov = page.locator(MES), tab = (n) => ov.locator(`.rsm-toc.nv [data-k="${n}"]`), parte = (n) => ov.locator('#rvp-s' + n), cuerpo = ov.locator('.cm-ov-body');
  await expect(ov).toHaveClass(/show/);
  await expect(ov.locator('.rsm-toc.nv[role="tablist"] [role="tab"]')).toHaveCount(8);
  const soloVe = async (n) => { for (let i = 1; i <= 8; i++) { await expect(parte(i))[i === n ? 'toBeVisible' : 'toBeHidden'](); await expect(tab(i)).toHaveAttribute('aria-selected', String(i === n)); } };
  const reactor = () => pintado(page, MES + ' canvas[data-rx]');
  await soloVe(1);
  await expect.poll(reactor).toBe(true);
  for (let n = 1; n <= 8; n++) {
    await tab(n).click();
    await soloVe(n);
    expect((await parte(n).innerText()).length).toBeGreaterThan(40);
    await cuerpo.evaluate((e) => { e.scrollTop = e.scrollHeight; });
    await expect.poll(() => parte(n).evaluate((s) => [...s.querySelectorAll('.rv:not(.in)')].filter((e) => e.getClientRects().length).length)).toBe(0);
    await expect.poll(() => parte(n).evaluate((s) => [...s.querySelectorAll('[data-cu]')].filter((e) => e.getClientRects().length && +e.dataset.cu !== 0 && /^\D*0(,0)?\D*$/.test(e.textContent)).length)).toBe(0);
    expect(await parte(n).evaluate((s) => [...s.querySelectorAll('svg.svg')].filter((e) => e.getClientRects().length && e.getBoundingClientRect().width < 40).length)).toBe(0);
    await sinDesborde(page, MES);
  }
  await ov.locator('[data-x="apreg"]').click();
  await soloVe(8);
  await ov.locator('[data-w="man"]').fill('Balance escrito a mano');
  await tab(2).click();
  await tab(8).click();
  await expect(ov.locator('[data-w="man"]')).toHaveValue('Balance escrito a mano');
  await tab(7).click();
  await ov.locator('form[data-k="pro"] input').fill('Algo nuevo');
  await ov.locator('form[data-k="pro"] button').click();   // repinta los bloques
  await expect(ov.locator('[data-h="mcp"] .hx.v')).toContainText('Lo agregaste vos.');
  await soloVe(7);
  await remoto(page, `(o) => { const k = '${periodo}:${clave}'; o.reportes.items[k].agradecimientos = 'Desde el otro equipo'; o.reportes.items[k].editadoEn = '2027-01-03T23:00:00.000Z'; }`);
  await expect.poll(() => ov.locator('[data-w="agr"]').inputValue()).toContain('Desde el otro equipo');
  await soloVe(7);
  const titulo = await ov.locator('.cm-ov-title').innerText();
  await ov.locator('.rvp-top .riel > [data-x="ir"]').first().click();
  await expect(ov.locator('.cm-ov-title')).not.toHaveText(titulo);
  await soloVe(1);
  await expect.poll(reactor).toBe(true);
  expect(consoleErrors).toEqual([]);
});

async function datosCarrera(page) {
  await page.evaluate(() => {
    const unicos = [...new Set(Object.values(CORR_SUBID).concat(['s4_10']))], porAnio = {};
    unicos.forEach((id) => { const y = 'y' + id[1]; (porAnio[y] = porAnio[y] || []).push(id); });
    const done = new Set(['s1_1', 's1_3', 's1_4', 's1_5', 's1_6', 's1_8']);
    S.lawProgress = { years: Object.keys(porAnio).sort().map((y) => ({ id: y, label: 'Año ' + y.slice(1), subjects: porAnio[y].map((id) => ({ id, name: 'Materia ' + id, done: done.has(id) })) })) };
    S.carrera = { regular: { '10-550': true, '60-510': true }, pick: {} };
    S.lawPlan = []; S.sgc = S.sgc || {}; S.sgc.finales = []; S.lawMilestones = [];
    switchTab('conocimiento', document.querySelector('.nav-btn[onclick*="conocimiento"]'));
  });
}

for (const [w, h] of TAM) test(`plan de carrera a ${w}: Mapa y Materias, con los años plegados`, async ({ cmPage: page, consoleErrors }) => {
  await page.setViewportSize({ width: w, height: h });
  await datosCarrera(page);
  await page.evaluate(() => Correlativas.open());
  const ov = page.locator('#ov-carrera'), mapa = ov.locator('#cr-tab-mapa'), materias = ov.locator('#cr-tab-materias'), anios = ov.locator('details.corr-year-group');
  await expect(ov.locator('[role="tablist"] [role="tab"]')).toHaveCount(2);
  await expect(mapa).toHaveAttribute('aria-selected', 'true');
  await expect(ov.locator('#cmz-card')).toBeVisible();
  await expect(ov.locator('.cmz-nd')).toHaveCount(49);
  await expect(ov.locator('#corr-list')).toBeHidden();
  await expect(ov.locator('#corr-search')).toBeHidden();
  await foto(page, 'carrera-mapa', w);
  await materias.click();
  await expect(materias).toHaveAttribute('aria-selected', 'true');
  await expect(ov.locator('#cmz-card')).toBeHidden();
  await expect(ov.locator('#corr-counters .corr-ctr')).toHaveCount(5);
  await expect(ov.locator('#corr-search')).toBeVisible();
  await expect(ov.locator('#corr-chips-estado .corr-chip').first()).toBeVisible();
  const abiertos = () => anios.evaluateAll((l) => l.filter((d) => d.open).map((d) => d.dataset.anio));
  const total = await anios.count();
  expect(total).toBeGreaterThanOrEqual(4);
  await expect(ov.locator('#corr-list .corr-card')).toHaveCount(49);   // nada se saca: están todas, plegadas por año
  const primero = await page.evaluate(() => Math.min(...CORR_SUBJECTS.filter((s) => ['cursar', 'cursando', 'rendir'].includes(Correlativas.computeStatus(s)) || Correlativas.estado(s.code) === 'regular').map((s) => s.anio)));
  expect(await abiertos()).toEqual([String(primero)]);
  await sinDesborde(page, '#ov-carrera');
  await foto(page, 'carrera-materias', w);
  // con búsqueda o filtro, abiertos todos los que tienen resultados
  await ov.locator('#corr-search').fill('derecho');
  expect((await abiertos()).length).toBe(await anios.count());
  expect(await anios.count()).toBeGreaterThan(1);
  await ov.locator('#corr-search').fill('');
  expect(await abiertos()).toEqual([String(primero)]);
  // lo que se abre o cierra a mano queda así al repintar
  const otro = String(primero === 1 ? 3 : 1);
  await ov.locator(`details[data-anio="${otro}"] > summary`).click();
  await ov.locator(`details[data-anio="${primero}"] > summary`).click();
  await page.evaluate(() => Correlativas.repintar());
  expect(await abiertos()).toEqual([otro]);
  await ov.locator(`details[data-anio="${otro}"] .corr-btn`, { hasText: 'Regularizada' }).first().click();
  expect(await abiertos()).toEqual([otro]);
  // la pestaña elegida se conserva al repintar; volver al mapa lo dibuja bien
  await expect(materias).toHaveAttribute('aria-selected', 'true');
  await mapa.click();
  await expect.poll(() => ov.locator('#cmz-card svg').evaluate((s) => s.getBoundingClientRect().width)).toBeGreaterThan(200);
  expect(consoleErrors).toEqual([]);
});

for (const [w, h] of TAM) test(`historial a ${w}: Movimientos y Acumulado`, async ({ cmPage: page, consoleErrors }) => {
  await page.setViewportSize({ width: w, height: h });
  await page.evaluate(() => {
    switchTab('finanzas', document.querySelector('[data-tab="finanzas"]')); ensureTxnCategories();
    const [a, b] = BUDGET_EXPENSE_CATS, hoy = new Date(), f = (m) => { const d = new Date(hoy.getFullYear(), hoy.getMonth() - m, 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-01'; };
    S.transactions = [0, 1, 2, 3, 4, 5].flatMap((m) => [{ id: 'a' + m, type: 'expense', name: 'Gasto ' + m, amount: 9000 + m * 1000, currency: 'ARS', category: a, date: f(m) }, { id: 'b' + m, type: 'expense', name: 'Otro ' + m, amount: 4000, currency: 'ARS', category: b, date: f(m) }]);
    txnActiveMonth = null; renderActivity(); openHistorialOverlay();
  });
  const ov = page.locator('#ov-budget'), sub = (k) => ov.locator(`#histSubs [data-sub="${k}"]`);
  const enMovimientos = async () => {
    await expect(sub('movimientos')).toHaveAttribute('aria-selected', 'true');
    await expect(ov.locator('#activityList')).toBeVisible();
    await expect(ov.locator('#txnHistCatFilter')).toBeVisible();
    await expect(ov.locator('#gacc-card')).toBeHidden();
  };
  await enMovimientos();
  await expect(ov.locator('#histSubs[role="tablist"] [role="tab"]')).toHaveCount(2);
  await foto(page, 'historial-movimientos', w);
  await sub('acumulado').click();
  await expect(sub('acumulado')).toHaveAttribute('aria-selected', 'true');
  await expect(ov.locator('#gacc-card')).toBeVisible();
  await expect(ov.locator('#activityList')).toBeHidden();
  await expect(ov.locator('#txnHistCatFilter')).toBeHidden();
  for (const c of ['#gaccDonut', '#gaccBars']) await expect.poll(() => pintado(page, c)).toBe(true);
  await expect(ov.locator('#gaccTable .va-r.tt')).toHaveCount(1);
  await sinDesborde(page, '#ov-budget');
  await foto(page, 'historial-acumulado', w);
  // cambiar de pestaña grande y volver no cambia la elegida; abrir el historial de nuevo arranca en Movimientos
  await ov.locator('#bd-tab-fondos').click();
  await ov.locator('#bd-tab-historial').click();
  await expect(ov.locator('#gacc-card')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.evaluate(() => openHistorialOverlay());
  await enMovimientos();
  expect(consoleErrors).toEqual([]);
});
