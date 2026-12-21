// CMViz (motion.js) pausa lo que no se ve. 21/12: pausaba también a los HIJOS del elemento fuera de pantalla, y eso congelaba
// animaciones de entrada (finitas, que arrancan invisibles) → contenido en blanco. Ahora solo se pausa el elemento marcado.
// Y lo que se dibuja después del clic (render diferido) también se detecta y se pausa si queda fuera de pantalla.
const { test, expect } = require('./support/fixtures');

test('un hijo con animación de entrada dentro de algo fuera de pantalla no queda congelado', async ({ cmPage: page, consoleErrors }) => {
  const r = await page.evaluate(async () => {
    const st = document.createElement('style');
    st.textContent = '@keyframes tz-in{from{opacity:0}to{opacity:1}} @keyframes tz-loop{to{opacity:.5}} .tz-p{position:absolute;top:5000px;animation:tz-loop 1s infinite} .tz-h{animation:tz-in .3s both}';
    document.head.appendChild(st);
    const p = document.createElement('div'); p.className = 'tz-p'; p.setAttribute('data-fuera', '');
    p.innerHTML = '<span class="tz-h">hola</span>';
    document.body.appendChild(p);
    await new Promise(res => setTimeout(res, 700));
    const h = p.querySelector('.tz-h');
    return { padre: p.getAnimations()[0] && p.getAnimations()[0].playState, opacidadHijo: getComputedStyle(h).opacity };
  });
  expect(r.padre).toBe('paused');
  expect(r.opacidadHijo).toBe('1');
  expect(consoleErrors).toEqual([]);
});

test('una animación infinita dibujada después del clic y fuera de pantalla se pausa sola', async ({ cmPage: page, consoleErrors }) => {
  await page.evaluate(() => {
    const st = document.createElement('style');
    st.textContent = '@keyframes tz-loop2{to{opacity:.5}} .tz-lejos{position:absolute;top:5000px;animation:tz-loop2 1s infinite}';
    document.head.appendChild(st);
    const el = document.createElement('div'); el.className = 'tz-lejos'; el.textContent = 'x';
    document.body.appendChild(el);
  });
  await expect.poll(() => page.evaluate(() => document.querySelector('.tz-lejos').hasAttribute('data-fuera')), { timeout: 4000 }).toBe(true);
  expect(consoleErrors).toEqual([]);
});
