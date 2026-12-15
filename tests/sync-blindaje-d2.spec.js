// Blindaje de sync, bloque D2 (menores). Puntos: 5 (redibujo diferido con foco en un campo), 3 (conflictos visibles en el merge),
// 4 (puntaje del modo juego: combinar en vez de pisar). El punto 2 (carrera al ceder ventana) está en ventana-unica.spec.js.
'use strict';
const { test, expect } = require('./support/fixtures');

const eventos = p => p.evaluate(() => JSON.parse(localStorage.getItem('_syncEvents') || '[]').map(e => e.tipo));

test.describe('D2-5: dato remoto no borra lo que se está escribiendo', () => {
  test('con foco en un campo de texto, lo remoto se aplica a S pero el redibujo espera al blur (una sola vez)', async ({ cmPage: p }) => {
    // Campo visible en una zona que el redibujo reconstruye: el espía borra la zona (como lo hace un render real que rehace el HTML) y llama al original.
    await p.evaluate(() => {
      const z = document.createElement('div'); z.id = 'zz-zona'; z.style.cssText = 'position:fixed;top:80px;left:80px;z-index:99999;background:#fff;padding:8px';
      const i = document.createElement('input'); i.type = 'text'; i.id = 'zz-escribiendo'; z.appendChild(i); document.body.appendChild(z);
      window.__rr = 0; const o = _reRenderAll;
      _reRenderAll = function () { window.__rr++; const zz = document.getElementById('zz-zona'); if (zz) zz.replaceChildren(); return o.apply(this, arguments); };
      localStorage.setItem('_syncEvents', '[]');
    });
    const campo = p.locator('#zz-escribiendo');
    await campo.focus();
    await campo.fill('texto a medio escribir');
    // llegan dos estados remotos seguidos mientras se escribe
    await p.evaluate(() => {
      _applyRemoteState(JSON.stringify(Object.assign({}, S, { notaRemota: 1 })), Date.now());
      _applyRemoteState(JSON.stringify(Object.assign({}, S, { notaRemota: 2 })), Date.now() + 1);
    });
    expect(await p.evaluate(() => S.notaRemota), 'S sí se aplica').toBe(2);
    expect(await p.evaluate(() => window.__rr), 'no se redibujó mientras había foco').toBe(0);
    await expect(campo).toHaveValue('texto a medio escribir');
    expect(await p.evaluate(() => document.activeElement && document.activeElement.id)).toBe('zz-escribiendo');
    expect((await eventos(p)).filter(t => t === 'redibujo-diferido').length).toBeGreaterThanOrEqual(1);
    // al salir del campo se redibuja con lo remoto, una sola vez
    await p.evaluate(() => document.activeElement.blur());
    await expect.poll(() => p.evaluate(() => window.__rr)).toBe(1);
    await expect(campo).toHaveCount(0);   // el redibujo reconstruyó la lista
    await p.waitForTimeout(300);
    expect(await p.evaluate(() => window.__rr), 'una sola vez').toBe(1);
  });

  test('sin foco en un campo editable el redibujo es inmediato (como siempre)', async ({ cmPage: p }) => {
    await p.evaluate(() => { document.activeElement && document.activeElement.blur(); window.__rr = 0; const o = _reRenderAll; _reRenderAll = function () { window.__rr++; return o.apply(this, arguments); }; });
    await p.evaluate(() => _applyRemoteState(JSON.stringify(Object.assign({}, S, { notaRemota: 3 })), Date.now()));
    expect(await p.evaluate(() => window.__rr)).toBe(1);
    expect(await eventos(p)).not.toContain('redibujo-diferido');
  });
});
