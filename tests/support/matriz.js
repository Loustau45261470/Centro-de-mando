// Ayudas para los specs de la lista de tareas («Matriz con reloj»).
// A ≤600 px la matriz se achica a 4 botones y solo se ve el cuadro del elegido (por defecto «Urgente · importante»):
// antes de buscar una tarea de otro cuadro hay que tocar su botón. En escritorio no hace nada.
'use strict';
const { expect } = require('@playwright/test');

const esMovil = (page) => (page.viewportSize() || { width: 1280 }).width <= 600;

async function abrirCuadro(page, q) {
  // Si Planificación está abierta, el que se toca es el suyo (la tarjeta de la sección queda debajo del overlay).
  const ambito = (await page.locator('#ov-planner.show').count()) ? '#ov-planner.show ' : '';
  const sel = `${ambito}.tl-tile[data-q="${q}"]:visible`;
  const tile = page.locator(sel).first();
  if (!(await tile.count())) return;
  if ((await tile.getAttribute('aria-pressed')) !== 'true') await tile.click();
  await expect(page.locator(sel).first()).toHaveAttribute('aria-pressed', 'true');
}
module.exports = { abrirCuadro, esMovil };
