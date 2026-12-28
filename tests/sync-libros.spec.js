// Dos equipos abiertos: la pantalla puede quedar dibujada con lo de antes (S se reemplaza entero). Cubre: un toque pone lo que se
// quiso (lo contrario de lo que se VE), el Seguimiento de avance queda ordenado por fecha después de combinar, y puntuar o
// posponer un aviso no borra lo que se estaba escribiendo. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');

// T.remoto(cambio): S queda como después de combinar con el otro equipo, con _mergeStates de verdad (S se reemplaza entero).
async function preparar(page, tab = 'conocimiento') {
  await page.clock.setFixedTime(new Date(2026, 11, 20, 12, 0));
  await page.evaluate((t) => switchTab(t, document.querySelector(`.nav-btn[data-tab="${t}"]`)), tab);
  await page.evaluate(() => {
    const clon = (o) => JSON.parse(JSON.stringify(o));
    window.saveState = () => {}; window.confirm = () => true; window.showToast = () => {};
    window.T = { clon, remoto: (cambio) => { const base = clon(S), otro = clon(S); (0, eval)('(' + cambio + ')')(otro); S = clon(_mergeStates(base, clon(S), otro)); } };
  });
}
const remoto = (page, fn) => page.evaluate((f) => T.remoto(f), String(fn));
const leer = (page, fn) => page.evaluate((f) => JSON.parse(JSON.stringify((0, eval)('(' + f + ')')() ?? null)), String(fn));

test.afterEach(async ({ consoleErrors }) => { expect(consoleErrors).toEqual([]); });

// ── Libros ─────────────────────────────────────────────────────────────────
const LIB = '#ov-libros';
async function libros(page, tab) {
  await preparar(page);
  await page.evaluate((t) => {
    S.libros = { items: [{ id: 'b1', titulo: 'Libro de ejemplo', autor: '', estado: 'leyendo', ini: '', fin: '', pt: 0, cat: '', creado: 1,
      notas: [], frases: [{ id: 'f1', texto: 'Frase uno' }], aplicar: [{ id: 'a1', texto: 'Ítem uno' }] }] };
    S.frasesPropias = [{ id: 's1', texto: 'Suelta uno' }];
    Libros.open(t ? { id: 'b1', tab: t } : undefined);
  }, tab);
  await expect(page.locator(LIB)).toHaveClass(/show/);
}

test.describe('libros: el toque pone lo que se ve al revés', () => {
  const item = (page) => leer(page, () => S.libros.items[0].aplicar[0]);
  const casilla = (page) => page.locator(`${LIB} [data-act="apl-ok"]`);

  test('para aplicar: ya tildado en el otro equipo, tildarlo acá no lo destilda', async ({ cmPage }) => {
    await libros(cmPage, 'aplicar');
    await remoto(cmPage, (s) => { s.libros.items[0].aplicar[0].ok = 1; });
    await casilla(cmPage).click();
    expect((await item(cmPage)).ok).toBe(1);
    await expect(casilla(cmPage)).toHaveAttribute('aria-checked', 'true');
  });

  test('para aplicar: ya destildado en el otro equipo, destildarlo acá no lo vuelve a tildar; sin cambios afuera alterna', async ({ cmPage }) => {
    await libros(cmPage, 'aplicar');
    await casilla(cmPage).click();
    expect((await item(cmPage)).ok).toBe(1);
    await remoto(cmPage, (s) => { delete s.libros.items[0].aplicar[0].ok; });
    await casilla(cmPage).click();
    expect((await item(cmPage)).ok).toBeUndefined();
    await casilla(cmPage).click();
    expect((await item(cmPage)).ok).toBe(1);
  });

  test('frase del libro favorita en el otro equipo', async ({ cmPage }) => {
    await libros(cmPage, 'frases');
    await remoto(cmPage, (s) => { s.libros.items[0].frases[0].fav = 1; });
    await cmPage.locator(`${LIB} [data-act="frase-fav"]`).click();
    expect((await leer(cmPage, () => S.libros.items[0].frases[0])).fav).toBe(1);
    await cmPage.locator(`${LIB} [data-act="frase-fav"]`).click();
    expect((await leer(cmPage, () => S.libros.items[0].frases[0])).fav).toBeUndefined();
  });

  test('frase suelta favorita en el otro equipo', async ({ cmPage }) => {
    await libros(cmPage);
    await remoto(cmPage, (s) => { s.frasesPropias[0].fav = 1; });
    await cmPage.locator(`${LIB} [data-act="fp-fav"]`).click();
    expect((await leer(cmPage, () => S.frasesPropias[0])).fav).toBe(1);
  });

  test('puntaje puesto en el otro equipo: tocar esa estrella no lo borra', async ({ cmPage }) => {
    await libros(cmPage, 'ideas');
    await remoto(cmPage, (s) => { s.libros.items[0].pt = 3; });
    await cmPage.locator(`${LIB} .lb-star[data-v="3"]`).click();
    expect(await leer(cmPage, () => S.libros.items[0].pt)).toBe(3);
    await expect(cmPage.locator(`${LIB} .lb-star.on`)).toHaveCount(3);
    await cmPage.locator(`${LIB} .lb-star[data-v="3"]`).click();   // ahora sí se ve puesta: se saca
    expect(await leer(cmPage, () => S.libros.items[0].pt)).toBe(0);
    await expect(cmPage.locator(`${LIB} .lb-star.on`)).toHaveCount(0);
  });
});

