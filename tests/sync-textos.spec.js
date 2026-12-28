// T5 (auditoría 24/12/2026): un texto viejo abierto en un equipo pisaba el nuevo que había llegado desde otro, al tildar
// una casilla (se escribía el texto del momento del dibujo) o al guardar un formulario (se escribía el registro como se abrió).
'use strict';
const { test, expect } = require('./support/fixtures');

const MARCA = '— Versión del otro equipo —';

async function sembrar(page, fn) {
  await page.evaluate((src) => { (0, eval)('(' + src + ')')(); }, fn.toString());
}
// Llega el estado de otro equipo: sube a la nube y se aplica acá, con la pantalla o el formulario ya abiertos.
async function otroEquipo(page, fn) {
  await page.waitForFunction(() => !_fbSaveTid && !_fbSaveInProgress, null, { timeout: 20000 });
  await page.evaluate(async (src) => {
    const x = JSON.parse(JSON.stringify(S));
    (0, eval)('(' + src + ')')(x);
    const raw = JSON.stringify(x), at = Date.now();
    await _DOC().set({ state: raw, _wid: 'otro-equipo', _savedAt: at, _dev: 'PC' });
    _applyRemoteState(raw, at);
  }, fn.toString());
}
const toasts = (page) => page.locator('#toast .ts-t').allTextContents();
const leer = (page, expr) => page.evaluate((e) => (0, eval)(e), expr);

const SALUD = () => { S.notasSalud = [{ id: 'n1', categoria: 'lesiones', titulo: 'Rodilla', tag: 'pierna', fecha: '2026-12-01', texto: '[] hielo\n[] elongar' }]; };
const IDEAS = () => { S.notas = [{ id: 'i1', categoria: 'ideas', titulo: 'Idea', tag: '', fecha: '2026-12-01', texto: '[] uno\n[] dos' }]; };
const ESTUDIO = () => {
  S.estudioMaterias = [{ id: 'm1', nombre: 'Materia de ejemplo', anio: '2026' }];
  S.estudioPaginas = [{ id: 'g1', materiaId: 'm1', titulo: 'Clase 1', fecha: '2026-12-01', texto: '[] leer\n[] resumir' }];
};
const PRINCIPIO = () => {
  S.principios = { sembrado: true, categorias: [], objetivos: [], extras: {}, principios: [{ id: 'p1', tipo: 'principio', enunciado: 'Lo difícil primero', porque: 'Rinde', seccion: 'Vida', haz: 'Empezar', noHagas: '', fuente: 'propio', habitosIds: [], origen: { libroId: 'b1' } }] };
};
const LIBRO = () => {
  S.libros = { items: [{ id: 'b1', titulo: 'Libro', autor: '', estado: 'leido', pt: 0, cat: '', creado: 1, notas: [{ id: 'ln1', cat: 'ideas', titulo: 'Nota', texto: '[] a\n[] b', fecha: '2026-12-01' }], frases: [{ id: 'f1', texto: 'Frase vieja', pag: '10' }], aplicar: [{ id: 'a1', texto: 'Aplicar esto' }] }] };
  S.frasesPropias = [{ id: 'fp1', texto: 'Suelta vieja' }];
};
const NEGOCIO = () => {
  const hoy = getActiveDate();
  S.negocios = { sueltas: [], items: [{ id: 'ng1', nombre: 'Negocio', estado: 'idea', creado: 1, vinculo: null, notas: [{ id: 'nn1', cat: 'ideas', titulo: 'Plan', texto: '[] x\n[] y', fecha: hoy }], eco: [{ id: 'e1', fecha: hoy, tipo: 'venta', concepto: 'Venta', monto: 100, moneda: 'ARS', contraparte: '', vence: '', saldado: false, fechaSaldado: '', creado: 1 }] }] };
};

async function abrirSalud(page) { await page.evaluate(() => { saludNotasOpen(); saludNotasOpenCat('lesiones'); }); }
async function abrirIdeas(page) { await page.evaluate(() => { notasOpen(); notasOpenCat('ideas'); }); }
async function abrirEstudio(page) { await page.evaluate(() => { notasOpen(); estudioOpenHome(); estudioOpenMateria('m1'); }); }
async function abrirPrincipio(page) { await page.evaluate(() => { Principios.abrir(); Principios.editarPrincipio('p1'); }); }
async function abrirLibro(page) { await page.evaluate(() => Libros.open({ id: 'b1', tab: 'ideas' })); }
async function abrirNegocio(page) {
  await page.evaluate(() => negociosOpen());
  await page.locator('#ov-negocios [data-act="abrir"][data-id="ng1"]').click();
}
const casilla = (page, donde, n) => page.locator(`${donde} .rn-todo-check`).nth(n).click();

