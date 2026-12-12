// Tarjetas «📊 Análisis de …» (jarvis-intel.js), parte 1: marco + cabecera con reloj del mes, «Hábitos del mes» con datos reales,
// clic de un hábito → su calendario, y sin «Variación mensual». Datos INVENTADOS sembrados en memoria; «hoy» fijo = 10/12/2026.
'use strict';
const path = require('path');
const { test, expect } = require('./support/fixtures');

const HOY = '2026-12-10';
const SHOTS = process.env.INTEL_SHOTS || '';   // carpeta de capturas (opcional)

const irA = async (page, tab) => {
  await page.click(`.nav-btn[data-tab="${tab}"]`);
  await expect(page.locator(`#tab-${tab}`)).toHaveClass(/active/);
};

// 'd' hecho · 'p' medio · 'r' descanso · 'x' incumplido · '' sin registro → mapa de días de la app
const EST = { d: 'done', p: 'partial', r: 'rest', x: 'missed' };
const dias = (mes, s) => Object.fromEntries(s.split(',').map((v, i) => [`${mes}-${String(i + 1).padStart(2, '0')}`, EST[v]]).filter(([, v]) => v));
const hab = (id, name, emoji, dic, nov) => ({ id, name, emoji, days: { ...dias('2026-11', nov), ...dias('2026-12', dic) } });

// Vida: Madrugar 7,5× de 9 días (83%) vs 3× de 9 (33%) · Oración 9× de 9 (100%, hoy sin marcar) vs 4× de 10 (40%)
const VIDA = [
  hab('hm', 'Madrugar', '🌅', 'd,d,p,d,x,r,d,d,d,d', 'd,x,x,d,r,x,p,x,p,x'),
  hab('ho', 'Oración', '✝️', 'd,d,d,d,d,d,d,d,d,', 'd,x,d,x,x,d,x,d,x,x'),
];
const FIN = [hab('hf', 'Anotar gastos', '📝', 'd,d,d,x,d,d,d,d,x,d', 'd,x,d,d,x,d,x,d,d,x')];
const SALUD = [hab('hs', 'Hidratación', '💧', 'd,d,d,d,d,p,d,d,d,d', 'd,d,p,d,d,d,x,d,d,d')];
const CONO = [hab('hc', 'Lectura diaria', '📖', 'd,d,x,d,p,x,d,x,d,', 'x,d,x,x,d,x,x,d,x,x')];
const IA_H = [hab('hi', 'Probar un modelo', '🤖', 'd,x,d,d,d,d,d,d,d,d', 'd,d,d,d,d,d,d,d,d,d')];

const sembrar = (page, extra = {}) => page.evaluate(({ hoy, vida, fin, salud, cono, ia }) => {
  window.getActiveDate = () => hoy;
  S.goals = {}; S.streak = { count: 0 }; S.monthlyGoals = {}; S.transactions = []; S.sleepLog = {};
  S.habitTrackers = { vida, finanzas: fin, salud, conocimiento: cono, ia };
  JARVIS_INTEL.renderCard();
}, { hoy: HOY, vida: VIDA, fin: FIN, salud: SALUD, cono: CONO, ia: [], ...extra });

const card = (page, sec) => page.locator(`.intel-card:has(#intel-body-${sec})`);
const tile = (page, sec, nombre) => card(page, sec).locator('button.hb', { hasText: nombre });
const txt = async (loc) => (await loc.innerText()).replace(/\s+/g, ' ').trim();