test.describe('libros: puntuar no borra lo escrito', () => {
  const estrella = (page) => page.locator(`${LIB} .lb-star[data-v="4"]`);

  test('nota a medio escribir', async ({ cmPage }) => {
    await libros(cmPage, 'ideas');
    await cmPage.locator(`${LIB} [data-act="nota-nueva"]`).click();
    await cmPage.fill('#lb-n-titulo', 'Título a medias');
    await cmPage.locator(`${LIB} .ne-modo`).click();
    await cmPage.fill('#lb-n-texto', 'Texto largo a medias');
    await estrella(cmPage).click();
    await expect(cmPage.locator('#lb-n-titulo')).toHaveValue('Título a medias');
    await expect(cmPage.locator('#lb-n-texto')).toHaveValue('Texto largo a medias');
    await expect(cmPage.locator(`${LIB} .lb-star.on`)).toHaveCount(4);
    await expect(estrella(cmPage)).toHaveAttribute('aria-pressed', 'true');
    expect(await leer(cmPage, () => S.libros.items[0].pt)).toBe(4);
  });

  test('ítem nuevo de «Para aplicar» a medio escribir', async ({ cmPage }) => {
    await libros(cmPage, 'aplicar');
    await cmPage.fill('#lb-a-nuevo', 'Algo a medias');
    await estrella(cmPage).click();
    await expect(cmPage.locator('#lb-a-nuevo')).toHaveValue('Algo a medias');
  });
});

