// Detalles HUD (E3 campanita, E4 buscador, E12 insignia, D4 botones): lo que faltaba para que la app quede fiel al prototipo aprobado.
// Solo presentación y animación; estado final con expect.poll / toHaveClass, nunca instantes fijos. reduced-motion = sin animación.
'use strict';
const { test, expect } = require('./support/fixtures');

const SHOT = (n) => (process.env.DET_DIR ? { path: process.env.DET_DIR + '/' + n + '.png' } : undefined);
const sinHorizontal = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test.describe('E3 campanita: detalles del prototipo', () => {
  const preparar = async (p) => {
    // La app arrancó con la hora real y puede traer avisos ya pintados (con o sin animación): campanita de cero.
    await p.evaluate(() => { S.foco = undefined; S.revisionSemanal = {}; localStorage.clear(); _prQuitarAvisos(); });
    await p.clock.setFixedTime(new Date(2026, 10, 15, 21, 0));
    await p.evaluate(() => Principios.chequearAvisos());
  };
  const bell = (p) => p.locator('#pr-avisos .pr-bell');

  test('el contador suelta una onda al latir y entra desde arriba; abierta tiene borde de luz; cada aviso recibe su barrido', async ({ cmPage: p, consoleErrors }) => {
    await preparar(p);
    await expect(p.locator('#pr-avisos .pr-bell-n')).toHaveText('2');
    await expect(p.locator('#pr-avisos .pr-bell-n')).toHaveClass(/pr-bell-roll/);
    expect(await p.evaluate(() => getComputedStyle(document.querySelector('#pr-avisos .pr-bell-n'), '::after').animationName)).toBe('pr-bell-onda');
    const cerrada = await bell(p).evaluate((e) => getComputedStyle(e).borderColor);
    await bell(p).click();
    await expect(bell(p)).toHaveAttribute('aria-expanded', 'true');
    const abierta = await bell(p).evaluate((e) => getComputedStyle(e).borderColor);
    expect(abierta).not.toBe(cerrada);   // borde de luz al abrir
    await expect(p.locator('#pr-av-panel')).toHaveClass(/pr-av-abre/);
    expect(await p.evaluate(() => getComputedStyle(document.querySelector('#pr-av-panel .pr-av-item'), '::after').animationName)).toBe('pr-av-barre');
    expect(await p.evaluate(() => getComputedStyle(document.querySelector('#pr-av-panel .pr-av-item')).overflowX)).toBe('visible');   // el barrido no recorta los botones
    await p.screenshot(SHOT('e3-' + (await p.evaluate(() => innerWidth))));
    // al bajar el número (se descartó uno) el contador vuelve a entrar, sin latir
    await p.locator('#pr-av-panel .pr-av-item', { hasText: 'Cerrá el día' }).locator('.pr-btn', { hasText: 'Descartar' }).click();
    await expect(p.locator('#pr-avisos .pr-bell-n')).toHaveText('1');
    await expect(p.locator('#pr-avisos .pr-bell-n')).toHaveClass(/pr-bell-roll/);
    await expect(bell(p)).not.toHaveClass(/pr-bell-late/);
    expect(await sinHorizontal(p)).toBe(true);
    expect(consoleErrors).toEqual([]);
  });

  test('mientras haya avisos el contador late sin parar, aunque se vuelva a dibujar', async ({ cmPage: p }) => {
    await preparar(p);
    await expect(p.locator('#pr-avisos .pr-bell-n')).toHaveText('2');
    await p.evaluate(() => _prAvPintar());
    await expect(bell(p)).not.toHaveClass(/pr-bell-late/);   // la campana ya no se sacude...
    const anim = (sel, pseudo) => p.evaluate(([s, ps]) => { const cs = getComputedStyle(document.querySelector(s), ps); return cs.animationName + '|' + cs.animationIterationCount; }, [sel, pseudo || null]);
    expect(await anim('#pr-avisos .pr-bell-n')).toBe('pr-bell-beat|infinite');   // ...pero el contador sigue latiendo
    expect(await anim('#pr-avisos .pr-bell-n', '::after')).toBe('pr-bell-onda|infinite');
  });

  test('reduced-motion: ni onda, ni número que entra, ni barrido', async ({ cmPage: p }) => {
    await p.emulateMedia({ reducedMotion: 'reduce' });
    await preparar(p);
    await expect(p.locator('#pr-avisos .pr-bell-n')).toHaveText('2');
    await expect(p.locator('#pr-avisos .pr-bell-n')).not.toHaveClass(/pr-bell-roll/);
    await bell(p).click();
    await expect(p.locator('#pr-av-panel')).not.toHaveClass(/pr-av-abre/);
    expect(await p.evaluate(() => getComputedStyle(document.querySelector('#pr-avisos .pr-bell-n'), '::after').animationName)).toBe('none');
  });
});