// ── A) Casillas ──────────────────────────────────────────────────────────
test('casilla: el párrafo que llegó del otro equipo no se pierde', async ({ cmPage: page, consoleErrors }) => {
  await sembrar(page, SALUD); await abrirSalud(page);
  await otroEquipo(page, (x) => { x.notasSalud[0].texto += '\n\nPARRAFO AJENO'; });
  await casilla(page, '#ov-salud-notas', 0);
  expect(await leer(page, 'S.notasSalud[0].texto')).toBe('[x] hielo\n[] elongar\n\nPARRAFO AJENO');
  await expect(page.locator('#ov-salud-notas .nt-list')).toContainText('PARRAFO AJENO');
  expect(consoleErrors).toEqual([]);
});

test('casilla: si la línea se corrió, se tilda la que corresponde', async ({ cmPage: page, consoleErrors }) => {
  await sembrar(page, IDEAS); await abrirIdeas(page);
  await otroEquipo(page, (x) => { x.notas[0].texto = 'Arriba\n' + x.notas[0].texto; });
  await casilla(page, '#notas-body', 1);
  expect(await leer(page, 'S.notas[0].texto')).toBe('Arriba\n[] uno\n[x] dos');
  expect(consoleErrors).toEqual([]);
});

test('casilla: si el otro equipo borró esa línea, no escribe, avisa y redibuja', async ({ cmPage: page, consoleErrors }) => {
  await sembrar(page, ESTUDIO); await abrirEstudio(page);
  await otroEquipo(page, (x) => { x.estudioPaginas[0].texto = '[] resumir\nnuevo'; });
  await casilla(page, '#notas-body', 0);
  expect(await leer(page, 'S.estudioPaginas[0].texto')).toBe('[] resumir\nnuevo');
  expect((await toasts(page)).join(' ')).toContain('cambió en el otro equipo');
  await expect(page.locator('#notas-body .rn-todo-check')).toHaveCount(1);
  await expect(page.locator('#notas-body .nt-list')).toContainText('nuevo');
  expect(consoleErrors).toEqual([]);
});

test('casilla: con líneas repetidas y ya tildada allá, no adivina', async ({ cmPage: page }) => {
  await sembrar(page, IDEAS);
  await sembrar(page, () => { S.notas[0].texto = '[] igual\n[] igual'; });
  await abrirIdeas(page);
  await otroEquipo(page, (x) => { x.notas[0].texto = '[x] igual\n[] igual\nAJENO'; });
  await casilla(page, '#notas-body', 0);
  expect(await leer(page, 'S.notas[0].texto')).toBe('[x] igual\n[] igual\nAJENO');
});

test('casilla: si otra línea igual quedó en su lugar, no tilda la equivocada y avisa', async ({ cmPage: page }) => {
  await sembrar(page, SALUD);
  await sembrar(page, () => { S.notasSalud[0].texto = 'Lunes\n[] correr'; });
  await abrirSalud(page);
  await otroEquipo(page, (x) => { x.notasSalud[0].texto = 'Martes\n[] correr\nLunes\n[] correr'; });
  await casilla(page, '#ov-salud-notas', 0);
  expect(await leer(page, 'S.notasSalud[0].texto')).toBe('Martes\n[] correr\nLunes\n[] correr');
  expect((await toasts(page)).join(' ')).toContain('cambió en el otro equipo');
});

test('casilla en libros y negocios: conserva lo ajeno y el segundo toque sigue apuntando bien', async ({ cmPage: page, consoleErrors }) => {
  await sembrar(page, LIBRO); await abrirLibro(page);
  await otroEquipo(page, (x) => { x.libros.items[0].notas[0].texto = 'AJENO\n' + x.libros.items[0].notas[0].texto; });
  await casilla(page, '#ov-libros', 0);
  await casilla(page, '#ov-libros', 1);
  expect(await leer(page, 'S.libros.items[0].notas[0].texto')).toBe('AJENO\n[x] a\n[x] b');
  await page.evaluate(() => CMOverlay.close(document.getElementById('ov-libros')));

  await sembrar(page, NEGOCIO); await abrirNegocio(page);
  await otroEquipo(page, (x) => { x.negocios.items[0].notas[0].texto += '\nAJENO'; });
  await casilla(page, '#ov-negocios', 0);
  await casilla(page, '#ov-negocios', 1);
  expect(await leer(page, 'S.negocios.items[0].notas[0].texto')).toBe('[x] x\n[x] y\nAJENO');
  expect(consoleErrors).toEqual([]);
});

