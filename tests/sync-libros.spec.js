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

// ── Los dos equipos hacen lo mismo sin verse ───────────────────────────────
// dosVeces: se arranca de lo mismo, cada equipo hace lo suyo por la pantalla y se combina con _mergeStates de verdad.
async function dosVeces(page, en) {
  const base = await leer(page, () => S);
  await en();
  const uno = await leer(page, () => S);
  await page.evaluate((b) => { S = b; }, base);
  await en();
  await page.evaluate(([b, l]) => { S = T.clon(_mergeStates(b, l, T.clon(S))); }, [base, uno]);
}

test.describe('importar desde Libros en los dos equipos', () => {
  const lista = (page) => leer(page, () => S.principios.principios);
  async function sembrar(page, previos = []) {
    await preparar(page, 'vida');
    await page.evaluate((previos) => {
      S.libros = { items: [{ id: 'b1', titulo: 'Libro de ejemplo', autor: '', cat: '', notas: [], aplicar: [], frases: [{ id: 'f1', texto: 'Frase uno' }, { id: 'f2', texto: 'Frase dos' }] }] };
      S.principios = { principios: previos, categorias: [], objetivos: [], extras: {}, sembrado: true };
    }, previos);
  }
  const importar = (page, items) => async () => {
    await page.evaluate(() => { Principios.abrir('principios'); Principios.abrirImportar(); Principios.elegirLibro('b1'); });
    for (const i of items) await page.locator(`#principios-root input[data-pr="imp"][value="${i}"]`).check();
    await page.locator('#principios-root button', { hasText: 'Importar seleccionados' }).click();
  };

  test('lo mismo importado en los dos queda una sola vez', async ({ cmPage }) => {
    await sembrar(cmPage);
    await dosVeces(cmPage, importar(cmPage, ['frase|f1', 'frase|f2']));
    expect((await lista(cmPage)).map((p) => p.enunciado).sort()).toEqual(['Frase dos', 'Frase uno']);
  });

  test('lo importado antes (id al azar) no se toca ni se duplica; un id ya ocupado no se pisa', async ({ cmPage }) => {
    const viejo = { id: 'azar1', tipo: 'principio', enunciado: 'Frase uno', origen: { libroId: 'b1', tipo: 'frase', itemId: 'f1' } };
    const ocupado = { id: 'lib-b1-frase-f2', tipo: 'principio', enunciado: 'Otra cosa' };
    await sembrar(cmPage, [viejo, ocupado]);
    await cmPage.evaluate(() => { Principios.abrir('principios'); Principios.abrirImportar(); Principios.elegirLibro('b1'); });
    await expect(cmPage.locator('#principios-root input[value="frase|f1"]')).toBeDisabled();
    await importar(cmPage, ['frase|f2'])();
    const p = await lista(cmPage);
    expect(p.slice(0, 2)).toEqual([viejo, ocupado]);
    expect(p).toHaveLength(3);
    expect(new Set(p.map((x) => x.id)).size).toBe(3);
  });
});

test.describe('mover una idea suelta en los dos equipos', () => {
  test('al mismo negocio: la nota queda una sola vez', async ({ cmPage }) => {
    await preparar(cmPage, 'finanzas');
    await cmPage.evaluate(() => {
      S.negocios = { sueltas: [{ id: 's1', titulo: 'Idea suelta', texto: 'Detalle', fecha: '2026-12-01', creado: 1 }],
        items: [{ id: 'n1', nombre: 'Negocio de ejemplo', estado: 'idea', creado: 1, notas: [], eco: [], vinculo: null }] };
    });
    await dosVeces(cmPage, async () => {
      await cmPage.evaluate(() => Negocios.open());
      await cmPage.locator('#ov-negocios .ng-mover').selectOption('n1');
    });
    const d = await leer(cmPage, () => S.negocios);
    expect(d.sueltas).toEqual([]);
    expect(d.items[0].notas.map((n) => n.titulo)).toEqual(['Idea suelta']);
  });
});