// ── Negocios ───────────────────────────────────────────────────────────────
const NEG = '#ov-negocios';
test.describe('negocios: el toque pone lo que se ve al revés', () => {
  async function negocios(page, tab) {
    await preparar(page, 'finanzas');
    await page.evaluate(() => {
      const f = Proyectos.newNode('Carpeta de ejemplo', true);
      f.children.push(Object.assign(Proyectos.newNode('Tarea uno', false), { id: 't1' }));
      Proyectos.get('finanzas').push(f); Proyectos.save('finanzas');
      S.negocios = { sueltas: [], items: [{ id: 'n1', nombre: 'Negocio de ejemplo', estado: 'idea', creado: 1, notas: [], vinculo: { tab: 'finanzas', id: f.id },
        eco: [{ id: 'm1', fecha: '2026-12-05', tipo: 'credito_favor', concepto: 'Fiado', monto: 100, moneda: 'ARS', contraparte: '', vence: '', saldado: false, fechaSaldado: '', creado: 1 }] }] };
      Negocios.open();
    });
    await page.locator(`${NEG} .ng-card`).click();
    await page.locator(`${NEG} #ng-tab-${tab}`).click();
  }
  // El otro equipo marca la tarea: se busca por id en cualquier parte del estado.
  const marcar = (page, done) => page.evaluate((d) => T.remoto(`(s) => { (function walk(o) { if (!o || typeof o !== 'object') return; if (o.id === 't1') o.done = ${d}; Object.values(o).forEach(walk); })(s); }`), done);
  const hecha = (page) => leer(page, () => Proyectos.findById('finanzas', 't1').done);
  const casilla = (page) => page.locator(`${NEG} [data-act="tarea-toggle"]`);

  test('tarea ya hecha en el otro equipo: tildarla acá no la destilda', async ({ cmPage }) => {
    await negocios(cmPage, 'tareas');
    await marcar(cmPage, true);
    expect(await hecha(cmPage)).toBe(true);
    await casilla(cmPage).click();
    expect(await hecha(cmPage)).toBe(true);
    await expect(casilla(cmPage)).toHaveAttribute('aria-checked', 'true');
    await casilla(cmPage).click();
    expect(await hecha(cmPage)).toBe(false);
  });

  test('cobrado en el otro equipo: tocar «Cobrado» acá no le cambia la fecha', async ({ cmPage }) => {
    await negocios(cmPage, 'economia');
    await remoto(cmPage, (s) => { Object.assign(s.negocios.items[0].eco[0], { saldado: true, fechaSaldado: '2026-12-10' }); });
    await cmPage.locator(`${NEG} [data-act="mov-saldar"]`).click();
    expect(await leer(cmPage, () => S.negocios.items[0].eco[0])).toMatchObject({ saldado: true, fechaSaldado: '2026-12-10' });
    await cmPage.locator(`${NEG} [data-act="mov-reabrir"]`).click();
    expect(await leer(cmPage, () => S.negocios.items[0].eco[0])).toMatchObject({ saldado: false, fechaSaldado: '' });
  });
});

// ── Seguimiento de avance ──────────────────────────────────────────────────
test.describe('seguimiento de avance: orden por fecha', () => {
  // Cada equipo agrega un punto (y ordena su lista, como saveMilestone); al combinar, el guardado no queda ordenado.
  test('puntos agregados en los dos equipos: tabla, historial y «esperadas hoy» van por fecha', async ({ cmPage }) => {
    await preparar(cmPage);
    await cmPage.evaluate(() => {
      const p = (id, date, expected) => ({ id, date, label: id, real: null, expected });
      const orden = (l) => l.sort((a, b) => _parseMilestoneDate(a.date) - _parseMilestoneDate(b.date));
      S.lawMilestones = [p('mar', '01/03/26', 1), p('dic', '30/12/26', 9)];
      const base = T.clon(S), otro = T.clon(S);
      S.lawMilestones.push(p('nov', '01/11/26', 7)); orden(S.lawMilestones);
      otro.lawMilestones.push(p('jun', '01/06/26', 4)); orden(otro.lawMilestones);
      S = T.clon(_mergeStates(base, T.clon(S), otro));
      renderLawMilestones();
    });
    const fechas = (sel) => cmPage.locator(`${sel} tbody tr td:first-child`).allTextContents();
    expect(await fechas('#lawMsHistBody')).toEqual(['01/03/26', '01/06/26', '01/11/26', '30/12/26']);
    expect(await fechas('#law-milestones-wrap')).toEqual(['01/06/26', '01/11/26', '30/12/26']);   // el anterior al vigente, el vigente y los que siguen
    await expect(cmPage.locator('#law-milestones-wrap .law-lag-num').nth(1)).toHaveText('7');
  });
});