// ── B) Formularios ───────────────────────────────────────────────────────
test('formulario: lo que no toqué queda como lo dejó el otro equipo (principios)', async ({ cmPage: page, consoleErrors }) => {
  await sembrar(page, PRINCIPIO); await abrirPrincipio(page);
  await otroEquipo(page, (x) => { const p = x.principios.principios[0]; p.porque = 'Motivo nuevo'; p.fuente = 'Autor'; p.silenciadoHasta = '2027-01-01'; });
  await page.fill('#prf-haz', 'Empezar ya');
  await page.evaluate(() => Principios.guardarPrincipio());
  expect(await leer(page, 'S.principios.principios')).toEqual([expect.objectContaining({ id: 'p1', porque: 'Motivo nuevo', fuente: 'Autor', haz: 'Empezar ya', silenciadoHasta: '2027-01-01', origen: { libroId: 'b1' } })]);
  expect((await toasts(page)).join(' ')).not.toContain('otro equipo');
  expect(consoleErrors).toEqual([]);
});

test('formulario: un campo que faltaba y se muestra con un valor por defecto no cuenta como cambio mío', async ({ cmPage: page }) => {
  await sembrar(page, PRINCIPIO);
  await sembrar(page, () => { const p = S.principios.principios[0]; delete p.seccion; delete p.tipo; });
  await abrirPrincipio(page);
  await otroEquipo(page, (x) => { Object.assign(x.principios.principios[0], { seccion: 'Salud', tipo: 'anti' }); });
  await page.evaluate(() => Principios.guardarPrincipio());
  expect(await leer(page, 'S.principios.principios[0]')).toMatchObject({ seccion: 'Salud', tipo: 'anti' });
});

test('formulario: movimiento sin moneda, queda la que puso el otro equipo', async ({ cmPage: page }) => {
  await sembrar(page, NEGOCIO);
  await sembrar(page, () => { delete S.negocios.items[0].eco[0].moneda; });
  await abrirNegocio(page);
  await page.locator('#ng-tab-economia').click();
  const boton = (act) => page.locator(`#ov-negocios [data-act="${act}"]`).first().click();
  await boton('mov-editar');
  await otroEquipo(page, (x) => { x.negocios.items[0].eco[0].moneda = 'USD'; });
  await boton('mov-guardar');
  expect(await leer(page, 'S.negocios.items[0].eco[0].moneda')).toBe('USD');
});

test('formulario: un campo que falta y nadie tocó se guarda como se ve', async ({ cmPage: page }) => {
  await sembrar(page, SALUD);
  await sembrar(page, () => { delete S.notasSalud[0].fecha; });
  await abrirSalud(page);
  await page.evaluate(() => { saludNotasEdit('n1'); _snSave(); });
  expect(await leer(page, 'S.notasSalud[0].fecha === _snToday()')).toBe(true);
});

test('formulario: el mismo texto cambiado en los dos deja las dos versiones y avisa (salud)', async ({ cmPage: page, consoleErrors }) => {
  await sembrar(page, SALUD); await abrirSalud(page);
  await page.evaluate(() => saludNotasEdit('n1'));
  await otroEquipo(page, (x) => { const n = x.notasSalud[0]; n.texto = 'DE ALLA'; n.titulo = 'Título de allá'; n.tag = 'de allá'; });
  await page.locator('#ov-salud-notas .ne-modo').click();
  await page.fill('#sn-f-texto', 'DE ACA');
  await page.fill('#sn-f-titulo', 'Título de acá');
  await page.locator('#ov-salud-notas .nt-form-acts .nt-add').click();
  expect(await leer(page, 'S.notasSalud')).toEqual([{ id: 'n1', categoria: 'lesiones', titulo: 'Título de acá', tag: 'de allá', fecha: '2026-12-01', texto: `DE ACA\n\n${MARCA}\nDE ALLA` }]);
  expect((await toasts(page)).join(' ')).toContain('dos versiones');
  expect(consoleErrors).toEqual([]);
});

test('formulario: «Aprendizaje» combina cada campo por separado', async ({ cmPage: page }) => {
  await sembrar(page, () => { S.notas = [{ id: 'ap', categoria: 'aprendizaje', titulo: 'T', tag: '', fecha: '2026-12-01', suceso: 's', hiceBien: 'b', hiceMal: 'm', aprendi: 'a', mejorarProxima: 'p' }]; });
  await page.evaluate(() => { notasOpen(); notasOpenCat('aprendizaje'); notasEdit('ap'); });
  await otroEquipo(page, (x) => { x.notas[0].hiceBien = 'b allá'; x.notas[0].aprendi = 'a allá'; });
  await page.fill('#nt-f-mal', 'm acá');
  await page.fill('#nt-f-aprendi', 'a acá');
  await page.locator('#notas-body .nt-form-acts .nt-add').click();
  expect(await leer(page, 'S.notas[0]')).toMatchObject({ suceso: 's', hiceBien: 'b allá', hiceMal: 'm acá', aprendi: `a acá\n\n${MARCA}\na allá`, mejorarProxima: 'p' });
});