test.describe('Análisis · marco y cabecera', () => {
  test('las 5 tarjetas llevan el reloj del mes: «Día 10 de 31 · 32% del mes» con 31 LED (9 pasados, hoy, 21 por venir)', async ({ cmPage: page, consoleErrors }) => {
    await sembrar(page, { ia: IA_H });
    for (const sec of ['vida', 'finanzas', 'salud', 'conocimiento', 'ia']) {
      await irA(page, sec);
      const c = card(page, sec);
      await expect(c).toHaveCount(1);
      await expect(c.locator('.card-title')).toContainText('Análisis de');
      const clk = c.locator('.ic-clock');
      await expect(clk, sec).toHaveCount(1);
      expect(await txt(clk), sec).toContain('Día 10 de 31 · 32% del mes');
      await expect(clk.locator('.mled i'), sec).toHaveCount(31);
      await expect(clk.locator('.mled i.p'), sec).toHaveCount(9);
      await expect(clk.locator('.mled i.t'), sec).toHaveCount(1);
      await expect(c.locator('.ic-edge'), sec).toHaveCount(1);   // barrido de luz del borde superior
    }
    expect(consoleErrors).toEqual([]);
  });

  test('un mes de 30 días pinta 30 LED y el % sale de la fecha real (30/11: «Día 30 de 30 · 100%»)', async ({ cmPage: page }) => {
    await sembrar(page);
    await page.evaluate(() => { window.getActiveDate = () => '2026-11-30'; JARVIS_INTEL.renderCard('vida'); });
    const clk = card(page, 'vida').locator('.ic-clock');
    expect(await txt(clk)).toContain('Día 30 de 30 · 100% del mes');
    await expect(clk.locator('.mled i')).toHaveCount(30);
  });

  test('re-renderizar no duplica reloj ni borde; Finanzas conserva su panel sobrio (sin módulo M0x, verde de la sección)', async ({ cmPage: page }) => {
    await sembrar(page);
    await page.evaluate(() => { for (let i = 0; i < 3; i++) JARVIS_INTEL.renderCard(); });
    await irA(page, 'finanzas');
    const c = card(page, 'finanzas');
    await expect(c.locator('.ic-clock')).toHaveCount(1);
    await expect(c.locator('.ic-edge')).toHaveCount(1);
    const f = await c.evaluate(el => ({ mod: getComputedStyle(el, '::before').display, ac: getComputedStyle(el).getPropertyValue('--card-accent').trim().toLowerCase(), r: getComputedStyle(el).borderTopLeftRadius }));
    expect(f).toEqual({ mod: 'none', ac: '#009e6a', r: '4px' });
    await irA(page, 'salud');
    const s = await card(page, 'salud').evaluate(el => ({ mod: getComputedStyle(el, '::before').content, r: getComputedStyle(el).borderTopLeftRadius }));
    expect(s.mod).toMatch(/^"M"/);   // módulo M0x (contador CSS)
    expect(s.r).toBe('6px');
  });

  test('a 390 px: el reloj baja bajo el título, sin desborde horizontal en ninguna tarjeta', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await sembrar(page, { ia: IA_H });
    for (const sec of ['vida', 'finanzas', 'salud', 'conocimiento', 'ia']) {
      await irA(page, sec);
      await page.waitForTimeout(1500);   // que terminen las animaciones de entrada (durante ellas un LED escalado puede asomar unos px)
      const r = await card(page, sec).evaluate(el => {
        const t = el.querySelector('.card-title').getBoundingClientRect(), k = el.querySelector('.ic-clock').getBoundingClientRect(), c = el.getBoundingClientRect();
        const fuera = [...el.querySelectorAll('.intel-body *')].filter(n => n.getBoundingClientRect().right > c.right + 1 && getComputedStyle(n).position !== 'fixed').length;
        return { clockBajoTitulo: k.top >= t.top + 10, anchoOk: el.scrollWidth <= el.clientWidth + 1, fuera };
      });
      expect(r, sec).toEqual({ clockBajoTitulo: true, anchoOk: true, fuera: 0 });
    }
  });
});