// ── Principios ─────────────────────────────────────────────────────────────
test.describe('principios: posponer un aviso no borra lo escrito', () => {
  async function principios(page) {
    await preparar(page, 'vida');
    await page.evaluate(() => {
      const p = (id) => ({ id, tipo: 'principio', enunciado: 'Enunciado ' + id, porque: '', seccion: 'Vida', haz: '', noHagas: '', fuente: '', habitosIds: [] });
      S.principios = { principios: [p('p1'), p('p2')], categorias: [{ id: 'c1', seccion: 'Vida', nombre: 'Orden' }], objetivos: [], extras: {} };
      Principios.abrir('principios');
    });
  }
  const acciones = { posponer: () => Principios.posponer('p2'), 'posponer en minutos': () => Principios.posponerMin('p2', 60), silenciar: () => Principios.silenciar('p2') };

  for (const [nombre, accion] of Object.entries(acciones)) {
    test(`${nombre} con el formulario abierto`, async ({ cmPage }) => {
      await principios(cmPage);
      await cmPage.evaluate(() => Principios.editarPrincipio('p1'));
      await cmPage.fill('#prf-enun', 'Lo que estaba escribiendo');
      await cmPage.fill('#prf-porque', 'Porque sí');
      await cmPage.evaluate(accion);
      await expect(cmPage.locator('#prf-enun')).toHaveValue('Lo que estaba escribiendo');
      await expect(cmPage.locator('#prf-porque')).toHaveValue('Porque sí');
      const p2 = await leer(cmPage, () => S.principios.principios[1]);
      expect(!!(p2.silenciadoHasta || p2.silenciadoHastaTs)).toBe(true);
    });
  }

  test('posponer con un objetivo a medio escribir', async ({ cmPage }) => {
    await principios(cmPage);
    await cmPage.evaluate(() => { Principios.sub('objetivos'); Principios.nuevoObjetivo(); });
    await cmPage.fill('#pro-texto', 'Objetivo a medias');
    await cmPage.evaluate(() => Principios.posponer('p2'));
    await expect(cmPage.locator('#pro-texto')).toHaveValue('Objetivo a medias');
  });

  test('posponer con una categoría nueva o un cambio de nombre a medio escribir', async ({ cmPage }) => {
    await principios(cmPage);
    await cmPage.evaluate(() => Principios.sub('categorias'));
    await cmPage.fill('#pr-nc-vida', 'Categoría a medias');
    await cmPage.evaluate(() => Principios.posponer('p2'));
    await expect(cmPage.locator('#pr-nc-vida')).toHaveValue('Categoría a medias');
    await cmPage.evaluate(() => Principios.renombrarCategoria('c1'));
    await cmPage.fill('#pr-ren', 'Nombre a medias');
    await cmPage.evaluate(() => Principios.posponer('p2'));
    await expect(cmPage.locator('#pr-ren')).toHaveValue('Nombre a medias');
  });
});

// ── U3b: tocar o posponer no borra lo que está a medio escribir ────────────
test.describe('U3b libros: tocar «aplicado» o favorita', () => {
  const tocar = (page, act) => page.locator(`${LIB} [data-act="${act}"]`).first().click();

  test('ítem nuevo de «Para aplicar», con foco y cursor; después de agregarlo queda vacío', async ({ cmPage }) => {
    await libros(cmPage, 'aplicar');
    await cmPage.fill('#lb-a-nuevo', 'Algo a medias');
    await cmPage.locator('#lb-a-nuevo').evaluate((e) => e.setSelectionRange(3, 3));
    await cmPage.locator(`${LIB} [data-act="apl-ok"]`).dispatchEvent('click');   // como en el iPhone: el toque no saca el foco del campo
    await expect(cmPage.locator('#lb-a-nuevo')).toHaveValue('Algo a medias');
    await expect(cmPage.locator('#lb-a-nuevo')).toBeFocused();
    expect(await cmPage.locator('#lb-a-nuevo').evaluate((e) => e.selectionStart)).toBe(3);
    await tocar(cmPage, 'apl-nuevo');
    await expect(cmPage.locator('#lb-a-nuevo')).toHaveValue('');
    await tocar(cmPage, 'apl-ok');
    await expect(cmPage.locator('#lb-a-nuevo')).toHaveValue('');
  });

  test('libro nuevo a medio cargar', async ({ cmPage }) => {
    await libros(cmPage);
    await cmPage.locator(`${LIB} .lb-addbtn`).click();
    await cmPage.fill('#lb-nuevo-titulo', 'Título a medias');
    await cmPage.selectOption('#lb-nuevo-estado', 'leido');
    await tocar(cmPage, 'fp-fav');
    await expect(cmPage.locator('#lb-nuevo-titulo')).toHaveValue('Título a medias');
    await expect(cmPage.locator('#lb-nuevo-estado')).toHaveValue('leido');
  });

  test('frase suelta en edición: queda lo escrito, y al guardar no pisa lo que cambió el otro equipo', async ({ cmPage }) => {
    await libros(cmPage);
    await cmPage.evaluate(() => { S.frasesPropias.push({ id: 's2', texto: 'Suelta dos' }); Libros.open(); });
    await cmPage.locator(`${LIB} [data-act="fp-editar"][data-id="s1"]`).click();
    await cmPage.fill('#lb-fp-autor', 'Autor a medias');
    await remoto(cmPage, (s) => { s.frasesPropias.find((f) => f.id === 's1').texto = 'Cambiada afuera'; });
    await cmPage.locator(`${LIB} [data-act="fp-fav"][data-id="s2"]`).click();
    await expect(cmPage.locator('#lb-fp-autor')).toHaveValue('Autor a medias');
    await tocar(cmPage, 'fp-guardar');
    expect(await leer(cmPage, () => S.frasesPropias.find((f) => f.id === 's1'))).toEqual({ id: 's1', texto: 'Cambiada afuera', autor: 'Autor a medias' });
  });
});