test('formulario: libros (nota, frase, frase suelta, para aplicar) no pisa lo ajeno', async ({ cmPage: page, consoleErrors }) => {
  await sembrar(page, LIBRO); await abrirLibro(page);
  const boton = (act) => page.locator(`#ov-libros [data-act="${act}"]`).first().click();
  await boton('nota-editar');
  await otroEquipo(page, (x) => { x.libros.items[0].notas[0].texto = 'TEXTO AJENO'; });
  await page.fill('#lb-n-titulo', 'Título mío');
  await boton('nota-guardar');
  expect(await leer(page, 'S.libros.items[0].notas[0]')).toMatchObject({ titulo: 'Título mío', texto: 'TEXTO AJENO', fecha: '2026-12-01', cat: 'ideas' });

  await page.locator('#lb-tab-frases').click();
  await boton('frase-editar');
  await otroEquipo(page, (x) => { const f = x.libros.items[0].frases[0]; f.texto = 'Frase nueva'; f.fav = 1; });
  await page.fill('#lb-f-pag', '');
  await boton('frase-guardar');
  expect(await leer(page, 'S.libros.items[0].frases')).toEqual([{ id: 'f1', texto: 'Frase nueva', fav: 1 }]);

  await page.locator('#lb-tab-aplicar').click();
  await boton('apl-editar');
  await otroEquipo(page, (x) => { const a = x.libros.items[0].aplicar[0]; a.texto = 'Texto ajeno'; a.ok = 1; });
  await boton('apl-guardar');
  expect(await leer(page, 'S.libros.items[0].aplicar')).toEqual([{ id: 'a1', texto: 'Texto ajeno', ok: 1 }]);

  await boton('volver');
  await boton('fp-editar');
  await otroEquipo(page, (x) => { x.frasesPropias[0].texto = 'Suelta ajena'; });
  await page.fill('#lb-fp-autor', 'Yo');
  await boton('fp-guardar');
  expect(await leer(page, 'S.frasesPropias')).toEqual([{ id: 'fp1', texto: 'Suelta ajena', autor: 'Yo' }]);
  expect(consoleErrors).toEqual([]);
});

test('formulario: negocios (nota y movimiento) no pisa lo ajeno', async ({ cmPage: page, consoleErrors }) => {
  await sembrar(page, NEGOCIO); await abrirNegocio(page);
  const boton = (act) => page.locator(`#ov-negocios [data-act="${act}"]`).first().click();
  await boton('nota-editar');
  await otroEquipo(page, (x) => { x.negocios.items[0].notas[0].texto = 'TEXTO AJENO'; });
  await page.fill('#ng-n-titulo', 'Título mío');
  await boton('nota-guardar');
  expect(await leer(page, 'S.negocios.items[0].notas[0]')).toMatchObject({ titulo: 'Título mío', texto: 'TEXTO AJENO' });

  await page.locator('#ng-tab-economia').click();
  await boton('mov-editar');
  await otroEquipo(page, (x) => { const m = x.negocios.items[0].eco[0]; m.monto = 250; m.contraparte = 'Cliente'; });
  await page.fill('#ng-m-concepto', 'Venta grande');
  await boton('mov-guardar');
  expect(await leer(page, 'S.negocios.items[0].eco')).toEqual([expect.objectContaining({ id: 'e1', concepto: 'Venta grande', monto: 250, contraparte: 'Cliente', tipo: 'venta' })]);
  expect(consoleErrors).toEqual([]);
});

test('formulario: el objetivo de Principios no pisa lo ajeno', async ({ cmPage: page, consoleErrors }) => {
  await sembrar(page, PRINCIPIO);
  await sembrar(page, () => { S.principios.objetivos = [{ id: 'o1', texto: 'viejo', horizonte: 'mensual', seccion: 'Vida', categoriaId: '', estado: 'pendiente', fecha: '', padreKey: '', principiosIds: [], habitosIds: [], origen: { rep: 'r1' } }]; });
  await page.evaluate(() => { Principios.abrir(); Principios.editarObjetivo('o1'); });
  await otroEquipo(page, (x) => { Object.assign(x.principios.objetivos[0], { texto: 'TEXTO DEL OTRO', estado: 'cumplido', cumplidoEl: '2026-12-20' }); });
  await page.fill('#pro-fecha', '2026-12-31');
  await page.evaluate(() => Principios.guardarObjetivo());
  expect(await leer(page, 'S.principios.objetivos')).toEqual([expect.objectContaining({ id: 'o1', texto: 'TEXTO DEL OTRO', estado: 'cumplido', cumplidoEl: '2026-12-20', fecha: '2026-12-31', origen: { rep: 'r1' } })]);

  // Borrado allá mientras se edita: vuelve con su id. Y volver a «pendiente» saca la fecha de cumplido.
  await page.evaluate(() => Principios.editarObjetivo('o1'));
  await otroEquipo(page, (x) => { x.principios.objetivos = []; });
  await page.selectOption('#pro-est', 'pendiente');
  await page.evaluate(() => Principios.guardarObjetivo());
  const o = await leer(page, 'S.principios.objetivos');
  expect(o).toHaveLength(1);
  expect(o[0]).toMatchObject({ id: 'o1', texto: 'TEXTO DEL OTRO', estado: 'pendiente', origen: { rep: 'r1' } });
  expect(o[0].cumplidoEl).toBeUndefined();
  expect(consoleErrors).toEqual([]);
});