test.describe('Análisis · Hábitos del mes', () => {
  test('con datos reales: % del mes, veces, tira LED, fila del mes pasado, chip en pts y promedio', async ({ cmPage: page }) => {
    await sembrar(page);
    await irA(page, 'vida');
    const c = card(page, 'vida');
    await expect(c.locator('.ic-habs h3')).toHaveText('Hábitos del mes');
    await expect(c.locator('button.hb')).toHaveCount(2);

    const m = tile(page, 'vida', 'Madrugar');
    await expect(m.locator('.pc .cu')).toHaveText('83');                       // 7,5 / 9 días (1 descanso no cuenta)
    expect(await txt(m.locator('.hb-x'))).toBe('7,5× · antes 3×');
    expect(await txt(m.locator('.dl .chip'))).toBe('▲ +50 pts');               // 83 − 33: diferencia en puntos
    expect(await txt(m.locator('.dl .vs'))).toBe('mes pasado 33%');
    await expect(m.locator('.strip i')).toHaveCount(31);
    await expect(m.locator('.strip i.d')).toHaveCount(7);
    await expect(m.locator('.strip i.p')).toHaveCount(1);
    await expect(m.locator('.strip i.r')).toHaveCount(1);
    await expect(m.locator('.strip i.x')).toHaveCount(1);
    await expect(m.locator('.strip i.t')).toHaveCount(1);                      // hoy
    await expect(m.locator('.strip i.f')).toHaveCount(21);                     // días por venir (11–31)
    await expect(m.locator('.ghost i')).toHaveCount(10);                       // 1–10 nov
    expect(await txt(m.locator('.ghost em'))).toContain('1–10 nov · 33%');
    await expect(m.locator('.nowl')).toHaveCount(1);

    const o = tile(page, 'vida', 'Oración');                                    // hoy sin marcar: no cuenta
    await expect(o.locator('.pc .cu')).toHaveText('100');
    expect(await txt(o.locator('.hb-x'))).toBe('9× · antes 4×');
    expect(await txt(o.locator('.dl .chip'))).toBe('▲ +60 pts');
    await expect(o.locator('.strip i.t')).toHaveClass(/\bf\b/);                // hoy sin registro = «por venir» con marco

    expect(await txt(c.locator('.ic-habs .bh-r'))).toContain('Promedio 92% ▲ +55 pts');
    expect(await txt(c.locator('.hleg'))).toContain('hecho');
    expect(await txt(c.locator('.hleg'))).toContain('sin hacer');
    const how = c.locator('details.how');
    await expect(how).toHaveCount(1);
    await expect(how.locator('summary')).toHaveText('Cómo se calcula');
    await how.locator('summary').click();
    expect(await txt(how)).toMatch(/Medio hecho cuenta como medio día/);
    expect(await txt(how)).toMatch(/\+25 pts/);
    for (const q of ['.ic-habs .bh', '.ic-habs .v2']) expect(await txt(c.locator(q))).not.toMatch(/% más|más que/);      // nunca «x% más» (la explicación sí nombra el error a evitar)
  });

  test('el % mostrado coincide con la regla de la app (_habitLinkProgress) y el calendario del hábito', async ({ cmPage: page }) => {
    await sembrar(page);
    const reg = await page.evaluate(() => ['hm', 'ho'].map(id => _habitLinkProgress({ section: 'vida', habitId: id, periodId: '2026-12' }, '').val));
    expect(reg).toEqual([83, 100]);
    await irA(page, 'vida');
    await expect(tile(page, 'vida', 'Madrugar').locator('.pc .cu')).toHaveText('83');
    await expect(tile(page, 'vida', 'Oración').locator('.pc .cu')).toHaveText('100');
  });

  test('cada sección usa SUS hábitos; IA sin hábitos no muestra bloque vacío, con hábitos sí', async ({ cmPage: page }) => {
    await sembrar(page);
    const dat = { finanzas: 'Anotar gastos', salud: 'Hidratación', conocimiento: 'Lectura diaria' };
    for (const [sec, n] of Object.entries(dat)) {
      await irA(page, sec);
      await expect(card(page, sec).locator('button.hb'), sec).toHaveCount(1);
      await expect(card(page, sec).locator('button.hb'), sec).toContainText(n);
    }
    await irA(page, 'ia');
    await expect(card(page, 'ia').locator('.ic-habs')).toHaveCount(0);
    await expect(card(page, 'ia').locator('.intel-insights')).toHaveCount(1);   // la tarjeta sigue con sus lecturas
    await page.evaluate(h => { S.habitTrackers.ia = h; JARVIS_INTEL.renderCard('ia'); }, IA_H);
    await expect(card(page, 'ia').locator('button.hb')).toHaveCount(1);
  });

  test('mes sin días contados (día 1, hoy sin marcar): muestra «—» y «sin datos», sin NaN', async ({ cmPage: page }) => {
    await sembrar(page);
    await page.evaluate(() => { window.getActiveDate = () => '2026-12-01'; S.habitTrackers.vida = [{ id: 'hz', name: 'Recién creado', emoji: '🆕', days: {} }]; JARVIS_INTEL.renderCard('vida'); });
    const c = card(page, 'vida');
    const t = tile(page, 'vida', 'Recién creado');
    expect(await txt(t.locator('.pc'))).toContain('—');
    expect(await txt(t.locator('.dl .chip'))).toBe('sin datos');
    expect(await txt(c)).not.toMatch(/NaN|undefined|Infinity/);
  });
});

