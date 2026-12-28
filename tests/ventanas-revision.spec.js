// Revisión semanal abierta mientras el otro equipo escribe: guardar acá combina (lo que se abrió, lo tocado acá y lo que hay en S) y no pisa.
// El cambio llega por _applyRemoteState. Semana 49 cerrándose (dom 6/12/2026); la que entra es la 50. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');

test.afterEach(async ({ consoleErrors }) => { expect(consoleErrors).toEqual([]); });

const it_ = (id, text) => ({ id, text, why: '', from: '' });
const ENTRADA = { hechaEl: null, mantener: [it_('m1', 'Mantener uno')], cambiar: [it_('c1', 'Cambiar uno')], probar: [it_('p1', 'Probar uno')],
  promesas: [{ id: 'p1', text: 'Probar uno', why: '', done: false, resuelta: false }], pregunta: '¿Pregunta guardada?', nota: 'Nota inicial', lmi: 'Lo inicial', movidas: [], archivadas: [] };
const PREVIAS = [{ id: 'w1', text: 'Previa uno', done: false }, { id: 'w2', text: 'Previa dos', done: false }];

async function abrir(page, entrada = ENTRADA) {
  await page.clock.setFixedTime(new Date(2026, 11, 6, 21, 15));
  await page.evaluate(({ entrada, previas }) => {
    window.saveState = () => {};   // no sube nada: la nube de prueba no tiene lo del otro equipo
    S.habitTrackers = { vida: [], salud: [], conocimiento: [], finanzas: [], ia: [] }; S.goals = {}; S.foco = { dias: {}, chequeos: [], pantalla: {}, config: { horas: [] } };
    S.revisionSemanal = { '2026-W49': { hechaEl: '2026-11-29', promesas: previas, nota: '', movidas: [], archivadas: [] } };
    if (entrada) S.revisionSemanal['2026-W50'] = entrada;
    abrirRevisionSemanalVista();
  }, { entrada, previas: PREVIAS });
  await expect(page.locator('#ov-revision-semana.show')).toBeVisible();
}
const llega = (page, cambio) => page.evaluate((f) => {
  clearTimeout(_fbSaveTid); window._fbSave = () => {};   // un guardado en espera contra la nube de prueba (sin lo del otro equipo) lo desharía
  const o = JSON.parse(JSON.stringify(S)); (0, eval)('(' + f + ')')(o.revisionSemanal['2026-W50'] || (o.revisionSemanal['2026-W50'] = {}), o); _applyRemoteState(JSON.stringify(o), Date.now());
}, String(cambio));
const ent = (page, k = '2026-W50') => page.evaluate((c) => JSON.parse(JSON.stringify(S.revisionSemanal[c] || null)), k);
const textos = (l) => (l || []).map((x) => x.text);
// En el celular la vista son 3 pestañas; en la compu se ve una parte por vez. Se toca la pestaña que corresponde y después lo que se ve.
async function en(page, pestana, sel) {
  const tab = page.locator(`#ov-revision-semana [data-rsm-tab="${pestana}"]`);
  if (await tab.isVisible()) await tab.click();
  else {
    const campo = page.locator('#ov-revision-semana .rsm-desk').locator(sel).first();
    const n = await campo.evaluate((e) => ((e.closest('section[id^="rsm-s"]') || {}).id || '').slice(5));
    const parte = page.locator(`#ov-revision-semana .rsm-toc [data-rsm-go="${n}"]`);
    if (!(await campo.isVisible()) && await parte.isVisible()) await parte.click();
  }
  return page.locator('#ov-revision-semana').locator(sel).filter({ visible: true }).first();
}
const escribir = async (page, sel, texto) => (await en(page, 'c', sel)).fill(texto);
const agregar = async (page, k, texto) => { const i = await en(page, 'c', `form.rsm-add[data-k="${k}"] input`); await i.fill(texto); await i.press('Enter'); };

const allaSumaYEdita = (e) => {
  e.mantener.push({ id: 'm2', text: 'Mantener de allá', why: '', from: '' });
  e.cambiar[0].text = 'Cambiar editado allá';
  e.promesas.push({ id: 'm2', text: 'Mantener de allá', why: '', done: false, resuelta: false });
  e.lmi = 'Lo de allá';
};