test('Principios: un objetivo cumplido y borrado allá vuelve con su fecha; una categoría sin renombrar no pisa la ajena', async ({ cmPage: page }) => {
  await sembrar(page, PRINCIPIO);
  await sembrar(page, () => {
    S.principios.categorias = [{ id: 'c1', seccion: 'Vida', nombre: 'Familia' }];
    S.principios.objetivos = [{ id: 'o1', texto: 'hecho', horizonte: 'mensual', seccion: 'Vida', categoriaId: 'c1', estado: 'cumplido', cumplidoEl: '2026-10-01', fecha: '', padreKey: '', principiosIds: [], habitosIds: [] }];
  });
  await page.evaluate(() => { Principios.abrir(); Principios.editarObjetivo('o1'); });
  await otroEquipo(page, (x) => { x.principios.objetivos = []; });
  await page.evaluate(() => Principios.guardarObjetivo());
  expect(await leer(page, 'S.principios.objetivos')).toEqual([expect.objectContaining({ id: 'o1', estado: 'cumplido', cumplidoEl: '2026-10-01' })]);

  await page.evaluate(() => { Principios.sub('categorias'); Principios.renombrarCategoria('c1'); });
  await otroEquipo(page, (x) => { x.principios.categorias.find((c) => c.id === 'c1').nombre = 'Nombre del otro'; });
  await page.evaluate(() => { document.getElementById('pr-ren').value = 'Familia'; Principios.guardarRenombre('c1'); });
  expect(await leer(page, "S.principios.categorias.find(c => c.id === 'c1').nombre")).toBe('Nombre del otro');
  await page.evaluate(() => { Principios.renombrarCategoria('c1'); document.getElementById('pr-ren').value = 'Mía'; Principios.guardarRenombre('c1'); });
  expect(await leer(page, "S.principios.categorias.find(c => c.id === 'c1').nombre")).toBe('Mía');
});

test('formulario: la materia de estudio no pisa lo ajeno', async ({ cmPage: page, consoleErrors }) => {
  await sembrar(page, ESTUDIO);
  await page.evaluate(() => { notasOpen(); estudioOpenHome(); estudioEditMateria('m1'); });
  await otroEquipo(page, (x) => { x.estudioMaterias[0].anio = '2027'; });
  await page.evaluate(() => estudioSaveMateria());
  expect(await leer(page, 'S.estudioMaterias')).toEqual([expect.objectContaining({ id: 'm1', nombre: 'Materia de ejemplo', anio: '2027' })]);
  await page.evaluate(() => estudioEditMateria('m1'));
  await page.fill('#es-f-anio', '2028');
  await page.evaluate(() => estudioSaveMateria());
  expect(await leer(page, 'S.estudioMaterias[0].anio')).toBe('2028');
  expect(consoleErrors).toEqual([]);
});

// ── C) Borrado en el otro equipo mientras se editaba ─────────────────────
test('registro borrado mientras se edita: vuelve con el mismo id y su categoría', async ({ cmPage: page, consoleErrors }) => {
  await sembrar(page, SALUD); await abrirSalud(page);
  await page.evaluate(() => saludNotasEdit('n1'));
  await otroEquipo(page, (x) => { x.notasSalud = []; });
  await page.locator('#ov-salud-notas .ne-modo').click();
  await page.fill('#sn-f-texto', 'sigo escribiendo');
  await page.locator('#ov-salud-notas .nt-form-acts .nt-add').click();
  expect(await leer(page, 'S.notasSalud')).toEqual([{ id: 'n1', categoria: 'lesiones', titulo: 'Rodilla', tag: 'pierna', fecha: '2026-12-01', texto: 'sigo escribiendo' }]);
  expect(consoleErrors).toEqual([]);
});

