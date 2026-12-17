// Tanda 8 · K12 — las ventanas «Nuevo Objetivo», «Editar objetivo» y «Nueva Meta Mensual» tienen cabecera como el resto:
// título en mayúsculas chicas y ✕ redonda y chica a la derecha, centrada en vertical con el título.
// Con T8_SHOTS=<carpeta> guarda una captura de la ventana abierta (390 o 1280 según el proyecto).
'use strict';
const { test, expect } = require('./support/fixtures');
const fs = require('fs');
const path = require('path');

const SHOTS = process.env.T8_SHOTS || '';
const VENTANAS = ['modal-add-qobj', 'modal-edit-qobj', 'modal-add-mgoal'];

for (const id of VENTANAS) {
  test(`K12 · ${id}: ✕ redonda, chica, a la derecha y centrada con el título`, async ({ cmPage: page }, testInfo) => {
    await page.setViewportSize(testInfo.project.name === 'chromium-mobile' ? { width: 390, height: 844 } : { width: 1280, height: 900 });
    await page.evaluate(i => openModal(i), id);
    const modal = page.locator(`#${id} .modal`);
    await expect(page.locator(`#${id}`)).toHaveClass(/open/);
    const x = page.locator(`#${id} .modal-close`);
    const t = page.locator(`#${id} .modal-title`);
    // la animación de apertura (clip-path) termina sola: esperar el estado final, no un instante
    await expect.poll(async () => (await modal.evaluate(m => getComputedStyle(m).clipPath))).toMatch(/none|inset\(0/);
    const r = await x.evaluate(el => { const c = getComputedStyle(el); const b = el.getBoundingClientRect(); return { w: b.width, h: b.height, rad: parseFloat(c.borderTopLeftRadius), right: b.right, cy: b.top + b.height / 2 }; });
    expect(r.w).toBe(r.h);
    expect(r.w).toBeLessThanOrEqual(36);
    expect(r.w).toBeGreaterThanOrEqual(24);
    expect(r.rad).toBeGreaterThanOrEqual(r.w / 2 - 0.5);   // redonda
    const m = await modal.evaluate(el => { const b = el.getBoundingClientRect(); const c = getComputedStyle(el); return b.right - parseFloat(c.paddingRight); });
    expect(Math.abs(r.right - m)).toBeLessThanOrEqual(1.5);   // pegada al borde derecho del contenido
    const tb = await t.evaluate(el => { const b = el.getBoundingClientRect(); return b.top + b.height / 2; });
    expect(Math.abs(r.cy - tb)).toBeLessThanOrEqual(1.5);   // centro vertical alineado con el título
    expect(await t.evaluate(el => getComputedStyle(el).textTransform)).not.toBe('uppercase');   // regla 2b: sin MAYÚSCULAS forzadas
    expect(await t.evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeLessThanOrEqual(15);
    if (SHOTS && id === 'modal-add-qobj') {
      fs.mkdirSync(SHOTS, { recursive: true });
      await page.screenshot({ path: path.join(SHOTS, `k12-${page.viewportSize().width}.png`) });
    }
  });
}
