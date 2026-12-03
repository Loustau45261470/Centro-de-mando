// Espera a que un elemento deje de moverse (scroll suave / animacion de entrada de seccion):
// su caja es identica en N cuadros consecutivos. Reemplaza waitForTimeout fijos.
'use strict';

async function esperarEstable(locator, { cuadros = 4, timeout = 10000 } = {}) {
  await locator.waitFor({ state: 'visible', timeout });
  await locator.evaluate(
    (el, n) =>
      new Promise((resolve) => {
        let prev = null, iguales = 0;
        const paso = () => {
          const r = el.getBoundingClientRect();
          const k = [r.top, r.left, r.width, r.height].map((v) => Math.round(v * 2) / 2).join('|');
          iguales = k === prev ? iguales + 1 : 0;
          prev = k;
          if (iguales >= n) resolve();
          else requestAnimationFrame(paso);
        };
        requestAnimationFrame(paso);
      }),
    cuadros,
    { timeout }
  );
}

module.exports = { esperarEstable };