test('registro borrado mientras se edita: la página vuelve con su materia, aunque también se haya borrado', async ({ cmPage: page, consoleErrors }) => {
  await sembrar(page, ESTUDIO); await abrirEstudio(page);
  await page.evaluate(() => estudioEditPage('g1'));
  await otroEquipo(page, (x) => { x.estudioPaginas = []; x.estudioMaterias = []; });
  await page.locator('#notas-body .ne-modo').click();
  await page.fill('#es-f-texto', 'sigo escribiendo');
  await page.locator('#notas-body .nt-form-acts .nt-add').click();
  expect(await leer(page, 'S.estudioPaginas')).toEqual([{ id: 'g1', materiaId: 'm1', titulo: 'Clase 1', fecha: '2026-12-01', texto: 'sigo escribiendo' }]);
  expect(await leer(page, 'S.estudioMaterias')).toEqual([{ id: 'm1', nombre: 'Materia de ejemplo', anio: '2026' }]);
  await expect(page.locator('#notas-body .nt-list')).toContainText('sigo escribiendo');
  expect(consoleErrors).toEqual([]);
});

test('registro borrado mientras se edita: principio e idea vuelven con sus datos', async ({ cmPage: page, consoleErrors }) => {
  await sembrar(page, PRINCIPIO); await abrirPrincipio(page);
  await otroEquipo(page, (x) => { x.principios.principios = []; });
  await page.evaluate(() => Principios.guardarPrincipio());
  expect(await leer(page, 'S.principios.principios')).toEqual([expect.objectContaining({ id: 'p1', enunciado: 'Lo difícil primero', origen: { libroId: 'b1' } })]);
  await page.evaluate(() => CMOverlay.close(document.getElementById('ov-principios')));

  await sembrar(page, IDEAS); await abrirIdeas(page);
  await page.evaluate(() => notasEdit('i1'));
  await otroEquipo(page, (x) => { x.notas = []; });
  await page.locator('#notas-body .nt-form-acts .nt-add').click();
  expect(await leer(page, 'S.notas')).toEqual([expect.objectContaining({ id: 'i1', categoria: 'ideas', titulo: 'Idea' })]);
  expect(consoleErrors).toEqual([]);
});

// ── Un solo equipo: todo como antes ──────────────────────────────────────
test('un solo equipo: editar, vaciar un campo, dar de alta y tildar funciona igual, sin avisos', async ({ cmPage: page, consoleErrors }) => {
  await sembrar(page, SALUD); await abrirSalud(page);
  await casilla(page, '#ov-salud-notas', 1);
  await page.evaluate(() => saludNotasEdit('n1'));
  await page.fill('#sn-f-tag', '');
  await page.locator('#ov-salud-notas .ne-modo').click();
  await page.fill('#sn-f-texto', 'texto propio');
  await page.locator('#ov-salud-notas .nt-form-acts .nt-add').click();
  expect(await leer(page, 'S.notasSalud')).toEqual([{ id: 'n1', categoria: 'lesiones', titulo: 'Rodilla', tag: '', fecha: '2026-12-01', texto: 'texto propio' }]);
  await page.evaluate(() => saludNotasNew('nutricion'));
  await page.fill('#sn-f-titulo', 'Alta');
  await page.locator('#ov-salud-notas .nt-form-acts .nt-add').click();
  expect(await leer(page, 'S.notasSalud.map(n => [n.categoria, n.titulo])')).toEqual([['lesiones', 'Rodilla'], ['nutricion', 'Alta']]);
  await page.evaluate(() => CMOverlay.close(document.getElementById('ov-salud-notas')));

  await sembrar(page, PRINCIPIO); await abrirPrincipio(page);
  await page.fill('#prf-porque', '');
  await page.selectOption('#prf-disp', 'diario');
  await page.evaluate(() => Principios.guardarPrincipio());
  expect(await leer(page, 'S.principios.principios[0]')).toMatchObject({ porque: '', disparo: { tipo: 'diario' }, haz: 'Empezar' });
  await page.evaluate(() => CMOverlay.close(document.getElementById('ov-principios')));

  await sembrar(page, ESTUDIO); await abrirEstudio(page);
  await casilla(page, '#notas-body', 0);
  await page.evaluate(() => estudioEditPage('g1'));
  await page.fill('#es-f-first', 'Clase 2');
  await page.locator('#notas-body .nt-form-acts .nt-add').click();
  expect(await leer(page, 'S.estudioPaginas')).toEqual([{ id: 'g1', materiaId: 'm1', titulo: 'Clase 2', fecha: '2026-12-01', texto: '[x] leer\n[] resumir' }]);
  expect((await toasts(page)).join(' ')).not.toContain('otro equipo');
  expect(consoleErrors).toEqual([]);
});

