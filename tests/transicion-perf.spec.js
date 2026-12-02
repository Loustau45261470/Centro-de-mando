// Cambio de sección rápido (app.js _tabVigente/_tabMarcar): volver a una sección cuyo contenido no cambió no la re-renderiza;
// un guardado, lo que llega por sync, el cambio de día o 5 minutos la vuelven a renderizar. Y la cascada C2 fiel a la maqueta
// (motion.js enterPanel + styles.css card-cascade): cabecera desde la izquierda, tarjetas que suben con el brillo de la sección.
'use strict';
const { test, expect } = require('./support/fixtures');

const irA = async (page, tab) => {
  await page.click(`.nav-btn[data-tab="${tab}"]`);
  await expect(page.locator(`#tab-${tab}`)).toHaveClass(/active/);
  await page.waitForTimeout(150);
};
// Cuenta las llamadas a renderFinanzasTab (global de finanzas.js, la llama _switchTabNow por nombre).
const contar = (page) => page.evaluate(() => {
  window.__rf = 0;
  if (!window.__rfW) { const o = window.renderFinanzasTab; window.renderFinanzasTab = function () { window.__rf++; return o.apply(this, arguments); }; window.__rfW = 1; }
});
const llamadas = (page) => page.evaluate(() => window.__rf);

test.describe('cambio de sección sin re-render innecesario', () => {
  test('(a) volver a Finanzas sin cambios no la re-renderiza y sus números se descifran igual', async ({ cmPage: page, consoleErrors }) => {
    await irA(page, 'finanzas'); await irA(page, 'vida');
    await contar(page);
    await irA(page, 'finanzas');
    expect(await llamadas(page), 'sin re-render').toBe(0);
    // la tira de KPIs entra igual: descifrado en curso o ya terminado con su valor real
    const k = await page.evaluate(() => [...document.querySelectorAll('#kpi-finanzas .k-val')].map((e) => ({ dx: !!e._dx || e.classList.contains('dx-on'), pop: e.classList.contains('k-pop') })));
    expect(k.length).toBeGreaterThan(0);
    expect(k.every((x) => x.pop)).toBe(true);
    expect(k.some((x) => x.dx)).toBe(true);
    expect(consoleErrors).toEqual([]);
  });

  test('(b) un guardado que cambia algo que Finanzas muestra la vuelve a renderizar; uno que no, no', async ({ cmPage: page }) => {
    await irA(page, 'finanzas'); await irA(page, 'vida');
    await contar(page);
    await page.evaluate(() => saveState());                                   // guardado sin cambios de Finanzas
    await irA(page, 'finanzas');
    expect(await llamadas(page), 'guardado sin cambios de Finanzas').toBe(0);
    await irA(page, 'vida');
    await page.evaluate(() => { S.accounts[0].name = 'Cuenta editada en otra sección'; saveState(); });
    await irA(page, 'finanzas');
    expect(await llamadas(page), 'cambió una cuenta').toBe(1);
    await expect(page.locator('#accountList')).toContainText('Cuenta editada en otra sección');
    await irA(page, 'vida'); await irA(page, 'finanzas');
    expect(await llamadas(page), 'y la siguiente vuelta ya no').toBe(1);
  });

  test('(b2) tildar un hábito de Vida no obliga a redibujar Finanzas, pero Vida sí se redibuja al volver', async ({ cmPage: page }) => {
    await page.evaluate(() => { if (!S.habitTrackers.vida.length) S.habitTrackers.vida.push({ id: 'hz1', name: 'Hábito de ejemplo', days: {} }); });
    await irA(page, 'finanzas'); await irA(page, 'vida'); await irA(page, 'finanzas');
    await contar(page);
    await page.evaluate(() => { window.__rv = 0; const o = window.renderHabitsCard; window.renderHabitsCard = function (s) { if (s === 'vida') window.__rv++; return o.apply(this, arguments); }; });
    await page.evaluate(() => { const h = S.habitTrackers.vida[0], d = getActiveDate(); setHabitDay('vida', h.id, d, 'done'); });
    await irA(page, 'vida');
    expect(await page.evaluate(() => window.__rv), 'Vida se redibuja (cambió lo que muestra)').toBe(1);
    await irA(page, 'finanzas');
    expect(await llamadas(page), 'Finanzas sigue armada').toBe(0);
  });

  test('(b3) al entrar, Finanzas no dibuja lo que vive en un overlay cerrado; la tarjeta de la pestaña sí', async ({ cmPage: page }) => {
    await page.evaluate(() => {
      window.__n = { act: 0, cred: 0 };
      const a = window.renderActivity, c = window.renderCredit;
      window.renderActivity = function () { window.__n.act++; return a.apply(this, arguments); };
      window.renderCredit = function () { window.__n.cred++; return c.apply(this, arguments); };
    });
    await irA(page, 'finanzas');
    const r = await page.evaluate(() => ({ n: { ...window.__n }, oculto: !document.getElementById('activityList').getClientRects().length }));
    expect(r.oculto, 'el historial vive en un overlay cerrado').toBe(true);
    expect(r.n).toEqual({ act: 1, cred: 1 });   // Actividad se dibuja siempre: también pinta lo visible de su tarjeta
    // cualquier otro llamado (guardar, sync) dibuja todo en el acto
    await page.evaluate(() => { window.__n = { act: 0, cred: 0 }; renderFinanzasTab(); });
    expect(await page.evaluate(() => window.__n)).toEqual({ act: 1, cred: 1 });
  });

  test('(c) lo que llega de otro dispositivo se ve: con la sección a la vista y al volver a una que estaba armada', async ({ cmPage: page }) => {
    await irA(page, 'finanzas');
    const nombre = await page.evaluate(() => { const a = visibleAccounts()[0]; return a && a.id; });
    expect(nombre).toBeTruthy();
    const remoto = (page, txt) => page.evaluate(({ id, txt }) => {
      const s = JSON.parse(JSON.stringify(S)); s.accounts.find((a) => a.id === id).name = txt;
      _applyRemoteState(JSON.stringify(s), null);
    }, { id: nombre, txt });
    await remoto(page, 'Cuenta remota A');
    await expect(page.locator('#accountList')).toContainText('Cuenta remota A');   // visible: se actualiza en el acto
    await irA(page, 'vida');
    await remoto(page, 'Cuenta remota B');                                        // llega con Finanzas armada de fondo
    await contar(page);
    await irA(page, 'finanzas');
    expect(await llamadas(page)).toBe(1);
    await expect(page.locator('#accountList')).toContainText('Cuenta remota B');
  });

  test('(d) pasados 5 minutos se vuelve a renderizar (lo que depende de la hora)', async ({ cmPage: page }) => {
    await irA(page, 'finanzas'); await irA(page, 'vida');
    await contar(page);
    await page.evaluate(() => { _tabRenderMarca.finanzas.t -= 5 * 60 * 1000 + 1; });
    await irA(page, 'finanzas');
    expect(await llamadas(page)).toBe(1);
  });
});