test.describe('U3b negocios: tildar una tarea o marcar «Cobrado»', () => {
  async function abrir(page, tab) {
    await preparar(page, 'finanzas');
    await page.evaluate(() => {
      const f = Proyectos.newNode('Carpeta de ejemplo', true);
      f.children.push(Object.assign(Proyectos.newNode('Tarea uno', false), { id: 't1' }));
      Proyectos.get('finanzas').push(f); Proyectos.save('finanzas');
      const mov = (id) => ({ id, fecha: '2026-12-05', tipo: 'credito_favor', concepto: 'Fiado ' + id, monto: 100, moneda: 'ARS', contraparte: '', vence: '', saldado: false, fechaSaldado: '', creado: 1 });
      S.negocios = { sueltas: [], items: [{ id: 'n1', nombre: 'Negocio de ejemplo', estado: 'idea', creado: 1, notas: [], vinculo: { tab: 'finanzas', id: f.id }, eco: [mov('m1'), mov('m2')] }] };
      Negocios.open();
    });
    await page.locator(`${NEG} .ng-card`).click();
    await page.locator(`${NEG} #ng-tab-${tab}`).click();
  }
  const cobrar = (page, id) => page.locator(`${NEG} [data-act="mov-saldar"][data-id="${id}"]`).click();

  test('tarea nueva a medio escribir; después de agregarla queda vacía', async ({ cmPage }) => {
    await abrir(cmPage, 'tareas');
    await cmPage.fill('#ng-t-nueva', 'Tarea a medias');
    await cmPage.locator(`${NEG} [data-act="tarea-toggle"]`).first().click();
    await expect(cmPage.locator('#ng-t-nueva')).toHaveValue('Tarea a medias');
    await cmPage.locator(`${NEG} [data-act="tarea-nueva"]`).click();
    await expect(cmPage.locator('#ng-t-nueva')).toHaveValue('');
  });

  test('movimiento nuevo a medio cargar', async ({ cmPage }) => {
    await abrir(cmPage, 'economia');
    await cmPage.locator(`${NEG} [data-act="mov-nuevo"]`).click();
    await cmPage.selectOption('#ng-m-tipo', 'credito_contra');
    await cmPage.fill('#ng-m-concepto', 'Compra a medias');
    await cmPage.fill('#ng-m-monto', '250');
    await cobrar(cmPage, 'm1');
    await expect(cmPage.locator('#ng-m-tipo')).toHaveValue('credito_contra');
    await expect(cmPage.locator('#ng-m-concepto')).toHaveValue('Compra a medias');
    await expect(cmPage.locator('#ng-m-monto')).toHaveValue('250');
    await expect(cmPage.locator('#ng-m-vence-wrap')).toBeVisible();
  });

  test('movimiento en edición: queda lo escrito, y al guardar no pisa lo que cambió el otro equipo', async ({ cmPage }) => {
    await abrir(cmPage, 'economia');
    await cmPage.locator(`${NEG} [data-act="mov-editar"][data-id="m1"]`).click();
    await cmPage.fill('#ng-m-concepto', 'Concepto mío');
    await remoto(cmPage, (s) => { s.negocios.items[0].eco[0].monto = 777; });
    await cobrar(cmPage, 'm2');
    await expect(cmPage.locator('#ng-m-concepto')).toHaveValue('Concepto mío');
    await cmPage.locator(`${NEG} [data-act="mov-guardar"]`).click();
    expect(await leer(cmPage, () => S.negocios.items[0].eco[0])).toMatchObject({ concepto: 'Concepto mío', monto: 777 });
  });
});