// ── C) La misma nota editada en los dos equipos sin señal (combinación con la nube) ──
test('sin señal en los dos: los dos textos quedan, tildes distintas se suman y lo que no es texto sigue igual', async ({ cmPage: page, consoleErrors }) => {
  const r = await page.evaluate(() => {
    const nota = (texto, mas) => ({ notas: [Object.assign({ id: 'i1', titulo: 'T', texto }, mas)] });
    const m = (b, l, n) => _mergeStates(b, l, n).notas[0].texto;
    localStorage.setItem('_syncEvents', '[]');
    const doble = m(nota('uno'), nota('uno\nLOCAL'), nota('uno\nNUBE'));
    const ev = JSON.parse(localStorage.getItem('_syncEvents')).filter(e => e.tipo === 'conflicto').map(e => e.clave + (e.dos ? ' dos' : ''));
    return {
      doble, ev,
      reintento: m(nota('uno'), nota('uno\nLOCAL'), nota(doble)),            // la escritura llegó pero acá dio error: no se vuelve a duplicar
      reintento2: m(nota('uno'), nota(doble), nota('uno\nNUBE')),
      tildes: m(nota('[] a\n[] b\n[] c'), nota('[x] a\n[] b\n[] c'), nota('[] a\n[] b\n[x] c')),
      vaciada: [m(nota('uno'), nota(''), nota('uno dos')), m(nota('uno'), nota('uno dos'), nota(''))],
      misma: m(nota('a\nb\nc'), nota('a\nB1\nc'), nota('a\nB2\nc\nd')),
      borrada: m(nota('a\nb\nc'), nota('a\nc'), nota('a\nb\nc\nd')),
      corta: m(nota('x'), nota('x\nNo'), nota('x\nNo obstante')),
      sinBase: _mergeStates(null, nota('VIEJO'), nota('NUEVO')).notas[0].texto,
      rondas: (() => {   // dos equipos agregan una línea por ronda, siempre sin verse: la nota no se repite
        let A = nota('base'), B = nota('base'), nube = nota('base'), bA = nube, bB = nube;
        for (let i = 0; i < 6; i++) {
          A = nota(A.notas[0].texto + '\nA' + i); B = nota(B.notas[0].texto + '\nB' + i);
          nube = A = _mergeStates(bA, A, nube); bA = nube; nube = B = _mergeStates(bB, B, nube); bB = nube;
        }
        return nube.notas[0].texto.split('\n');
      })(),
      titulo: _mergeStates(nota('x'), nota('x', { titulo: 'L' }), nota('x', { titulo: 'N' })).notas[0].titulo,
      calificacion: _mergeStates({ finales: [{ id: 'f', nota: '4' }] }, { finales: [{ id: 'f', nota: '8' }] }, { finales: [{ id: 'f', nota: '9' }] }).finales[0].nota,
      reporte: _mergeStates({ r: { estancamientos: { Salud: '' } } }, { r: { estancamientos: { Salud: 'acá' } } }, { r: { estancamientos: { Salud: 'allá' } } }).r.estancamientos.Salud,
      sinAncestro: _rescueLocal(nota('uno NUBE'), nota('uno VIEJA')).notas[0].texto,
    };
  });
  expect(r.doble).toBe('uno\nLOCAL\nNUBE');
  expect(r.ev).toEqual([]);
  expect(r.reintento).toBe(r.doble);
  expect(r.reintento2).toBe(r.doble);
  expect(r.tildes).toBe('[x] a\n[] b\n[x] c');
  expect(r.vaciada).toEqual(['uno dos', 'uno dos']);
  expect(r.misma).toBe(`a\nB1\n${MARCA}\nB2\nc\nd`);
  expect(r.borrada).toBe('a\nc\nd');
  expect(r.corta).toBe('x\nNo\nNo obstante');
  expect(r.sinBase).toBe('NUEVO');
  expect(r.rondas.slice().sort()).toEqual(['base', ...[0, 1, 2, 3, 4, 5].flatMap(i => ['A' + i, 'B' + i])].sort());
  expect(r.titulo).toBe('N');
  expect(r.calificacion).toBe('9');
  expect(r.reporte).toBe('acá\nallá');
  expect(r.sinAncestro).toBe('uno NUBE');       // sin saber qué cambió cada uno, una copia vieja no ensucia la nota
  expect(consoleErrors).toEqual([]);
});