test.describe('cascada C2 fiel a la maqueta', () => {
  test('(e) cabecera desde la izquierda y tarjetas que suben escalonadas; todo opaco y quieto al terminar', async ({ cmPage: page, consoleErrors }) => {
    await irA(page, 'finanzas'); await irA(page, 'vida');
    await page.waitForTimeout(1200);
    const r = await page.evaluate(() => new Promise((ok) => {
      const t0 = performance.now(), F = [];
      document.querySelector('.nav-btn[data-tab="finanzas"]').click();
      const tick = () => {
        const t = performance.now() - t0, p = document.getElementById('tab-finanzas');
        if (p.classList.contains('active')) {
          const hd = p.querySelector(':scope > .tab-header'), cards = [...p.querySelectorAll(':scope .card.cx-in')];
          F.push({ t, hd: hd ? getComputedStyle(hd).transform : 'x', hdo: hd ? +getComputedStyle(hd).opacity : 1,
            c: cards.slice(0, 4).map((c) => ({ o: +getComputedStyle(c).opacity, tr: getComputedStyle(c).transform, d: parseFloat(c.style.getPropertyValue('--cx-d')) })) });
        }
        if (t < 1400) requestAnimationFrame(tick); else ok(F);
      };
      requestAnimationFrame(tick);
    }));
    const conCards = r.filter((f) => f.c.length >= 2);
    expect(conCards.length, 'hubo cuadros con la cascada en curso').toBeGreaterThan(0);
    // cabecera: arranca corrida a la izquierda (translateX negativo) y atenuada
    expect(r.some((f) => /matrix\(1, 0, 0, 1, -\d/.test(f.hd) && f.hdo < 1)).toBe(true);
    // tarjetas: delays crecientes y alguna arranca transparente y desplazada hacia abajo
    const d = conCards[0].c.map((c) => c.d);
    for (let i = 1; i < d.length; i++) expect(d[i]).toBeGreaterThan(d[i - 1]);
    expect(Math.max(...d)).toBeLessThanOrEqual(385);
    expect(conCards.some((f) => f.c.some((c) => c.o < 0.5 && c.tr !== 'none'))).toBe(true);
    await page.waitForTimeout(400);
    const fin = await page.evaluate(() => [...document.querySelectorAll('#tab-finanzas .card, #tab-finanzas > .tab-header, #tab-finanzas > .kpi-strip')].filter((c) => !c.classList.contains('sr-armed'))
      .filter((c) => { const s = getComputedStyle(c); return s.opacity !== '1' || s.transform !== 'none'; }).length);
    expect(fin).toBe(0);
    expect(consoleErrors).toEqual([]);
  });

  test('(f) con movimiento reducido no hay cascada ni piezas corridas', async ({ cmPage: page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await irA(page, 'finanzas');
    const r = await page.evaluate(() => ({
      waapi: document.getAnimations().filter((a) => a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest('#tab-finanzas') && a.constructor.name === 'Animation').length,
      css: [...document.querySelectorAll('#tab-finanzas .card')].filter((c) => getComputedStyle(c).animationName !== 'none').length,
    }));
    expect(r).toEqual({ waapi: 0, css: 0 });
  });
});