test.describe('Análisis · tocar un hábito lleva a su calendario', () => {
  test('el clic abre ESE hábito en el calendario del mes actual de su sección, baja hasta la tarjeta y no escribe en S', async ({ cmPage: page }) => {
    await sembrar(page);
    await irA(page, 'vida');
    // estado de partida adverso: otro hábito activo, vista Año y mes anterior
    await page.evaluate(() => { _habitActiveId.vida = 'hm'; _habitView.vida = 'year'; habitCalState.vida.year = 2026; habitCalState.vida.month = 10; renderHabitsCard('vida'); });
    const antes = await page.evaluate(() => JSON.stringify(S));
    const t = tile(page, 'vida', 'Oración');
    expect(await t.evaluate(el => el.tagName)).toBe('BUTTON');

    await t.hover();                                                            // pasar el mouse NO abre nada
    await expect(t.locator('.hb-go')).toHaveText(/VER CALENDARIO/);
    await expect.poll(() => t.locator('.hb-go').evaluate(el => +getComputedStyle(el).opacity)).toBeGreaterThan(0.5);
    expect(await page.evaluate(() => _habitActiveId.vida)).toBe('hm');

    await t.click();
    await expect(page.locator('#habit-cal-vida .study-cal-title')).toHaveText('DICIEMBRE 2026');
    await expect(page.locator('#vida-habits-wrap .habit-tab-btn.active')).toHaveAttribute('data-id', 'ho');
    expect(await page.evaluate(() => _habitView.vida)).toBe('month');
    await expect.poll(() => page.locator('#vida-habits-wrap').evaluate(el => { const r = el.getBoundingClientRect(); return r.top < innerHeight * 0.6 && r.bottom > 0; }), { timeout: 5000 }).toBe(true);
    expect(await page.evaluate(() => JSON.stringify(S))).toBe(antes);           // sin escribir en S
  });

  test('sin hover (teclado): el botón enfocado muestra la pista y Enter lleva al calendario de Finanzas', async ({ cmPage: page }) => {
    await sembrar(page);
    await irA(page, 'finanzas');
    const t = tile(page, 'finanzas', 'Anotar gastos');
    await t.focus();
    await page.keyboard.press('Tab'); await page.keyboard.press('Shift+Tab');
    await expect(t).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#finanzas-habits-wrap .habit-tab-btn.active')).toHaveAttribute('data-id', 'hf');
    await expect(page.locator('#habit-cal-finanzas .study-cal-title')).toHaveText('DICIEMBRE 2026');
  });
});

test.describe('Análisis · sin «Variación mensual»', () => {
  test('ninguna de las 5 tarjetas lo muestra (ni con movimientos, sueño o metas cargados); monthBalanceTrend sigue exportado', async ({ cmPage: page }) => {
    await sembrar(page);
    await page.evaluate(() => {
      S.transactions = [{ id: 'a', type: 'expense', amount: 100, currency: 'ARS', category: 'food', date: '2026-12-02' }, { id: 'b', type: 'expense', amount: 80, currency: 'ARS', category: 'food', date: '2026-11-02' }];
      S.sleepLog = { '2026-12-09': { hours: 7, wellness: { energy: 4 } }, '2026-11-05': { hours: 6, wellness: { energy: 3 } } };
      S.goals = { '2026-12-10': [{ id: 'g1', text: 'x', done: true }] };
      JARVIS_INTEL.renderCard();
    });
    for (const sec of ['vida', 'finanzas', 'salud', 'conocimiento', 'ia']) {
      await expect(card(page, sec), sec).not.toContainText(/Variación mensual/i);
      await expect(card(page, sec).locator('.intel-var, .intel-var-row, .intel-var-h'), sec).toHaveCount(0);
    }
    expect(await page.evaluate(() => typeof JARVIS_INTEL.monthBalanceTrend)).toBe('function');
    expect(await page.evaluate(() => JARVIS_INTEL.monthBalanceTrend().dayN)).toBe(10);
  });
});