test('guardado real: la nota cambió en la nube y acá sin subir → quedan las dos versiones en los dos lados y avisa una vez', async ({ cmPage: page }) => {
  await sembrar(page, IDEAS);
  await page.evaluate(() => saveState());
  await page.waitForFunction(() => !_fbSaveTid && !_fbSaveInProgress && !localStorage.getItem('_pendingCloudSave'), null, { timeout: 20000 });
  await page.evaluate(async () => {
    const x = JSON.parse(JSON.stringify(S)); x.notas[0].texto = 'AJENO entero';
    S.notas[0].texto = 'PROPIO entero'; saveState();     // cambio de acá todavía sin subir
    await _DOC().set({ state: JSON.stringify(x), stateZ: null, _wid: 'otro-equipo', _savedAt: Date.now() + 5, _dev: 'PC' });
  });
  const esperado = `PROPIO entero\n${MARCA}\nAJENO entero`;
  await expect.poll(() => leer(page, 'S.notas[0].texto'), { timeout: 20000 }).toBe(esperado);
  await page.waitForFunction(() => !_fbSaveTid && !_fbSaveInProgress && !localStorage.getItem('_pendingCloudSave'), null, { timeout: 20000 });
  await page.evaluate(() => { S.notas[0].tag = 'otro'; saveState(); });   // otro guardado: no vuelve a duplicar
  await page.waitForFunction(() => !_fbSaveTid && !_fbSaveInProgress && !localStorage.getItem('_pendingCloudSave'), null, { timeout: 20000 });
  expect(await leer(page, 'S.notas[0].texto')).toBe(esperado);
  expect((await toasts(page)).filter(t => /otro equipo/.test(t)).length).toBeLessThanOrEqual(1);
  await page.reload();
  await page.waitForFunction(() => typeof S !== 'undefined' && S.notas && S.notas.length, null, { timeout: 20000 });
  expect(await leer(page, 'S.notas[0].texto')).toBe(esperado);
});

test('combinar textos por posición: renglones repetidos, plegables y tildes no se pierden ni se desordenan', async ({ cmPage: page }) => {
  const casos = [   // [antes, acá, nube, resultado]
    ['Plan', 'Plan\nGym\n[] press', 'Plan\nCasa\n[] press', 'Plan\nGym\n[] press\nCasa\n[] press'],
    ['# D', '# D\n>> Pecho\n  series 4', '# D\n>> Pierna\n  series 4', '# D\n>> Pecho\n  series 4\n>> Pierna\n  series 4'],
    ['>> P\n  a', '>> P\n  a\nsuelto', '>> P\n  a\n  elongar', '>> P\n  a\n  elongar\nsuelto'],
    ['>> P\n  a\n  z', '>> P\n  a1\n  z', '>> P\n  a2\n  z', `>> P\n  a1\n  ${MARCA}\n  a2\n  z`],
    ['[] a\n[] a', '[x] a\n[] a', '[] a\n[x] a', '[x] a\n[x] a'],
    ['[] a\n[] b', '[x] a\n[] b', '[] a\n[] b\n[] c', '[x] a\n[] b\n[] c'],
    ['Lunes', 'Lunes\nMartes\n[] correr', 'Lunes\nMartes\n[] nadar', 'Lunes\nMartes\n[] correr\n[] nadar'],
    ['x', 'x1', 'x\nn', 'x1\nn'],
    // si no se puede unir sin perder o correr un renglón, quedan las dos versiones enteras
    ['[] c\nf', 'f\n[] c', '[] c\n[] c', `f\n[] c\n\n${MARCA}\n[] c\n[] c`],
    ['descanso\ncorrer', 'correr\ncorrer', 'correr\nnadar', 'correr\ncorrer\nnadar'],
    ['>> P\n  h1', '>> P\n  h1\n  h2', '>> P\n  h1\n    nieto', '>> P\n  h1\n    nieto\n  h2'],
    ['a', '', '>> T\na\n  n35', '>> T\na\n  n35'],
    // la nota ya tenía dos versiones: lo agregado acá se suma entero aunque haya un renglón igual más arriba
    [`Lunes\n[] correr\n${MARCA}\nvieja`, `Lunes\n[] correr\n${MARCA}\nvieja\nMartes\n[] correr`, `Lunes\n${MARCA}\nvieja`, `Lunes\n${MARCA}\nvieja\n\n${MARCA}\nMartes\n[] correr`],
  ];
  const r = await page.evaluate(cs => cs.map(([b, l, c]) => _mergeStates({ notas: [{ id: 1, texto: b }] }, { notas: [{ id: 1, texto: l }] }, { notas: [{ id: 1, texto: c }] }).notas[0].texto), casos);
  expect(r).toEqual(casos.map(c => c[3]));
  // seis vueltas seguidas agregando dentro y al lado del mismo plegable: crece solo lo agregado
  const largo = await page.evaluate(() => { const n = x => ({ notas: [{ id: 1, texto: x }] }), v = e => e.notas[0].texto; let t = '>> P\n  h1';
    for (let i = 0; i < 6; i++) t = v(_mergeStates(n(t), n(t.replace('  h1', '  h1\n  h2' + i)), n(t.replace('  h1', '  h1\n    nieto' + i)))); return t.split('\n').length; });
  expect(largo).toBe(14);
});
