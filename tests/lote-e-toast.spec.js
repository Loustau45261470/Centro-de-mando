// T46: a 390 px el cartel «Sincronizado» caía encima de la ✕ de las ventanas y se comía el toque.
'use strict';
const fs = require('fs');
const path = require('path');
const { test, expect } = require('./support/fixtures');

const SYNC = '🔄 Sincronizado';
const cartel = (page, texto) => page.locator('#toast .ts', { hasText: texto });

async function abrirConCartel(page, texto) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => Principios.abrir());
  await expect(page.locator('#ov-principios.show .cm-ov-close')).toBeVisible();
  await page.evaluate((t) => { document.querySelectorAll('#toast .ts').forEach((x) => x.remove()); showToast(t); }, texto);
  await expect(cartel(page, texto)).toBeVisible();
  // la animación de entrada terminada: recién ahí el cartel está en su lugar
  await cartel(page, texto).evaluate((e) => Promise.all(e.getAnimations().filter((a) => a.animationName === 'tsIn').map((a) => a.finished)));
}
// centro de la parte de la ✕ que el cartel tapa (null si no se pisan)
const cruce = (page) => page.evaluate(() => {
  const a = document.querySelector('#ov-principios .cm-ov-close').getBoundingClientRect(), b = document.querySelector('#toast .ts').getBoundingClientRect();
  const x1 = Math.max(a.left, b.left), x2 = Math.min(a.right, b.right), y1 = Math.max(a.top, b.top), y2 = Math.min(a.bottom, b.bottom);
  return x2 > x1 && y2 > y1 ? { x: (x1 + x2) / 2, y: (y1 + y2) / 2 } : null;
});

test.describe('lote E · el cartel «Sincronizado» no tapa la ✕', () => {
  test('el texto es el que usa el sync', () => {
    expect(fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8')).toContain("showToast('" + SYNC + "')");
  });

  test('tocar la ✕ por debajo del cartel cierra la ventana', async ({ cmPage: page, consoleErrors }) => {
    await abrirConCartel(page, SYNC);
    const p = await cruce(page);
    expect(p).not.toBeNull();   // de verdad se pisan
    await page.mouse.click(p.x, p.y);
    await expect(page.locator('#ov-principios.show')).toHaveCount(0);
    await expect(cartel(page, SYNC)).toBeVisible();   // el cartel sigue su curso
    expect(consoleErrors).toEqual([]);
  });

  test('los demás carteles se siguen cerrando al tocarlos', async ({ cmPage: page }) => {
    await abrirConCartel(page, 'Guardado');
    await cartel(page, 'Guardado').click();
    await expect(page.locator('#toast .ts')).toHaveCount(0);
    await expect(page.locator('#ov-principios.show')).toHaveCount(1);
  });
});