test('lo agregado y editado en el otro equipo queda al guardar algo acá, y se ve', async ({ cmPage: page }) => {
  await abrir(page);
  await llega(page, allaSumaYEdita);
  await agregar(page, 'pro', 'Probar de acá');
  await expect.poll(async () => textos((await ent(page)).probar)).toEqual(['Probar uno', 'Probar de acá']);
  const e = await ent(page);
  expect(textos(e.mantener)).toEqual(['Mantener uno', 'Mantener de allá']);
  expect(textos(e.cambiar)).toEqual(['Cambiar editado allá']);
  expect(e.promesas.map((p) => p.id)).toEqual(['p1', 'm2']);
  expect([e.lmi, e.nota, e.pregunta]).toEqual(['Lo de allá', 'Nota inicial', '¿Pregunta guardada?']);
  await expect(await en(page, 'c', '.rsm-lmi')).toHaveValue('Lo de allá');
  await expect(await en(page, 'c', '.rsm-ed[data-id="c1"]')).toHaveValue('Cambiar editado allá');
  await expect(await en(page, 'c', '.rsm-ed[data-id="m2"]')).toHaveValue('Mantener de allá');
});

test('en un mismo campo gana lo tocado acá; lo no tocado queda como está', async ({ cmPage: page }) => {
  await abrir(page);
  await llega(page, (e) => { e.nota = 'Nota de allá'; e.lmi = 'Lo de allá'; e.pregunta = '¿Otra de allá?'; e.mantener[0].text = 'Mantener de allá'; e.probar[0].text = 'Probar de allá'; });
  await escribir(page, '.rsm-nota', 'Nota de acá');
  await (await en(page, 'c', '.rsm-ed[data-id="m1"]')).fill('Mantener de acá');
  await expect.poll(async () => (await ent(page)).nota).toBe('Nota de acá');
  await expect.poll(async () => textos((await ent(page)).mantener)).toEqual(['Mantener de acá']);
  const e = await ent(page);
  expect([e.lmi, e.pregunta, textos(e.probar)[0], e.promesas[0].text]).toEqual(['Lo de allá', '¿Otra de allá?', 'Probar de allá', 'Probar de allá']);
});

test('lo borrado acá se borra, lo borrado allá no vuelve, y el segundo guardado sigue combinando', async ({ cmPage: page }) => {
  await abrir(page);
  await llega(page, allaSumaYEdita);
  await (await en(page, 'c', '.rsm-x[data-a="del"][data-id="m1"]')).click();
  await expect.poll(async () => textos((await ent(page)).mantener)).toEqual(['Mantener de allá']);
  await llega(page, (e) => { e.probar = []; e.promesas = e.promesas.filter((p) => p.id !== 'p1'); e.cambiar.push({ id: 'c9', text: 'Segunda de allá', why: '', from: '' }); e.nota = 'Segunda nota'; });
  await escribir(page, '.rsm-lmi', 'Lo último de acá');
  await expect.poll(async () => (await ent(page)).lmi).toBe('Lo último de acá');
  const e = await ent(page);
  expect([textos(e.mantener), textos(e.cambiar), textos(e.probar), e.promesas.map((p) => p.id), e.nota])
    .toEqual([['Mantener de allá'], ['Cambiar editado allá', 'Segunda de allá'], [], ['m2'], 'Segunda nota']);
  await expect(await en(page, 'c', '.rsm-nota')).toHaveValue('Segunda nota');
  await expect(page.locator('#ov-revision-semana .rsm-ed[data-id="p1"]')).toHaveCount(0);
});

// El guardado solo (medio segundo después de escribir) puede caer con el cursor ya en otro campo: lo que entra de allá no lo pisa ni lo mueve.
for (const [nombre, sel] of [['el renglón de «agregar»', 'form.rsm-add[data-k="man"] input'], ['un ítem que se está mirando', '.rsm-ed[data-id="p1"]']]) {
  test(`al entrar lo de allá no se pierde lo escrito a medias ni el foco en ${nombre}`, async ({ cmPage: page }) => {
    await abrir(page);
    const campo = await en(page, 'c', sel);
    if (sel.includes('rsm-add')) await campo.fill('a medio escribir'); else await campo.focus();
    await llega(page, allaSumaYEdita);
    await page.evaluate(() => { const n = document.querySelector('#ov-revision-semana .rsm-nota'); n.value = 'Nota de acá'; n.dispatchEvent(new Event('input', { bubbles: true })); });
    // sin `en`: en el celular toca la pestaña y se llevaría el foco
    await expect(page.locator('#ov-revision-semana .rsm-ed[data-id="m2"]').filter({ visible: true })).toHaveValue('Mantener de allá');
    await expect(campo).toBeFocused();
    await expect(campo).toHaveValue(sel.includes('rsm-add') ? 'a medio escribir' : 'Probar uno');
  });
}

