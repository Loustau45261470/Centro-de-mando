// Auditoría 3: Libros y Negocios abiertos mientras el otro equipo ya hizo el mismo paso. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');

const llega = (page, cambio) => page.evaluate((f) => {
  clearTimeout(_fbSaveTid); window._fbSave = () => {};
  const o = JSON.parse(JSON.stringify(S)); (0, eval)('(' + f + ')')(o); _applyRemoteState(JSON.stringify(o), Date.now());
}, String(cambio));

test('Libros: «→ Hábito» sobre un ítem ya convertido en el otro equipo no crea un segundo hábito', async ({ cmPage: page }) => {
  await page.evaluate(() => {
    S.habitTrackers = { vida: [], finanzas: [], salud: [], conocimiento: [], ia: [] };
    S.libros = { items: [{ id: 'b1', titulo: 'Libro inventado', autor: '', estado: 'leyendo', notas: [], frases: [], aplicar: [{ id: 'ap1', texto: 'Leer 10 páginas' }] }] };
    Libros.open({ id: 'b1', tab: 'aplicar' });
  });
  await llega(page, (o) => {
    o.habitTrackers.vida.push({ id: 'h-cel', name: 'Leer 10 páginas', emoji: 'L', days: {} });
    o.libros.items[0].aplicar[0].hab = 'vida|h-cel';
  });
  await page.locator('#ov-libros [data-act="conv"][data-k="habito"]').click();   // la ventana todavía lo ofrece
  await page.locator('#ov-libros [data-act="conv-crear"]').click();
  const r = await page.evaluate(() => ({ habitos: Object.values(S.habitTrackers).flat().length, vinculo: S.libros.items[0].aplicar[0].hab }));
  expect(r).toEqual({ habitos: 1, vinculo: 'vida|h-cel' });
});

test('Negocios: «crear carpeta» cuando el otro equipo ya la creó no duplica la carpeta', async ({ cmPage: page }) => {
  await page.evaluate(() => {
    S.negocios = { items: [{ id: 'n1', nombre: 'Negocio inventado', estado: 'idea', creado: 1, notas: [], eco: [], vinculo: null }], sueltas: [] };
    negociosOpen();
  });
  await page.locator('#ov-negocios [data-act="abrir"][data-id="n1"]').click();
  await page.locator('#ov-negocios [data-act="tab"][data-t="tareas"]').click();
  await llega(page, (o) => {
    if (!o.proyectos) o.proyectos = {};
    const nodo = { id: 'carp-cel', label: 'Negocio inventado', tipo: 'carpeta', children: [], done: false };
    (o.proyectos.finanzas || (o.proyectos.finanzas = [])).push(nodo);
    o.negocios.items[0].vinculo = { tab: 'finanzas', id: 'carp-cel' };
  });
  await page.locator('#ov-negocios [data-act="vinc-crear"]').click();
  const r = await page.evaluate(() => ({ carpetas: Proyectos.get('finanzas').filter((n) => n.label === 'Negocio inventado').length, vinculo: S.negocios.items[0].vinculo.id }));
  expect(r).toEqual({ carpetas: 1, vinculo: 'carp-cel' });
});

test('Libros: «→ Tarea» sobre un ítem ya convertido en el otro equipo no crea una segunda tarea', async ({ cmPage: page }) => {
  await page.evaluate(() => {
    S.libros = { items: [{ id: 'b1', titulo: 'Libro inventado', autor: '', estado: 'leyendo', notas: [], frases: [], aplicar: [{ id: 'ap1', texto: 'Ordenar el escritorio' }] }] };
    Libros.open({ id: 'b1', tab: 'aplicar' });
  });
  await llega(page, (o) => {
    if (!o.proyectos) o.proyectos = {};
    const tarea = { id: 't-cel', label: 'Ordenar el escritorio', tipo: 'tarea', children: [], done: false };
    (o.proyectos.vida || (o.proyectos.vida = [])).push({ id: 'c-cel', label: 'Libros', tipo: 'carpeta', children: [tarea], done: false });
    o.libros.items[0].aplicar[0].tar = 'vida|t-cel';
  });
  await page.locator('#ov-libros [data-act="conv"][data-k="tarea"]').click();
  await page.locator('#lb-c-sec').selectOption('vida');
  await page.locator('#ov-libros [data-act="conv-crear"]').click();
  const r = await page.evaluate(() => ({ tareas: Proyectos.get('vida').filter((n) => n.label === 'Libros').flatMap((n) => n.children).length, vinculo: S.libros.items[0].aplicar[0].tar }));
  expect(r).toEqual({ tareas: 1, vinculo: 'vida|t-cel' });
});