test.describe('E4 buscador: detalles del prototipo', () => {
  const abrir = async (p) => { await p.keyboard.press('Control+k'); await expect(p.locator('#cmdk-overlay')).toHaveClass(/open/); };
  const hlY = (p) => p.evaluate(() => { const m = new DOMMatrix(getComputedStyle(document.querySelector('.cmdk-hl')).transform); return Math.round(m.m42); });
  const selY = (p) => p.evaluate(() => Math.round(document.querySelector('.cmdk-item.sel').offsetTop));

  test('marca las letras que coinciden, pinta la sección con su color, la barra se desliza con las flechas y el pie cuenta los resultados', async ({ cmPage: p, consoleErrors }) => {
    await abrir(p);
    await p.keyboard.type('fin', { delay: 0 });
    await expect(p.locator('#cmdk-input')).toHaveValue('fin');
    const fila = p.locator('.cmdk-item', { has: p.locator('.ci-lbl', { hasText: /^Ir a Finanzas$/ }) });
    await expect(fila.locator('.ci-lbl mark')).toHaveText('Fin');
    expect(await fila.locator('.ci-lbl').innerText()).toBe('Ir a Finanzas');   // el texto no cambia, solo se marca
    const col = await p.evaluate(() => {
      const probe = document.createElement('i'); probe.style.color = 'var(--c-finanzas)'; document.body.appendChild(probe);
      const sec = getComputedStyle(probe).color; probe.remove();
      const f = [...document.querySelectorAll('.cmdk-item')].find((e) => e.querySelector('.ci-lbl').textContent === 'Ir a Finanzas');
      return { sec, punto: getComputedStyle(f.querySelector('.ci-ic i')).backgroundColor };
    });
    expect(col.punto).toBe(col.sec);   // el punto lleva el color de Finanzas (--c-finanzas)
    // la barra acompaña a la fila elegida (con el color de su sección) y se mueve con las flechas
    await expect.poll(() => hlY(p)).toBe(await selY(p));
    await p.keyboard.press('ArrowDown');
    await expect(p.locator('.cmdk-item.sel')).toHaveAttribute('data-i', '1');
    await expect.poll(() => hlY(p)).toBe(await selY(p));
    await p.keyboard.press('ArrowDown');
    await expect.poll(() => hlY(p)).toBe(await selY(p));
    // pie: cantidad de resultados
    const n = await p.locator('.cmdk-item').count();
    await expect(p.locator('#cmdk-count')).toHaveText(n + (n === 1 ? ' resultado' : ' resultados'));
    await p.screenshot(SHOT('e4-' + (await p.evaluate(() => innerWidth))));
    // Enter sigue ejecutando la fila elegida
    await p.keyboard.press('Enter');
    await expect(p.locator('#cmdk-overlay')).not.toHaveClass(/open/);
    expect(await sinHorizontal(p)).toBe(true);
    expect(consoleErrors).toEqual([]);
  });

  test('sin tildes ni mayúsculas igual se marca; el pedido libre a JARVIS no se parte', async ({ cmPage: p }) => {
    await abrir(p);
    await p.keyboard.type('REVISION', { delay: 0 });
    const fila = p.locator('.cmdk-item', { has: p.locator('.ci-lbl', { hasText: /^Revisión semanal$/ }) });
    await expect(fila.locator('.ci-lbl mark')).toHaveText('Revisión');
    await expect(p.locator('.cmdk-item').first().locator('.ci-lbl mark')).toHaveCount(0);   // «Ejecutar: “REVISION”» queda entero
  });

  test('reduced-motion: la barra salta sin deslizarse', async ({ cmPage: p }) => {
    await p.emulateMedia({ reducedMotion: 'reduce' });
    await abrir(p);
    await p.keyboard.type('fin', { delay: 0 });
    await expect(p.locator('.cmdk-hl')).toHaveCount(1);
    expect(await p.evaluate(() => getComputedStyle(document.querySelector('.cmdk-hl')).transitionDuration)).toBe('0s');
  });
});