test('abierta sin nada guardado: la primera vez que guarda el otro equipo tampoco se pisa', async ({ cmPage: page }) => {
  await abrir(page, null);
  await llega(page, (e) => Object.assign(e, { hechaEl: null, mantener: [{ id: 'z1', text: 'Sola de allá', why: '', from: '' }], cambiar: [], probar: [], promesas: [{ id: 'z1', text: 'Sola de allá', why: '', done: true, resuelta: true }], nota: 'Allá primero', lmi: '', movidas: [], archivadas: [] }));
  await agregar(page, 'pro', 'Probar de acá');
  await expect.poll(async () => textos((await ent(page)).probar)).toEqual(['Probar de acá']);
  const e = await ent(page);
  expect([textos(e.mantener), e.nota, e.promesas.map((p) => [p.id, p.done])]).toEqual([['Sola de allá'], 'Allá primero', [['z1', true]]]);
});

test('cerrar la ventana con un guardado pendiente también combina', async ({ cmPage: page }) => {
  await abrir(page);
  await llega(page, allaSumaYEdita);
  await escribir(page, '.rsm-nota', 'Nota al cerrar');
  await page.evaluate(() => CMOverlay.close('ov-revision-semana'));
  await expect.poll(async () => (await ent(page)).nota).toBe('Nota al cerrar');
  const e = await ent(page);
  expect([textos(e.mantener), e.lmi]).toEqual([['Mantener uno', 'Mantener de allá'], 'Lo de allá']);
});

test('semana pasada: la promesa que ya se marcó allá no se desmarca, y se toca la que se ve aunque cambie el orden', async ({ cmPage: page }) => {
  await abrir(page);
  const boton = (n) => en(page, 'b', `.rsm-pr:has-text("${n}") .rsm-tg`);
  await llega(page, (e, s) => { s.revisionSemanal['2026-W49'].promesas[0].done = true; s.revisionSemanal['2026-W49'].promesas[0].resuelta = true; });
  await (await boton('Previa uno')).click();   // todavía muestra «·»: tocarla es marcarla cumplida
  await expect(await boton('Previa uno')).toHaveClass(/ok/);
  expect((await ent(page, '2026-W49')).promesas[0]).toMatchObject({ id: 'w1', done: true, resuelta: true });
  await llega(page, (e, s) => { s.revisionSemanal['2026-W49'].promesas.unshift({ id: 'w0', text: 'Previa nueva', done: false }); });
  await (await boton('Previa dos')).click();
  await expect(await boton('Previa dos')).toHaveClass(/ok/);
  expect((await ent(page, '2026-W49')).promesas.map((p) => [p.id, p.done])).toEqual([['w0', false], ['w1', true], ['w2', true]]);
  await (await boton('Previa dos')).click();   // muestra ✓: tocarla la desmarca, como siempre
  await expect(await boton('Previa dos')).toHaveClass(/no/);
});

test('semana pasada con promesas viejas sin id: se marca la que se toca', async ({ cmPage: page }) => {
  await abrir(page);
  await llega(page, (e, s) => { s.revisionSemanal['2026-W49'].promesas = [{ text: 'Vieja uno', done: false }, { text: 'Vieja dos', done: false }]; });
  await page.evaluate(() => { CMOverlay.close('ov-revision-semana'); abrirRevisionSemanalVista(); });
  const boton = (n) => en(page, 'b', `.rsm-pr:has-text("${n}") .rsm-tg`);
  await (await boton('Vieja dos')).click();
  await expect(await boton('Vieja dos')).toHaveClass(/ok/);
  expect((await ent(page, '2026-W49')).promesas.map((p) => [p.text, p.done])).toEqual([['Vieja uno', false], ['Vieja dos', true]]);
});

test('semana que entra con promesas viejas sin id: guardar no pierde ninguna ni las repite', async ({ cmPage: page }) => {
  const viejas = [{ text: 'Sin id uno', done: false }, { text: 'Sin id dos', done: true, resuelta: true }];
  await abrir(page, { hechaEl: null, promesas: viejas, nota: '', movidas: [], archivadas: [] });
  await escribir(page, '.rsm-nota', 'Nota de acá');
  await expect.poll(async () => (await ent(page)).nota).toBe('Nota de acá');
  // llega otra vez la versión sin id (el otro equipo todavía no vio la nuestra)
  await llega(page, (e) => { e.promesas = [{ text: 'Sin id uno', done: false }, { text: 'Sin id dos', done: true, resuelta: true }]; e.probar = []; });
  await escribir(page, '.rsm-nota', 'Nota dos');
  await expect.poll(async () => (await ent(page)).nota).toBe('Nota dos');
  const e = await ent(page);
  expect(e.promesas.map((p) => [p.text, p.done])).toEqual([['Sin id uno', false], ['Sin id dos', true]]);
  expect(textos(e.probar)).toEqual(['Sin id uno', 'Sin id dos']);
  expect(new Set(e.promesas.map((p) => p.id)).size).toBe(2);
});

