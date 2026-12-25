// Cierre del día: un borrador abierto en este equipo no pisa el cierre que llegó del otro. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');

const HOY = '2026-12-03', MAN = '2026-12-04';

test.beforeEach(async ({ cmPage: page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium-desktop', 'una sola vez alcanza');
  await page.clock.setFixedTime(new Date(2026, 11, 3, 23, 41));
  await page.evaluate(() => {
    const clon = (o) => JSON.parse(JSON.stringify(o));
    const toasts = [];
    window.saveState = () => {}; window.showToast = (m) => toasts.push(String(m));
    S.foco = { dias: {}, pantalla: {}, chequeos: [], config: { horas: [] } }; S.goals = {};
    localStorage.removeItem('cm_fo_draft');
    window.T = { toasts, remoto: (cambio) => { const base = clon(S), otro = clon(S); (0, eval)('(' + cambio + ')')(otro); S = clon(_mergeStates(base, clon(S), otro)); } };
  });
});
test.afterEach(async ({ consoleErrors }) => { expect(consoleErrors).toEqual([]); });

// El cierre completo hecho en el otro equipo (con las mismas funciones que usa la app).
const cierreOtro = (page) => page.evaluate(() => T.remoto(`(s) => {
  const debo = foSincronizarDebo(s, '2026-12-04', [{ texto: 'Del celu', hora: '08:30', goalId: '' }], [], () => 'gcel');
  foGuardarDia(s.foco, '2026-12-03', 5, 4, 'Nota del celu', { repetir: ['Rep del celu'], noRepetir: ['No del celu'], debo, respuesta: 'Resp del celu', pregunta: FO_PREGUNTAS[1] });
}`));
const abrir = async (page) => { await page.evaluate(() => Foco.abrirCierre()); await expect(page.locator('#ov-foco-cierre.show #fo-cierre-host')).toBeVisible(); };
const cerrarVentana = async (page) => { await page.evaluate(() => CMOverlay.close('ov-foco-cierre')); await expect(page.locator('#ov-foco-cierre.show')).toHaveCount(0); };
const irA = (page, n) => page.locator('#ov-foco-cierre .cd-st[data-n="' + n + '"]').click();
const puntos = async (page, a, e) => { await page.locator(`#ov-foco-cierre .cd-n[data-f="atencion"][data-n="${a}"]`).click(); await page.locator(`#ov-foco-cierre .cd-n[data-f="energia"][data-n="${e}"]`).click(); };
const cerrarDia = (page) => page.locator('#ov-foco-cierre .cd-go.p').click();
const registro = (page) => page.evaluate((d) => { const r = S.foco.dias[d]; return { atencion: r.atencion, energia: r.energia, nota: r.nota, repetir: r.repetir, noRepetir: r.noRepetir, debo: r.debo.map((x) => x.texto), respuesta: r.respuesta }; }, HOY);
const metas = (page) => page.evaluate((d) => (S.goals[d] || []).map((g) => g.text), MAN);
const DEL_CELU = { atencion: 5, energia: 4, nota: 'Nota del celu', repetir: ['Rep del celu'], noRepetir: ['No del celu'], debo: ['Del celu'], respuesta: 'Resp del celu' };

test('borrador sin cambios: al reabrir vale el cierre del otro equipo', async ({ cmPage: page }) => {
  await abrir(page); await irA(page, 4); await cerrarVentana(page);
  await cierreOtro(page);
  await abrir(page);
  await expect(page.locator('#fo-nota')).toHaveValue('Nota del celu');
  await cerrarDia(page);
  expect(await registro(page)).toEqual(DEL_CELU);
  expect(await metas(page)).toEqual(['Del celu']);
});

test('ventana abierta sin cambios: al guardar vale el cierre del otro equipo', async ({ cmPage: page }) => {
  // ya había un cierre de hoy: se abre para corregirlo y, con la ventana abierta, llega la corrección del celu
  await page.evaluate((d) => foGuardarDia(S.foco, d, 1, 1, 'Nota vieja', { repetir: ['Rep vieja'], noRepetir: [], debo: [], respuesta: '' }), HOY);
  await abrir(page); await irA(page, 4);
  await cierreOtro(page);
  await cerrarDia(page);
  expect(await registro(page)).toEqual(DEL_CELU);
  expect(await metas(page)).toEqual(['Del celu']);
});

test('campos tocados: se escribe solo lo tocado, se suman las listas y las DEBO, y el choque se avisa', async ({ cmPage: page }) => {
  await abrir(page); await irA(page, 2);
  await page.locator('.cd-add[data-box="rep"] input').fill('Rep de la compu'); await page.locator('.cd-add[data-box="rep"] button').click();
  await irA(page, 3); await page.locator('.cd-dt[data-i="0"]').fill('De la compu');
  await irA(page, 4); await puntos(page, 2, 3); await page.fill('#fo-nota', 'Nota de la compu'); await cerrarVentana(page);
  await cierreOtro(page);
  await abrir(page); await cerrarDia(page);
  expect(await registro(page)).toEqual({ atencion: 2, energia: 3, nota: 'Nota de la compu', repetir: ['Rep del celu', 'Rep de la compu'], noRepetir: ['No del celu'], debo: ['Del celu', 'De la compu'], respuesta: 'Resp del celu' });
  expect((await metas(page)).sort()).toEqual(['De la compu', 'Del celu']);
  expect((await page.evaluate(() => T.toasts)).join(' ')).toContain('nota');
});

test('tres DEBO del otro equipo y una escrita acá: entra la de acá y ninguna meta se borra', async ({ cmPage: page }) => {
  await abrir(page); await irA(page, 3); await page.locator('.cd-dt[data-i="0"]').fill('De la compu');
  await page.evaluate(() => T.remoto(`(s) => {
    let n = 0; const debo = foSincronizarDebo(s, '2026-12-04', ['Uno', 'Dos', 'Tres'].map((texto) => ({ texto, hora: '', goalId: '' })), [], () => 'g' + (++n));
    foGuardarDia(s.foco, '2026-12-03', 5, 4, '', { debo });
  }`));
  await irA(page, 4); await cerrarDia(page);
  expect((await registro(page)).debo).toEqual(['Uno', 'Dos', 'De la compu']);
  expect((await metas(page)).sort()).toEqual(['De la compu', 'Dos', 'Tres', 'Uno']);
});

test('una DEBO del otro equipo quitada a la vista sí borra su meta', async ({ cmPage: page }) => {
  await abrir(page); await cerrarVentana(page);
  await cierreOtro(page);
  await abrir(page); await irA(page, 3); await page.locator('.cd-dt[data-i="0"]').fill('');
  await irA(page, 4); await cerrarDia(page);
  expect((await registro(page)).debo).toEqual([]);
  expect(await metas(page)).toEqual([]);
});

test('borrador guardado y página recargada: lo tocado queda y lo demás es del otro equipo', async ({ cmPage: page }) => {
  await abrir(page); await irA(page, 4); await page.fill('#fo-nota', 'Nota de la compu'); await cerrarVentana(page);
  await cierreOtro(page);
  await page.evaluate((d) => { S.foco.dias[d].cerradoEn = Date.now() + 60000; _foDraft = null; }, HOY);   // como al recargar: queda solo la copia local
  await abrir(page);
  await expect(page.locator('#fo-nota')).toHaveValue('Nota de la compu');
  await cerrarDia(page);
  expect(await registro(page)).toEqual({ ...DEL_CELU, nota: 'Nota de la compu' });
  expect(await metas(page)).toEqual(['Del celu']);
});

// Borrador guardado por la versión anterior (sin base), más nuevo que el cierre del otro equipo.
const borradorViejo = (page, campos) => page.evaluate(({ d, campos }) => {
  localStorage.setItem('cm_fo_draft', JSON.stringify(Object.assign({ ds: d, t: Date.now() + 60000, paso: 4, atencion: null, energia: null, notaTmp: '', repetir: [], noRepetir: [], debo: [], pi: 0, respuesta: '' }, campos)));
  _foDraft = null;
}, { d: HOY, campos });

test('borrador sin base y vacío: no borra nada del cierre del otro equipo', async ({ cmPage: page }) => {
  await cierreOtro(page);
  await borradorViejo(page, {});
  await abrir(page); await puntos(page, 2, 3); await cerrarDia(page);
  expect(await registro(page)).toEqual({ ...DEL_CELU, atencion: 2, energia: 3 });
  expect(await metas(page)).toEqual(['Del celu']);
});

test('borrador sin base con texto: se conserva, listas y DEBO se suman y no borra metas', async ({ cmPage: page }) => {
  await cierreOtro(page);
  await borradorViejo(page, { atencion: 1, notaTmp: 'Nota de la compu', repetir: ['Rep de la compu'], debo: [{ texto: 'De la compu', hora: '', goalId: '' }] });
  await abrir(page); await cerrarDia(page);
  expect(await registro(page)).toEqual({ ...DEL_CELU, atencion: 1, nota: 'Nota de la compu', repetir: ['Rep del celu', 'Rep de la compu'], debo: ['Del celu', 'De la compu'] });
  expect((await metas(page)).sort()).toEqual(['De la compu', 'Del celu']);
  expect((await page.evaluate(() => T.toasts)).join(' ')).toContain('atención');
});

test('atención y energía cambiadas en los dos: entran en el cartel de aviso', async ({ cmPage: page }) => {
  await abrir(page); await irA(page, 4); await puntos(page, 2, 3); await cerrarVentana(page);
  await cierreOtro(page);
  await abrir(page); await cerrarDia(page);
  expect(await registro(page)).toEqual({ ...DEL_CELU, atencion: 2, energia: 3 });
  expect((await page.evaluate(() => T.toasts)).join(' ')).toContain('atención, energía');
});