test.describe('E12 insignia: detalles del prototipo', () => {
  const desbloquear = (p) => p.evaluate(() => { if (!GM) GM = gmDefault(); GM.config.animaciones = true; _gmNewLogros = [{ name: 'Logro ZZ', rareza: 'raro' }]; gmFlushFeedback(); });

  test('el cartel dice «Logro desbloqueado» y el estallido es de chispas abundantes', async ({ cmPage: p, consoleErrors }) => {
    await p.evaluate(() => { window._maxSp = 0; new MutationObserver(() => { window._maxSp = Math.max(window._maxSp, document.querySelectorAll('.gx-sp').length); }).observe(document.body, { subtree: true, childList: true }); });
    await desbloquear(p);
    await expect(p.locator('.gm-toast-logro .gm-toast-k')).toHaveText('Logro desbloqueado');
    await expect(p.locator('.gm-toast-logro .gm-toast-t')).toHaveText('Logro ZZ');
    await expect(p.locator('.gm-toast-logro.gx-on')).toHaveCount(1, { timeout: 3000 });
    await expect.poll(() => p.evaluate(() => window._maxSp)).toBeGreaterThanOrEqual(20);
    await p.screenshot(SHOT('e12-' + (await p.evaluate(() => innerWidth))));
    expect(consoleErrors).toEqual([]);
  });

  test('en las tarjetas de logros la insignia está apagada si está bloqueado y encendida con el color de su rareza si no', async ({ cmPage: p }) => {
    const r = await p.evaluate(() => {
      if (!GM) GM = gmDefault();
      const box = document.createElement('div'); box.id = 'zz-logros'; box.style.cssText = 'position:fixed;left:10px;top:60px;width:340px;z-index:9999;background:#04090F';
      box.innerHTML = gmRenderLogroCard({ name: 'ZZ on', rareza: 'raro', desc: 'd', desbloqueado: true, progreso: 1, meta: 1 }) + gmRenderLogroCard({ name: 'ZZ off', rareza: 'raro', desc: 'd', desbloqueado: false, progreso: 0, meta: 5 });
      document.body.appendChild(box);
      const st = (i) => { const c = box.querySelectorAll('.gm-logro')[i]; return { stroke: getComputedStyle(c.querySelector('.gx-hx')).stroke, check: getComputedStyle(c.querySelector('.gx-ck')).opacity, nombre: c.querySelector('.gm-logro-name').textContent }; };
      return { on: st(0), off: st(1) };
    });
    expect(r.on.stroke).toBe('rgb(59, 130, 246)');   // GM_RARITY.raro
    expect(r.on.check).toBe('1');
    expect(r.off.stroke).not.toBe(r.on.stroke);
    expect(r.off.check).toBe('0');
    expect([r.on.nombre, r.off.nombre]).toEqual(['ZZ on', 'ZZ off']);
    await p.locator('#zz-logros').screenshot(SHOT('e12-tarjetas-' + (await p.evaluate(() => innerWidth))));
  });
});

test.describe('D4 botones: detalles del prototipo', () => {
  test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });

  const poner = (p) => p.evaluate(() => {
    const d = document.createElement('div'); d.id = 'zz-d4'; d.style.cssText = 'position:fixed;left:20px;top:80px;z-index:9999;padding:18px 14px;display:grid;gap:18px;justify-items:start;background:#04090F';
    d.innerHTML = '<button class="btn btn-ghost" id="zz-g">Ver detalle</button><button class="btn btn-ghost" id="zz-gd" disabled>Apagado</button><button class="pe-del" type="button"><span class="pe-hold-fill"></span><span class="pe-hold-txt">Borrar (mantener apretado)</span></button>';
    document.body.appendChild(d);
  });
  const esq = (p, id) => p.evaluate((i) => { const b = document.getElementById(i), s = getComputedStyle(b, '::before'); return { op: s.opacity, w: parseFloat(s.width), bw: b.getBoundingClientRect().width }; }, id);

  test('el botón secundario dibuja su marco con el color de la sección al pasar el mouse; el deshabilitado no', async ({ cmPage: p, consoleErrors }) => {
    await poner(p);
    expect((await esq(p, 'zz-g')).op).toBe('0');
    await p.hover('#zz-g');
    await expect.poll(async () => { const e = await esq(p, 'zz-g'); return e.op === '1' && Math.abs(e.w - (e.bw - 2 + 8)) < 1; }).toBe(true);
    expect(await p.evaluate(() => getComputedStyle(document.getElementById('zz-g'), '::before').borderTopColor)).not.toBe('rgba(0, 0, 0, 0)');
    await p.screenshot(SHOT('d4-ghost-1280'));
    await p.hover('#zz-gd', { force: true });
    expect((await esq(p, 'zz-gd')).op).toBe('0');
    await p.mouse.move(600, 600);
    await expect.poll(async () => (await esq(p, 'zz-g')).op).toBe('0');
    expect(await sinHorizontal(p)).toBe(true);
    expect(consoleErrors).toEqual([]);
  });

  test('el relleno de «mantener apretado» va en tiras con el color de Salud', async ({ cmPage: p }) => {
    await poner(p);
    const r = await p.evaluate(() => getComputedStyle(document.querySelector('#zz-d4 .pe-hold-fill')).backgroundImage);
    expect(r).toContain('repeating-linear-gradient');
  });

  test('reduced-motion: el marco aparece sin deslizarse', async ({ cmPage: p }) => {
    await p.emulateMedia({ reducedMotion: 'reduce' });
    await poner(p);
    expect(await p.evaluate(() => getComputedStyle(document.getElementById('zz-g'), '::before').transitionDuration)).toBe('0s');
  });
});