test('si al combinar quedan más de 3 promesas, se ven todas y se puede sacar la que sobra', async ({ cmPage: page }) => {
  const m = ['m1', 'm2', 'm3', 'm4'].map((i) => it_(i, 'Ítem ' + i));
  await abrir(page, { ...ENTRADA, mantener: m, cambiar: [], probar: [], promesas: [] });
  await llega(page, (e) => { e.promesas = ['m1', 'm2', 'm3'].map((i) => ({ id: i, text: 'Ítem ' + i, why: '', done: false, resuelta: false })); });
  await (await en(page, 'c', '[data-a="prom"][data-id="m4"]')).click();
  const filas = page.locator('#ov-revision-semana .rsm-pl:not(.pe)').filter({ visible: true });
  await expect(filas).toHaveCount(4);
  await (await en(page, 'c', '[data-a="unprom"][data-id="m4"]')).click();
  await expect(filas).toHaveCount(3);
  expect((await ent(page)).promesas.map((p) => p.id)).toEqual(['m1', 'm2', 'm3']);
});

const VIEJAS = () => ({ hechaEl: null, promesas: [{ text: 'Sin id "uno" <b>', done: false }, { text: 'Sin id dos', done: true, resuelta: true }], nota: '', movidas: [], archivadas: [] });
test('promesas viejas sin id: abrir no cambia los datos y los dos equipos les dan el mismo id', async ({ cmPage: page }) => {
  await abrir(page, VIEJAS());
  expect((await ent(page)).promesas).toEqual(VIEJAS().promesas);
  const guardar = async () => { await escribir(page, '.rsm-nota', 'x' + Math.random()); await expect.poll(async () => ((await ent(page)).promesas || []).every((p) => p.id)).toBe(true); return ent(page); };
  const a = await guardar();
  await abrir(page, VIEJAS());
  const b = await guardar();
  expect(b.promesas).toEqual(a.promesas);
  const junto = await page.evaluate(({ v, a, b }) => { const e = (x) => ({ revisionSemanal: { '2026-W50': x } }); return _mergeStatesIn(e(v), e(a), e(b)).revisionSemanal['2026-W50']; }, { v: VIEJAS(), a, b });
  expect([textos(junto.promesas), textos(junto.probar)]).toEqual([textos(VIEJAS().promesas), textos(VIEJAS().promesas)]);
});

test('promesas viejas sin id: editar una acá mientras llega la versión sin id o la ya guardada allá', async ({ cmPage: page }) => {
  await abrir(page, VIEJAS());
  await escribir(page, '.rsm-ed[data-id="vieja-1-Sin%20id%20dos"]', 'Editada acá');
  await llega(page, (e) => { e.nota = 'De allá'; });
  await expect.poll(async () => textos((await ent(page)).probar)).toEqual(['Sin id "uno" <b>', 'Editada acá']);
  const e = await ent(page);
  expect([e.promesas.map((p) => [p.text, p.done]), e.nota]).toEqual([[['Sin id "uno" <b>', false], ['Editada acá', true]], 'De allá']);
  await (await en(page, 'c', '[data-a="unprom"]')).click();
  expect(textos((await ent(page)).promesas)).toEqual(['Editada acá']);
});

test('semana pasada con dos promesas viejas iguales y sin id: se marca la segunda si se toca la segunda', async ({ cmPage: page }) => {
  await abrir(page);
  await llega(page, (e, s) => { s.revisionSemanal['2026-W49'].promesas = [{ text: '', done: false }, { text: 'Igual', done: false }, { text: 'Igual', done: false }]; });
  await page.evaluate(() => { CMOverlay.close('ov-revision-semana'); abrirRevisionSemanalVista(); });
  await (await en(page, 'b', '.rsm-pr [data-id="vieja-2-Igual"]')).click();
  await expect(await en(page, 'b', '.rsm-pr [data-id="vieja-2-Igual"]')).toHaveClass(/ok/);
  expect((await ent(page, '2026-W49')).promesas).toEqual([{ text: '', done: false }, { text: 'Igual', done: false }, { text: 'Igual', done: true, resuelta: true }]);
});
