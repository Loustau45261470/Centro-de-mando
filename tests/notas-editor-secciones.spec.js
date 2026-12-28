// El editor de notas en Libros, Negocios y Salud: se monta, escribe, guarda y no pierde lo escrito. Textos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');
const path = require('path');

const TEXTO = '# Título\nHay **algo** {ambar:importante}\n!idea Una idea\n[ ] Hacer algo\n| A | B |\n| 1 | 2 |';
const SECCIONES = [
  { nombre: 'libros', ov: '#ov-libros', ta: 'lb-n-texto', guardar: '[data-act="nota-guardar"]', nota: '.lb-note',
    abrir: (t) => {
      S.libros = { items: [{ id: 'l1', titulo: 'Libro de ejemplo', autor: 'Autor', estado: 'leyendo', frases: [], aplicar: [], notas: [{ id: 'x1', cat: 'ideas', titulo: 'Nota', texto: t, fecha: '2026-12-01' }] }] };
      librosOpen(); _lbV.screen = 'libro'; _lbV.id = 'l1'; _lbV.tab = 'ideas'; _lbV.nota = { cat: 'ideas', id: 'x1' }; _lbRender();
    },
    leer: () => S.libros.items[0].notas[0].texto },
  { nombre: 'negocios', ov: '#ov-negocios', ta: 'ng-n-texto', guardar: '[data-act="nota-guardar"]', nota: '.ng-note',
    abrir: (t) => {
      S.negocios = { items: [{ id: 'g1', nombre: 'Negocio de ejemplo', estado: 'idea', movs: [], tareas: [], notas: [{ id: 'x1', cat: 'ideas', titulo: 'Nota', texto: t, fecha: '2026-12-01' }] }], sueltas: [] };
      negociosOpen(); _ngV.screen = 'negocio'; _ngV.id = 'g1'; _ngV.tab = 'ideas'; _ngV.nota = { cat: 'ideas', id: 'x1' }; _ngRender();
    },
    leer: () => S.negocios.items[0].notas[0].texto },
  { nombre: 'salud', ov: '#ov-salud-notas', ta: 'sn-f-texto', guardar: '.nt-form-acts .nt-add', nota: '.nt-note',
    abrir: (t) => {
      S.notasSalud = [{ id: 'x1', categoria: 'lesiones', titulo: 'Nota', tag: '', fecha: '2026-12-01', texto: t }];
      saludNotasOpen(); saludNotasOpenCat('lesiones'); saludNotasEdit('x1');
    },
    leer: () => S.notasSalud[0].texto },
];

for (const s of SECCIONES) {
  const hoja = `${s.ov} .ne-hoja`;
  test(`${s.nombre}: abre con el editor, sin tocar guarda igual y lo escrito se ve en la nota`, async ({ cmPage: page, consoleErrors }) => {
    await page.evaluate(s.abrir, TEXTO);
    await expect(page.locator(hoja)).toBeVisible();
    await expect(page.locator('#' + s.ta)).toBeHidden();
    await expect(page.locator(`${s.ov} .nt-preview-btn`)).toBeHidden();
    await page.locator(`${s.ov} ${s.guardar}`).click();
    expect(await page.evaluate(s.leer)).toBe(TEXTO);

    await page.evaluate(s.abrir, 'uno');
    await page.locator(hoja + ' p').first().click();
    await page.keyboard.press('End'); await page.keyboard.press('Enter');
    await page.keyboard.type('dos tres');
    for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+ArrowLeft');
    await page.keyboard.press('Control+b');
    await expect.poll(() => page.evaluate((id) => document.getElementById(id).value, s.ta)).toBe('uno\ndos **tres**');
    await page.locator(`${s.ov} ${s.guardar}`).click();
    expect(await page.evaluate(s.leer)).toBe('uno\ndos **tres**');
    await expect(page.locator(`${s.ov} ${s.nota} strong`)).toHaveText('tres');
    await expect(page.locator('.ne-capa')).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
  });

  test(`${s.nombre}: 390 px sin desborde y «Guardar» a la vista por encima de las barras`, async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(s.abrir, TEXTO);
    await page.locator(hoja + ' p').first().click();
    for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowLeft');
    await expect(page.locator('.ne-bub.on')).toBeVisible();
    const m = await page.evaluate((h) => ({ pagina: document.documentElement.scrollWidth, der: document.querySelector(h).getBoundingClientRect().right }), hoja);
    expect(m.pagina).toBeLessThanOrEqual(390); expect(m.der).toBeLessThanOrEqual(390);
    await page.locator(`${s.ov} ${s.guardar}`).click();   // falla si una barra lo tapa
    await expect(page.locator(hoja)).toHaveCount(0);
  });
}

test('libros: puntuar con el editor abierto conserva lo escrito y deja un solo editor andando', async ({ cmPage: page }) => {
  await page.evaluate(SECCIONES[0].abrir, 'uno');
  const hoja = page.locator('#ov-libros .ne-hoja');
  await hoja.locator('p').first().click(); await page.keyboard.press('End'); await page.keyboard.type(' y dos');
  await page.locator('#ov-libros .lb-star[data-v="4"]').click();
  await expect(hoja).toHaveCount(1); await expect(page.locator('.ne-capa')).toHaveCount(1);
  await hoja.locator('p').first().click(); await page.keyboard.press('End'); await page.keyboard.type(' y tres');
  await page.locator('#ov-libros [data-act="nota-guardar"]').click();
  expect(await page.evaluate(SECCIONES[0].leer)).toBe('uno y dos y tres');
});

test('salud: la búsqueda compara sin las marcas', async ({ cmPage: page }) => {
  await page.evaluate(SECCIONES[2].abrir, 'la rodilla {ambar:derecha} duele');
  await page.evaluate(() => { _snCancel(); _snOnSearch('rodilla derecha duele'); });
  await expect(page.locator('#ov-salud-notas .nt-list .nt-note')).toHaveCount(1);
});

test('capturas', async ({ cmPage: page }) => {
  test.skip(!process.env.CAP, 'sin CAP');
  for (const w of [1280, 390]) for (const s of SECCIONES) {
    await page.setViewportSize({ width: w, height: w > 600 ? 900 : 844 });
    await page.evaluate(s.abrir, TEXTO);
    await page.locator(`${s.ov} .ne-hoja p`).first().click();
    await page.keyboard.press('End');
    for (let i = 0; i < 6; i++) await page.keyboard.press('Shift+ArrowLeft');
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(process.env.CAP, `${s.nombre}-${w}.png`) });
    await page.evaluate((o) => CMOverlay.close(document.querySelector(o)), s.ov);
  }
});