test.describe('Análisis · movimiento', () => {
  test('las barras y LED terminan visibles en su estado final y la cuenta del % arranca baja', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await sembrar(page);
    await irA(page, 'vida');
    const c = card(page, 'vida');
    await c.locator('button.hb').last().scrollIntoViewIfNeeded();
    await expect(tile(page, 'vida', 'Madrugar').locator('.pc .cu')).toHaveText('83', { timeout: 5000 });
    await expect.poll(() => c.evaluate(el => {
      const els = [...el.querySelectorAll('.strip i, .ghost i, .bul u, .bul .pv, .mled i, .ic-habs .chip')];
      return els.filter(n => +getComputedStyle(n).opacity < 0.99 && !n.matches('.mled i.t, .strip i.t')).length + els.filter(n => getComputedStyle(n).transform !== 'none' && !/^matrix\(1, 0, 0, 1, 0, 0\)$/.test(getComputedStyle(n).transform)).length;
    }), { timeout: 6000, message: 'todo lo animado queda en su estado final' }).toBe(0);
    // la cuenta arranca baja: se repinta la tarjeta (sin firma) y se muestrea el % mientras corre
    const min = await page.evaluate(async () => {
      document.getElementById('intel-body-vida').removeAttribute('data-sig'); JARVIS_INTEL.renderCard('vida');
      const el = [...document.querySelectorAll('#intel-body-vida button.hb')].find(b => /Madrugar/.test(b.textContent)).querySelector('.cu');
      let m = 999; const t0 = performance.now();
      while (performance.now() - t0 < 700) { m = Math.min(m, +el.textContent); await new Promise(r => requestAnimationFrame(r)); }
      return m;
    });
    expect(min).toBeLessThan(83);
    await expect(tile(page, 'vida', 'Madrugar').locator('.pc .cu')).toHaveText('83', { timeout: 5000 });
    const anim = await c.evaluate(el => ({ strip: getComputedStyle(el.querySelector('.strip i.d')).animationName, edge: getComputedStyle(el.querySelector('.ic-edge'), '::after').animationName }));
    expect(anim.strip).not.toBe('none');
    expect(anim.edge).not.toBe('none');
  });

  test('con prefers-reduced-motion: valores finales de una vez y sin animaciones', async ({ cmPage: page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await sembrar(page);
    await irA(page, 'vida');
    const c = card(page, 'vida');
    await expect(tile(page, 'vida', 'Madrugar').locator('.pc .cu')).toHaveText('83', { timeout: 500 });   // sin cuenta animada
    const r = await c.evaluate(el => ({
      strip: getComputedStyle(el.querySelector('.strip i.d')).animationName,
      bul: getComputedStyle(el.querySelector('.bul u')).animationName,
      edge: getComputedStyle(el.querySelector('.ic-edge'), '::after').animationName,
      mled: getComputedStyle(el.querySelector('.mled i.t')).animationName,
      ghostEm: getComputedStyle(el.querySelector('.ghost em')).opacity,
      nowl: getComputedStyle(el.querySelector('.nowl')).opacity,
    }));
    expect(r).toEqual({ strip: 'none', bul: 'none', edge: 'none', mled: 'none', ghostEm: '1', nowl: '1' });
  });
});

test.describe('Análisis · briefing y JARVIS', () => {
  test('briefing(), insights() y el disparo matinal siguen funcionando con las filas de lectura dentro del marco', async ({ cmPage: page, consoleErrors }) => {
    await sembrar(page);
    const r = await page.evaluate(() => ({
      b: JARVIS_INTEL.briefing(),
      i: JARVIS_INTEL.insights('vida').map(x => x.html.replace(/<[^>]+>/g, '')),
      tipos: ['insights', 'briefing', 'renderCard', 'monthBalanceTrend', '_agendaLine', 'maybeMorningBriefing'].map(k => typeof JARVIS_INTEL[k]),
    }));
    expect(r.b).toContain('Te faltan 1 de 2 hábitos de Vida hoy.');
    expect(r.i).toContain('Te faltan 1 de 2 hábitos de Vida hoy.');
    expect(r.tipos.every(t => t === 'function')).toBe(true);
    await irA(page, 'vida');
    await expect(card(page, 'vida').locator('.intel-insights .intel-row').first()).toBeVisible();   // «Hoy» sigue con sus filas
    await page.evaluate(() => JARVIS_INTEL.maybeMorningBriefing());
    expect(consoleErrors).toEqual([]);
  });
});

// Capturas (solo si INTEL_SHOTS está definida): 5 secciones × 1280/390 + una a mitad de animación.
test.describe('Análisis · capturas', () => {
  test.skip(!SHOTS, 'solo con INTEL_SHOTS');
  for (const w of [1280, 390]) {
    test('capturas a ' + w, async ({ cmPage: page }) => {
      test.setTimeout(90000);
      await page.setViewportSize({ width: w, height: w === 390 ? 844 : 900 });
      await sembrar(page, { ia: IA_H });
      for (const sec of ['vida', 'finanzas', 'salud', 'conocimiento', 'ia']) {
        await irA(page, sec);
        await page.waitForTimeout(2800);
        await card(page, sec).screenshot({ path: path.join(SHOTS, `app-${sec}-${w}.png`) });
      }
      // a mitad de animación: re-render y foto a ~450 ms
      await irA(page, 'vida');
      await page.evaluate(() => { document.getElementById('intel-body-vida').removeAttribute('data-sig'); JARVIS_INTEL.renderCard('vida'); });
      await page.waitForTimeout(380);
      await card(page, 'vida').screenshot({ path: path.join(SHOTS, `anim-vida-${w}.png`) });
      // pista «VER CALENDARIO ›»
      await page.waitForTimeout(2000);
      if (w === 1280) { await tile(page, 'vida', 'Oración').hover(); await page.waitForTimeout(400); await card(page, 'vida').screenshot({ path: path.join(SHOTS, `hover-vida-${w}.png`) }); }
    });
  }
});