test.describe('U3b principios: posponer con casillas o destino elegidos', () => {
  async function abrir(page) {
    await preparar(page, 'vida');
    await page.evaluate(() => {
      S.libros = { items: [{ id: 'b1', titulo: 'Libro de ejemplo', autor: '', cat: '', notas: [], aplicar: [], frases: [{ id: 'f1', texto: 'Frase uno' }, { id: 'f2', texto: 'Frase dos' }] }] };
      S.principios = { principios: [{ id: 'p2', tipo: 'principio', enunciado: 'Dos', seccion: 'Vida', habitosIds: [] }], extras: {}, sembrado: true,
        categorias: [{ id: 'c1', seccion: 'Vida', nombre: 'Uno' }, { id: 'c2', seccion: 'Vida', nombre: 'Dos' }],
        objetivos: [{ id: 'o1', texto: 'Objetivo', horizonte: 'mensual', seccion: 'Vida', categoriaId: 'c1', estado: 'pendiente', principiosIds: [], habitosIds: [] }] };
      Principios.abrir('principios');
    });
  }

  test('casillas de «Importar desde Libros»', async ({ cmPage }) => {
    await abrir(cmPage);
    await cmPage.evaluate(() => { Principios.abrirImportar(); Principios.elegirLibro('b1'); });
    await cmPage.locator('#principios-root input[value="frase|f2"]').check();
    await cmPage.evaluate(() => Principios.posponer('p2'));
    await expect(cmPage.locator('#principios-root input[value="frase|f2"]')).toBeChecked();
    await expect(cmPage.locator('#principios-root input[value="frase|f1"]')).not.toBeChecked();
  });

  test('destino al borrar una categoría', async ({ cmPage }) => {
    await abrir(cmPage);
    await cmPage.evaluate(() => { Principios.sub('categorias'); Principios.borrarCategoria('c1'); });
    await cmPage.selectOption('#pr-dest', 'c2');
    await cmPage.evaluate(() => Principios.posponer('p2'));
    await expect(cmPage.locator('#pr-dest')).toHaveValue('c2');
  });
});

// ── U3c: los campos que se guardan solos, con el foco todavía puesto (en el iPhone tocar un botón no lo saca) ─────────
// dispatchEvent('click') toca sin mover el foco. `guardados` cuenta las veces que se guardó.
const contar = (page) => page.evaluate(() => { T.guardados = 0; window.saveState = () => { T.guardados++; }; });
const guardados = (page) => page.evaluate(() => T.guardados);
const toque = (page, sel) => page.locator(sel).first().dispatchEvent('click');
const salir = (page) => page.evaluate(() => document.activeElement.blur());

test.describe('U3c libros: autor escrito sin salir del campo', () => {
  const TILDE = `${LIB} [data-act="apl-ok"]`;
  const autor = (page) => leer(page, () => S.libros.items[0].autor);

  test('tocar una casilla lo guarda, conserva foco y cursor, y al salir no se guarda de nuevo', async ({ cmPage }) => {
    await libros(cmPage, 'aplicar');
    await contar(cmPage);
    await cmPage.fill('#lb-autor', 'Autora nueva');
    await cmPage.locator('#lb-autor').evaluate((e) => e.setSelectionRange(4, 4));
    await toque(cmPage, TILDE);
    await expect(cmPage.locator('#lb-autor')).toHaveValue('Autora nueva');
    await expect(cmPage.locator('#lb-autor')).toBeFocused();
    expect(await cmPage.locator('#lb-autor').evaluate((e) => e.selectionStart)).toBe(4);
    expect(await autor(cmPage)).toBe('Autora nueva');
    expect(await guardados(cmPage)).toBe(2);   // la casilla y el autor
    await salir(cmPage);
    expect(await guardados(cmPage)).toBe(2);
  });

  test('sin escribir nada, o ya guardado con Enter, no pisa lo que cambió el otro equipo', async ({ cmPage }) => {
    await libros(cmPage, 'aplicar');
    await cmPage.locator('#lb-autor').focus();
    await remoto(cmPage, (s) => { s.libros.items[0].autor = 'Del otro equipo'; });
    await toque(cmPage, TILDE);
    expect(await autor(cmPage)).toBe('Del otro equipo');
    await expect(cmPage.locator('#lb-autor')).toHaveValue('Del otro equipo');
    await cmPage.fill('#lb-autor', 'Mío');
    await cmPage.locator('#lb-autor').press('Enter');   // ya quedó guardado; el foco sigue
    await remoto(cmPage, (s) => { s.libros.items[0].autor = 'Cambiado después'; });
    await toque(cmPage, TILDE);
    expect(await autor(cmPage)).toBe('Cambiado después');
  });
});

test.describe('U3c negocios: nombre escrito sin salir del campo', () => {
  async function abrir(page) {
    await preparar(page, 'finanzas');
    await page.evaluate(() => {
      const f = Proyectos.newNode('Carpeta de ejemplo', true);
      f.children.push(Object.assign(Proyectos.newNode('Tarea uno', false), { id: 't1' }));
      Proyectos.get('finanzas').push(f); Proyectos.save('finanzas');
      S.negocios = { sueltas: [], items: [{ id: 'n1', nombre: 'Negocio de ejemplo', estado: 'idea', creado: 1, notas: [], eco: [], vinculo: { tab: 'finanzas', id: f.id } }] };
      Negocios.open();
    });
    await page.locator(`${NEG} .ng-card`).click();
    await page.locator(`${NEG} #ng-tab-tareas`).click();
  }
  const TILDE = `${NEG} [data-act="tarea-toggle"]`;
  const nombre = (page) => leer(page, () => S.negocios.items[0].nombre);

  test('tildar una tarea lo guarda, conserva foco y cursor, y al salir no se guarda de nuevo', async ({ cmPage }) => {
    await abrir(cmPage);
    await contar(cmPage);
    await cmPage.fill('#ng-nombre', 'Nombre nuevo');
    await cmPage.locator('#ng-nombre').evaluate((e) => e.setSelectionRange(3, 3));
    await toque(cmPage, TILDE);
    await expect(cmPage.locator('#ng-nombre')).toHaveValue('Nombre nuevo');
    await expect(cmPage.locator('#ng-nombre')).toBeFocused();
    expect(await cmPage.locator('#ng-nombre').evaluate((e) => e.selectionStart)).toBe(3);
    expect(await nombre(cmPage)).toBe('Nombre nuevo');
    const antes = await guardados(cmPage);
    await salir(cmPage);
    expect(await guardados(cmPage)).toBe(antes);
  });

  test('sin escribir nada, o ya guardado con Enter, no pisa lo que cambió el otro equipo', async ({ cmPage }) => {
    await abrir(cmPage);
    await cmPage.locator('#ng-nombre').focus();
    await remoto(cmPage, (s) => { s.negocios.items[0].nombre = 'Del otro equipo'; });
    await toque(cmPage, TILDE);
    expect(await nombre(cmPage)).toBe('Del otro equipo');
    await cmPage.fill('#ng-nombre', 'Mío');
    await cmPage.locator('#ng-nombre').press('Enter');
    await remoto(cmPage, (s) => { s.negocios.items[0].nombre = 'Cambiado después'; });
    await toque(cmPage, TILDE);
    expect(await nombre(cmPage)).toBe('Cambiado después');
  });
});
