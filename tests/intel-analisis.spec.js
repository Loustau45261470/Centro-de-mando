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

// Muestrea (a cada cuadro, desde ya) el número de un selector y guarda el mínimo en window.__min: así se ve si la cuenta de la 1.ª vez arranca desde abajo.
const minimoDe = (page, sel) => page.evaluate(sel => { window.__min = Infinity; (function f() { const el = document.querySelector(sel); if (el && /^\d+$/.test(el.textContent)) window.__min = Math.min(window.__min, +el.textContent); requestAnimationFrame(f); })(); }, sel);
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

  test('re-renderizar no duplica reloj ni borde; Finanzas conserva su panel sobrio (verde de la sección) y ninguna tarjeta lleva el módulo M0x', async ({ cmPage: page }) => {
    await sembrar(page);
    await page.evaluate(() => { for (let i = 0; i < 3; i++) JARVIS_INTEL.renderCard(); });
    await irA(page, 'finanzas');
    const c = card(page, 'finanzas');
    await expect(c.locator('.ic-clock')).toHaveCount(1);
    await expect(c.locator('.ic-edge')).toHaveCount(1);
    // El índice «M0x» del pie de las tarjetas se quitó de todo el Centro (e49992b): ya no hay contenido en ::before, ni en Finanzas ni en las demás.
    const f = await c.evaluate(el => ({ mod: getComputedStyle(el, '::before').content, ac: getComputedStyle(el).getPropertyValue('--card-accent').trim().toLowerCase(), r: getComputedStyle(el).borderTopLeftRadius }));
    expect(f).toEqual({ mod: 'none', ac: '#009e6a', r: '4px' });
    await irA(page, 'salud');
    const s = await card(page, 'salud').evaluate(el => ({ mod: getComputedStyle(el, '::before').content, r: getComputedStyle(el).borderTopLeftRadius }));
    expect(s.mod).toBe('none');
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
    await expect(card(page, 'ia').locator('.ic-hoy')).toHaveCount(1);          // la tarjeta sigue con su bloque «Hoy» (sin datos: una línea muda)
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
  test('el clic abre ESE hábito en el calendario del mes actual de su sección, baja hasta la tarjeta y no escribe en S', async ({ cmPage: page }, info) => {
    await sembrar(page);
    await irA(page, 'vida');
    // estado de partida adverso: otro hábito activo, vista Año y mes anterior
    await page.evaluate(() => { _habitActiveId.vida = 'hm'; _habitView.vida = 'year'; habitCalState.vida.year = 2026; habitCalState.vida.month = 10; renderHabitsCard('vida'); });
    const antes = await page.evaluate(() => JSON.stringify(S));
    const t = tile(page, 'vida', 'Oración');
    expect(await t.evaluate(el => el.tagName)).toBe('BUTTON');

    // Causa de la falla intermitente (diagnosticada con la posición del mouse y el scroll de #app): #app tiene scroll-behavior:smooth y la tarjeta tarda unos cientos de ms en quedar quieta.
    // t.hover() la espera, la desplaza con un scroll ANIMADO y pone el mouse sintético en el centro mientras todavía se mueve; el scroll sigue, el botón se va de abajo del puntero y,
    // sin un mousemove nuevo, el navegador no recalcula :hover → la pista queda en opacidad 0 (~1 de cada 6). Acá se la trae de golpe a la vista y se mueve el mouse real al centro
    // ACTUAL del botón en cada intento: pasar el mouse por encima sigue siendo lo que muestra la pista.
    await t.evaluate(el => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
    await expect(t.locator('.hb-go')).toHaveText(/Ver calendario/);
    if (info.project.name === 'chromium-desktop') {   // la pista «Ver calendario» aparece con el mouse encima: el celular no tiene hover (ahí se prueba el clic)
      await expect.poll(async () => {
        const b = await t.boundingBox(); if (!b) return -1;
        await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
        return t.locator('.hb-go').evaluate(el => +getComputedStyle(el).opacity);
      }).toBeGreaterThan(0.5);
    }
    expect(await page.evaluate(() => _habitActiveId.vida)).toBe('hm');

    await t.click();
    await expect(page.locator('#habit-cal-vida .study-cal-title')).toHaveText('Diciembre 2026');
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
    await expect(page.locator('#habit-cal-finanzas .study-cal-title')).toHaveText('Diciembre 2026');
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
    await minimoDe(page, '#intel-body-vida button.hb:first-child .pc .cu');   // la 1.ª vez que se ve, el número cuenta desde bajo (se mide el mínimo que mostró)
    await irA(page, 'vida');
    const c = card(page, 'vida');
    await c.locator('button.hb').last().scrollIntoViewIfNeeded();
    await expect(tile(page, 'vida', 'Madrugar').locator('.pc .cu')).toHaveText('83', { timeout: 5000 });
    await expect.poll(() => c.evaluate(el => {
      const els = [...el.querySelectorAll('.strip i, .ghost i, .bul u, .bul .pv, .mled i, .ic-habs .chip')];
      return els.filter(n => +getComputedStyle(n).opacity < 0.99 && !n.matches('.mled i.t, .strip i.t')).length + els.filter(n => getComputedStyle(n).transform !== 'none' && !/^matrix\(1, 0, 0, 1, 0, 0\)$/.test(getComputedStyle(n).transform)).length;
    }), { timeout: 6000, message: 'todo lo animado queda en su estado final' }).toBe(0);
    expect(await page.evaluate(() => window.__min)).toBeLessThan(83);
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
    await expect(card(page, 'vida').locator('.ic-hoy .ins .tile').first()).toBeVisible();   // «Hoy» sigue con sus tiles
    await page.evaluate(() => JARVIS_INTEL.maybeMorningBriefing());
    expect(consoleErrors).toEqual([]);
  });
});


// ════════════════════════════════════════════════════════════════════════════════════════════════════
// AN-2 · bloque «Hoy»: los tiles de la maqueta con datos reales. Todo INVENTADO; «hoy» = jueves 10/12/2026.
// Cada número esperado se calcula ACÁ, desde el mismo fixture, sin llamar a las funciones de la app.
// ════════════════════════════════════════════════════════════════════════════════════════════════════
const D = n => `2026-12-${String(n).padStart(2, '0')}`;
const SEMANA_HASTA = D(13);   // jueves 10 → la semana termina el domingo 13
const fh = v => (Math.round(v * 10) / 10).toString().replace('.', ',');   // 1 decimal, coma
const hmMain = min => { const h = Math.floor(min / 60), m = Math.round(min % 60); return h ? (m ? `${h} h ${String(m).padStart(2, '0')} min` : `${h} h`) : `${m} min`; };
const hm = min => { const h = Math.floor(min / 60), m = Math.round(min % 60); return h ? (m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`) : `${m} min`; };

// Vida
const mkMetas = (n, hechas) => Array.from({ length: n }, (_, i) => ({ id: 'g' + i, text: 'meta ' + i, done: i < hechas }));
const GOALS = { [D(10)]: mkMetas(4, 1), [D(1)]: mkMetas(2, 2), [D(2)]: mkMetas(2, 2), [D(3)]: mkMetas(3, 3), [D(4)]: mkMetas(1, 1), [D(5)]: mkMetas(2, 1), [D(8)]: mkMetas(2, 2), [D(9)]: mkMetas(1, 1) };
const diaCumplido = ds => (GOALS[ds] || []).length > 0 && GOALS[ds].every(g => g.done);
const MG_VIDA = [
  { id: 'm1', text: 'Madrugar al 90', done: false, link: { type: 'habit', section: 'vida', habitId: 'hm', target: 90 } },   // 83% < 90% → atrasada
  { id: 'm2', text: 'Ya hecho', done: true },
  { id: 'm3', text: 'A mano', done: false },                                                                            // sin medir
];
const nodo = (label, dueDate, done, hijos) => ({ id: 'n' + label, label, icon: '📄', open: false, done: !!done, dueDate: dueDate || '', priority: '', children: hijos || [] });
const ARBOL = {
  vida: [nodo('Carpeta', '', false, [nodo('v1', D(8)), nodo('v2', D(10)), nodo('v3', D(12)), nodo('v4', D(20)), nodo('v5'), nodo('v6'), nodo('hecha', D(9), true)])],
  finanzas: [nodo('Carpeta', '', false, [nodo('f1')])],
  salud: [nodo('Carpeta', '', false, [nodo('s1', D(10)), nodo('s2')])],
  conocimiento: [nodo('Carpeta', '', false, [nodo('c1'), nodo('c2', D(11))])],
  ia: [nodo('Carpeta', '', false, [nodo('i1')])],
};
// reparto esperado de las pendientes (hojas sin hacer): vencidas / hoy / resto de la semana / más adelante / sin fecha
const reparto = (arbol) => {
  const r = { venc: 0, hoy: 0, sem: 0, mas: 0, sin: 0 };
  (function rec(ns) { ns.forEach(n => { if (n.children.length) return rec(n.children); if (n.done) return; if (!n.dueDate) r.sin++; else if (n.dueDate < D(10)) r.venc++; else if (n.dueDate === D(10)) r.hoy++; else if (n.dueDate <= SEMANA_HASTA) r.sem++; else r.mas++; }); })(arbol);
  return r;
};
const pendientes = r => r.venc + r.hoy + r.sem + r.mas + r.sin;

// Finanzas: gasto de HOY vs el promedio de los 3 meses anteriores HASTA EL MISMO DÍA (el 10)
const gasto = (id, date, amount) => ({ id, type: 'expense', amount, currency: 'ARS', category: 'food', date });
const TXS = [gasto('a1', '2026-12-02', 70000), gasto('a2', '2026-12-09', 50000), gasto('n1', '2026-11-03', 60000), gasto('n2', '2026-11-20', 90000), gasto('o1', '2026-10-09', 100000), gasto('o2', '2026-10-25', 50000),
  gasto('s1', '2026-09-10', 140000), gasto('s2', '2026-09-28', 10000), gasto('g1', '2026-08-05', 900000)];   // agosto queda fuera (solo los 3 meses previos); lo posterior al día 10 no cuenta
const GASTO_HOY = 70000 + 50000, PROM_ALTURA = (60000 + 100000 + 140000) / 3, DIFF = Math.round((GASTO_HOY - PROM_ALTURA) / PROM_ALTURA * 100);
const MG_FIN = [{ id: 'f1', text: 'Tope de gasto', done: false, link: { type: 'finance', metric: 'gasto_total', target: 400000 } }];   // 120.000 de 400.000 = 30% (mes al 32%) → en camino
const pesos = n => '$ ' + Math.round(n).toLocaleString('es-AR');

// Salud
const ENERGIA = { [D(4)]: 3, [D(5)]: 4, [D(6)]: 3, [D(7)]: 4, [D(8)]: 4, [D(9)]: 3, [D(10)]: 4 };
const SUENO = Object.fromEntries(Object.entries(ENERGIA).map(([d, e]) => [d, { hours: d === D(10) ? 6.5 : 7, wellness: { energy: e } }]));
const MG_SALUD = [{ id: 's1', text: 'Dormir 7 h', done: false, link: { type: 'sleep', metric: 'hours_min', horas: 7, target: 60 } }];
const ENE_PROM = Object.values(ENERGIA).reduce((a, b) => a + b, 0) / 7, ENE_MIN = Math.min(...Object.values(ENERGIA));

// Conocimiento: [fecha, minutos, ¿es de la materia del final?]
const SES = [[D(10), 30, 1], [D(10), 25, 1], [D(10), 25, 1], [D(10), 30, 1], [D(9), 90, 1], [D(7), 120, 1], [D(6), 60, 0], [D(5), 45, 1], [D(4), 50, 1], [D(2), 60, 1], [D(1), 40, 0], ['2026-11-30', 100, 1]];
const minDe = (desde, hasta, soloMateria) => SES.filter(([d, , m]) => d >= desde && d <= hasta && (!soloMateria || m)).reduce((a, [, x]) => a + x, 0);
const BLOQUES = [[D(2), 120], [D(3), 120], [D(4), 120], [D(7), 120], [D(9), 90], [D(10), 90]];   // el de hoy no cuenta: «deberías» llega hasta ayer
const ESP_H = BLOQUES.filter(([d]) => d < D(10)).reduce((a, [, m]) => a + m, 0) / 60, EST_H = minDe(D(1), D(10), true) / 60, SUG_H = 30;
const MG_CONO = [{ id: 'c1', text: '36 h de estudio', done: false, link: { type: 'estudio', target: 36 } }];
const MG_IA = [{ id: 'i1', text: 'Probar 3 modelos', done: true }];

// Siembra el estado rico (en memoria) y devuelve si el render dejó S intacto.
const sembrarHoy = (page, o = {}) => page.evaluate(({ hoy, goals, mgV, mgF, mgS, mgC, mgI, arbol, txs, sueno, ses, bloques, vida, fin, salud, cono, ia }) => {
  window.getActiveDate = () => hoy;
  S.goals = goals; S.streak = { count: 2, lastDate: '2026-12-09' };
  S.monthlyGoals = { vida: { '2026-12': mgV }, finanzas: { '2026-12': mgF }, salud: { '2026-12': mgS }, conocimiento: { '2026-12': mgC }, ia: { '2026-12': mgI } };
  S.transactions = txs; S.sleepLog = sueno;
  S.habitTrackers = { vida, finanzas: fin, salud, conocimiento: cono, ia };
  for (const t of Object.keys(arbol)) { const a = Proyectos.get(t); a.length = 0; arbol[t].forEach(n => a.push(JSON.parse(JSON.stringify(n)))); }
  Correlativas.materiasDelPlan(false);   // estado estable de la carrera (la migración de ensureCarrera ya corrida, como en la app una vez que se mostró Conocimiento)
  // carrera: 3 materias aprobadas con nota; el final se enlaza a la primera materia NO aprobada del 3.er año
  S.lawProgress.years.forEach(y => y.subjects.forEach(s => { s.done = false; delete s.grade; }));
  const todas = S.lawProgress.years.flatMap(y => y.subjects);
  [[0, 8], [1, 9], [2, 7]].forEach(([i, g]) => { todas[i].done = true; todas[i].grade = g; });
  const sid = S.lawProgress.years[2].subjects.find(s => !s.done).id;
  S.pomodoroHistory = ses.map(([date, minutes, esMat], i) => ({ id: 'p' + i, date, minutes, full: true, ts: 1, subjectId: esMat ? sid : 'otra-materia' }));
  S.sgc = { finales: [{ id: 'fa', materia: 'Derecho Civil III', subjectId: sid, fecha: '2026-12-18', tipo: 'Final Escrito', done: false, plan: { horasSemana: 6, dias: [1, 2, 3, 4, 5], hora: '18:00', creado: '2026-12-01', totalHoras: 30 } }] };
  S.dayPlan = {}; bloques.forEach(([d, m], i) => { (S.dayPlan[d] = S.dayPlan[d] || { tasks: [] }).tasks.push({ id: 'b' + i, text: 'Estudiar Derecho Civil III', studyPlan: 'fa', duration: m, done: false }); });
  const antes = JSON.stringify(S);
  JARVIS_INTEL.renderCard();
  return { intacto: antes === JSON.stringify(S), sid, total: todas.length };
}, {
  hoy: HOY, goals: GOALS, mgV: MG_VIDA, mgF: MG_FIN, mgS: MG_SALUD, mgC: MG_CONO, mgI: [], arbol: ARBOL, txs: TXS, sueno: SUENO, ses: SES, bloques: BLOQUES,
  vida: VIDA, fin: FIN, salud: SALUD, cono: CONO, ia: IA_H, ...o,
});

const ORDEN = {
  vida: ['obj', 'metas', 'racha', 'habitos', 'tareas'],
  finanzas: ['obj', 'gasto', 'habitos', 'tareas'],
  salud: ['obj', 'energia', 'anoche', 'habitos', 'tareas'],
  conocimiento: ['obj', 'estudio', 'final', 'carrera', 'habitos'],
  ia: ['habitos', 'tareas'],
};
const LBL = { obj: 'Objetivos del mes', metas: 'Metas de hoy', racha: 'Racha', habitos: 'Hábitos de hoy', tareas: 'Tareas pendientes', gasto: 'Gasto del mes', energia: 'Energía', anoche: 'Anoche', estudio: 'Estudio hoy', final: 'Próximo final', carrera: 'Carrera' };
const tl = (page, sec, k) => card(page, sec).locator(`.ic-hoy .ins > .tile[data-k="${k}"]`);
const kinds = (page, sec) => card(page, sec).locator('.ic-hoy .ins > .tile').evaluateAll(els => els.map(e => e.dataset.k));
// el número grande cuenta de 0 al valor al entrar la tarjeta: se espera a que deje de cambiar
const estable = async (loc) => { let prev = null, igual = 0; for (let i = 0; i < 60; i++) { const t = await txt(loc); if (t === prev) { if (++igual >= 4) return t; } else igual = 0; prev = t; await loc.page().waitForTimeout(80); } return prev; };
const main = async (t) => ({ n: await estable(t.locator('.t-main b')), u: await txt(t.locator('.t-main > span')) });

test.describe('Análisis · «Hoy»: qué tiles aparecen y en qué orden', () => {
  test('cada sección muestra SUS tiles en el orden de la maqueta; Conocimiento no lleva «Tareas pendientes» aunque tenga tareas', async ({ cmPage: page, consoleErrors }) => {
    await sembrarHoy(page);
    expect(pendientes(reparto(ARBOL.conocimiento))).toBeGreaterThan(0);   // el fixture SÍ tiene tareas en Conocimiento
    for (const sec of Object.keys(ORDEN)) {
      await irA(page, sec);
      expect(await kinds(page, sec), sec).toEqual(ORDEN[sec]);
      for (const k of ORDEN[sec]) expect(await tl(page, sec, k).locator('.t-lbl').textContent(), sec + '/' + k).toBe(LBL[k]);
      await expect(card(page, sec).locator('.ic-hoy h3'), sec).toHaveText('Hoy');
      expect(await txt(card(page, sec)), sec).not.toMatch(/NaN|undefined|Infinity|\[object/);
    }
    await expect(tl(page, 'conocimiento', 'tareas')).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
  });

  test('IA: «Objetivos del mes» solo si IA tiene metas del mes; con metas va primero', async ({ cmPage: page }) => {
    await sembrarHoy(page);
    await irA(page, 'ia');
    expect(await kinds(page, 'ia')).toEqual(['habitos', 'tareas']);
    await page.evaluate(m => { S.monthlyGoals.ia['2026-12'] = m; JARVIS_INTEL.renderCard('ia'); }, MG_IA);
    expect(await kinds(page, 'ia')).toEqual(['obj', 'habitos', 'tareas']);
    const o = tl(page, 'ia', 'obj');
    expect(await main(o)).toEqual({ n: '1', u: '/1 cumplidos' });
    expect(await txt(o.locator('.chip'))).toBe('✓ Cumplido');
  });

  test('el render no escribe en S (antes y después son idénticos) y los bloques «Hoy» y «Hábitos del mes» conviven', async ({ cmPage: page }) => {
    const r = await sembrarHoy(page);
    expect(r.intacto).toBe(true);
    await irA(page, 'vida');
    await expect(card(page, 'vida').locator('.ic-hoy')).toHaveCount(1);
    await expect(card(page, 'vida').locator('.ic-habs')).toHaveCount(1);
    await expect(card(page, 'vida').locator('button.hb')).toHaveCount(2);
    const antes = await page.evaluate(() => JSON.stringify(S));
    await page.evaluate(() => { ['vida', 'finanzas', 'salud', 'conocimiento', 'ia'].forEach(s => document.getElementById('intel-body-' + s).removeAttribute('data-sig')); JARVIS_INTEL.renderCard(); });
    expect(await page.evaluate(() => JSON.stringify(S))).toBe(antes);
  });
});

test.describe('Análisis · «Hoy»: los números salen de los datos', () => {
  test('Vida: objetivos (ritmo del mes), metas de hoy, racha con sus 13 LED, hábitos de hoy y tareas por fecha', async ({ cmPage: page }) => {
    await sembrarHoy(page);
    await irA(page, 'vida');

    const o = tl(page, 'vida', 'obj');                                  // 1 hecha de 3 · 1 atrasada (Madrugar 83% < 90%) · 1 sin medir
    const hechas = MG_VIDA.filter(g => g.done).length, sinMedir = MG_VIDA.filter(g => !g.done && !g.link).length;
    expect(await main(o)).toEqual({ n: String(hechas), u: `/${MG_VIDA.length} cumplidos` });
    expect(await txt(o.locator('.chip'))).toBe('! Atrasado');
    expect(await txt(o.locator('.t-sub'))).toBe(`1 atrasada · ${sinMedir} sin medir`);
    await expect(o.locator('.pace .pr')).toHaveCount(2);                // la meta «a mano» sin medir no inventa una barra
    expect(await txt(o.locator('.pace-k'))).toContain('dónde deberías ir (32%)');   // 10/31 del mes: el mismo 32% del reloj
    await expect(o.locator('.pace .pr u.lag')).toHaveCount(1);          // la atrasada va rayada
    expect(await o.locator('.pace .pr u').first().evaluate(e => e.style.width)).toBe('83%');

    const m = tl(page, 'vida', 'metas');                                 // 1 de 4
    const hoyMetas = GOALS[D(10)];
    expect(await main(m)).toEqual({ n: String(hoyMetas.filter(g => g.done).length), u: `/${hoyMetas.length} hechas` });
    expect(await txt(m.locator('.k-prev'))).toBe(`${Math.round(1 / 4 * 100)}% del día`);
    expect(await txt(m.locator('.t-sub'))).toBe(`Quedan ${hoyMetas.filter(g => !g.done).length} para hoy`);
    await expect(m.locator('svg circle.fg')).toHaveCount(1);

    const r = tl(page, 'vida', 'racha');                                 // racha 2 (8 y 9) · mejor del mes 4 (1 al 4)
    const dias13 = Array.from({ length: 13 }, (_, i) => new Date(Date.UTC(2026, 11, 10 - 12 + i)).toISOString().slice(0, 10));
    const prendidos = dias13.slice(0, 12).filter(diaCumplido).length;
    let mejor = 0, cur = 0; for (let d = 1; d <= 10; d++) { cur = diaCumplido(D(d)) ? cur + 1 : 0; mejor = Math.max(mejor, cur); }
    expect(await main(r)).toEqual({ n: '2', u: 'días seguidos' });
    await expect(r.locator('.leds i')).toHaveCount(13);
    await expect(r.locator('.leds i.on')).toHaveCount(prendidos);
    await expect(r.locator('.leds i.now')).toHaveCount(1);
    expect(await txt(r.locator('.t-sub'))).toBe(`Mejor del mes: ${mejor} días`);
    expect(mejor).toBe(4);

    const h = tl(page, 'vida', 'habitos');                               // Madrugar hecho · Oración sin marcar
    expect(await main(h)).toEqual({ n: '1', u: '/2 marcados' });
    await expect(h.locator('.pips i')).toHaveCount(2);
    await expect(h.locator('.pips i.off')).toHaveCount(1);
    expect(await txt(h.locator('.t-sub'))).toBe('Falta: Oración');
    await expect(h.locator('.chip')).toHaveCount(0);

    const t = tl(page, 'vida', 'tareas');
    const rp = reparto(ARBOL.vida);
    expect(await main(t)).toEqual({ n: String(pendientes(rp)), u: 'en Vida' });
    const k = await txt(t.locator('.stk-k'));
    expect(k).toContain(`${rp.venc} vencida`); expect(k).toContain(`${rp.hoy} hoy`); expect(k).toContain(`${rp.sem} esta semana`); expect(k).toContain(`${rp.mas} más adelante`); expect(k).toContain(`${rp.sin} sin fecha`);
    await expect(t.locator('.stk i')).toHaveCount(5);
    expect(await t.locator('.stk i').evaluateAll(els => els.map(e => Number(e.style.flexGrow || String(e.style.flex).split(' ')[0])))).toEqual([rp.venc, rp.hoy, rp.sem, rp.mas, rp.sin]);
  });

  test('Finanzas: gasto de hoy contra el promedio de los 3 meses previos AL MISMO DÍA, chip en %, hábitos y tareas', async ({ cmPage: page }) => {
    await sembrarHoy(page);
    await irA(page, 'finanzas');
    const o = tl(page, 'finanzas', 'obj');
    expect(await main(o)).toEqual({ n: '0', u: '/1 cumplidos' });
    expect(await txt(o.locator('.chip'))).toBe('✓ En camino');
    const g = tl(page, 'finanzas', 'gasto');
    expect(await estable(g.locator('.t-main b'))).toBe(pesos(GASTO_HOY));
    expect(await txt(g.locator('.chip'))).toBe(`▲ ${DIFF}% arriba`);
    expect(DIFF).toBe(20);
    expect(await txt(g.locator('.t-sub'))).toBe(`Tu promedio a esta altura: ${pesos(PROM_ALTURA)}`);
    await expect(g.locator('.gauge u.hot')).toHaveCount(1);              // gastaste más que tu promedio → rayado
    await expect(g.locator('.gauge s')).toHaveCount(1);
    expect(await txt(g.locator('.gauge-k'))).toContain('promedio');
    const h = tl(page, 'finanzas', 'habitos');
    expect(await main(h)).toEqual({ n: '1', u: '/1 marcados' });
    expect(await txt(h.locator('.chip'))).toBe('✓ Al día');
    expect(await txt(h.locator('.t-sub'))).toBe('No falta ninguno');
    const rp = reparto(ARBOL.finanzas);
    expect(await main(tl(page, 'finanzas', 'tareas'))).toEqual({ n: String(pendientes(rp)), u: 'en Finanzas' });
    // gastar menos que el promedio: chip hacia abajo
    await page.evaluate(() => { S.transactions = S.transactions.filter(t => t.id !== 'a2'); JARVIS_INTEL.renderCard('finanzas'); });
    expect(await txt(g.locator('.chip'))).toBe(`▼ ${Math.round((PROM_ALTURA - 70000) / PROM_ALTURA * 100)}% abajo`);
    await expect(g.locator('.gauge u.hot')).toHaveCount(0);
  });

  test('Salud: energía de los últimos 7 días, anoche contra tu meta de sueño, hábitos y tareas', async ({ cmPage: page }) => {
    await sembrarHoy(page);
    await irA(page, 'salud');
    const e = tl(page, 'salud', 'energia');
    expect(await main(e)).toEqual({ n: fh(ENE_PROM), u: '/5 · últimos 7 días' });
    await expect(e.locator('.vbars i')).toHaveCount(7);
    expect(await txt(e.locator('.t-sub'))).toBe(`Más baja: ${ENE_MIN}/5`);
    expect(await e.locator('.vbars i').evaluateAll(els => els.map(x => x.style.height))).toEqual(Object.values(ENERGIA).map(v => `${v / 5 * 100}%`));
    const a = tl(page, 'salud', 'anoche');
    expect(await estable(a.locator('.t-main b'))).toBe('6,5 h');
    expect(await txt(a.locator('.t-main > span'))).toBe('de sueño');
    expect(await txt(a.locator('.t-sub'))).toBe('Tu meta: 7 h');           // la meta sale del objetivo del mes «dormir 7 h»
    await expect(a.locator('.gauge u.hot')).toHaveCount(1);                 // 6,5 < 7
    const o = tl(page, 'salud', 'obj');
    expect(await main(o)).toEqual({ n: '0', u: '/1 cumplidos' });
    const h = tl(page, 'salud', 'habitos');
    expect(await txt(h.locator('.chip'))).toBe('✓ Al día');
    const rp = reparto(ARBOL.salud);
    expect(await main(tl(page, 'salud', 'tareas'))).toEqual({ n: String(pendientes(rp)), u: 'en Salud' });
    expect(await txt(tl(page, 'salud', 'tareas').locator('.stk-k'))).toContain(`${rp.sin} sin fecha`);
    // sin meta de sueño cargada: no inventa «Tu meta», dice «Referencia»
    await page.evaluate(() => { S.monthlyGoals.salud['2026-12'] = []; JARVIS_INTEL.renderCard('salud'); });
    expect(await txt(a.locator('.t-sub'))).toBe('Referencia: 7 h');
  });

  test('Conocimiento: estudio de hoy y de la semana, próximo final contra su plan, carrera y hábitos de hoy', async ({ cmPage: page }) => {
    const info = await sembrarHoy(page);
    await irA(page, 'conocimiento');
    const o = tl(page, 'conocimiento', 'obj');
    expect(await main(o)).toEqual({ n: '0', u: '/1 cumplidos' });
    expect(await txt(o.locator('.chip'))).toBe('✓ En camino');

    const e = tl(page, 'conocimiento', 'estudio');
    const hoyMin = minDe(D(10), D(10)), sesHoy = SES.filter(([d]) => d === D(10)).length;
    expect(await main(e)).toEqual({ n: hmMain(hoyMin), u: `· ${sesHoy} sesiones` });
    expect(await txt(e.locator('.t-sub'))).toBe(`7 días: ${hm(minDe(D(4), D(10)))} · mes: ${hm(minDe(D(1), D(10)))}`);
    await expect(e.locator('.vbars i')).toHaveCount(7);
    await expect(e.locator('.vbars i.now')).toHaveCount(1);
    await expect(e.locator('.vbars i.zero')).toHaveCount(1);                // el 8 no estudió
    const L = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
    const letras = Array.from({ length: 6 }, (_, i) => L[new Date(Date.UTC(2026, 11, 4 + i)).getUTCDay()]);
    expect(await txt(e.locator('.vb-k'))).toBe(letras.join(' ') + ' hoy');

    const f = tl(page, 'conocimiento', 'final');
    const atraso = ESP_H - EST_H;
    expect(await main(f)).toEqual({ n: '8', u: 'días · Derecho Civil III' });
    expect(await txt(f.locator('.chip'))).toBe(`▼ ${fh(atraso)} h atrás`);
    expect(await txt(f.locator('.t-sub'))).toBe(`Vie 18/12 · ${fh(EST_H)} de ${SUG_H} h del plan`);
    await expect(f.locator('.segs i')).toHaveCount(20);
    await expect(f.locator('.segs i.on')).toHaveCount(Math.round(EST_H / SUG_H * 20) - 1);
    await expect(f.locator('.segs i.hd')).toHaveCount(1);
    expect(parseFloat(await f.locator('.segs s').evaluate(e => e.style.left))).toBeCloseTo(ESP_H / SUG_H * 100, 2);
    expect(await txt(f.locator('.segs-k'))).toContain(`deberías: ${fh(ESP_H)} h`);

    const c = tl(page, 'conocimiento', 'carrera');
    expect(await main(c)).toEqual({ n: '3', u: `/${info.total} aprobadas` });
    expect(await txt(c.locator('.k-prev'))).toBe(`${Math.round(3 / info.total * 100)}% de la carrera`);
    expect(await txt(c.locator('.t-sub'))).toBe(`Promedio: ${((8 + 9 + 7) / 3).toFixed(2).replace('.', ',')} · faltan ${info.total - 3}`);

    const h = tl(page, 'conocimiento', 'habitos');
    expect(await main(h)).toEqual({ n: '0', u: '/1 marcados' });
    expect(await txt(h.locator('.t-sub'))).toBe('Falta: Lectura diaria');
  });

  test('Conocimiento: un final sin plan de estudio muestra los días y no inventa horas; sin final, el tile no aparece', async ({ cmPage: page }) => {
    await sembrarHoy(page);
    await irA(page, 'conocimiento');
    await page.evaluate(() => { delete S.sgc.finales[0].plan; JARVIS_INTEL.renderCard('conocimiento'); });
    const f = tl(page, 'conocimiento', 'final');
    expect(await main(f)).toEqual({ n: '8', u: 'días · Derecho Civil III' });
    expect(await txt(f.locator('.t-sub'))).toBe('Vie 18/12 · sin plan de estudio');
    await expect(f.locator('.segs')).toHaveCount(0);
    await expect(f.locator('.chip')).toHaveCount(0);
    await page.evaluate(() => { S.sgc.finales = []; JARVIS_INTEL.renderCard('conocimiento'); });
    expect(await kinds(page, 'conocimiento')).toEqual(['obj', 'estudio', 'carrera', 'habitos']);
    await page.evaluate(() => { S.sgc.finales = [{ id: 'fb', materia: 'Derecho Civil III', fecha: '2026-12-10', tipo: 'Final Oral', done: false }]; JARVIS_INTEL.renderCard('conocimiento'); });
    expect(await main(tl(page, 'conocimiento', 'final'))).toEqual({ n: 'Hoy', u: '· Derecho Civil III' });
  });
});

test.describe('Análisis · «Hoy»: estados vacíos', () => {
  const VACIO = { goals: {}, mgV: [], mgF: [], mgS: [], mgC: [], mgI: [], arbol: { vida: [], finanzas: [], salud: [], conocimiento: [], ia: [] }, txs: [], sueno: {}, ses: [], bloques: [], vida: [], fin: [], salud: [], cono: [], ia: [] };
  const sembrarVacio = async (page) => {
    await sembrarHoy(page, VACIO);
    await page.evaluate(() => { S.streak = { count: 0 }; S.sgc.finales = []; S.lawProgress = { years: [] }; JARVIS_INTEL.renderCard(); });
  };

  test('una sección sin datos no dibuja tiles ni ceros: una línea muda «Sin lecturas para hoy»', async ({ cmPage: page, consoleErrors }) => {
    await sembrarVacio(page);
    for (const sec of Object.keys(ORDEN)) {
      await irA(page, sec);
      const c = card(page, sec);
      await expect(c.locator('.ic-hoy .ins > .tile'), sec).toHaveCount(0);
      expect(await txt(c.locator('.ic-hoy')), sec).toContain('Sin lecturas para hoy');
      expect(await txt(c), sec).not.toMatch(/NaN|undefined|Infinity/);
    }
    expect(consoleErrors).toEqual([]);
  });

  test('cada tile se oculta por su cuenta: sin sueño no hay «Anoche» (sí «Energía»), sin meses previos no hay «Gasto», sin metas no hay «Objetivos»', async ({ cmPage: page }) => {
    await sembrarVacio(page);
    await page.evaluate(() => { S.sleepLog = { '2026-12-09': { wellness: { energy: 4 } } }; S.transactions = [{ id: 'x', type: 'expense', amount: 5000, currency: 'ARS', category: 'food', date: '2026-12-03' }]; JARVIS_INTEL.renderCard(); });
    await irA(page, 'salud');
    expect(await kinds(page, 'salud')).toEqual(['energia']);
    expect(await main(tl(page, 'salud', 'energia'))).toEqual({ n: '4', u: '/5 · 1 de los últimos 7 días' });
    await irA(page, 'finanzas');
    expect(await kinds(page, 'finanzas')).toEqual([]);                   // hay gasto este mes pero ningún mes previo con qué compararlo
    await page.evaluate(() => { S.transactions.push({ id: 'y', type: 'expense', amount: 8000, currency: 'ARS', category: 'food', date: '2026-11-02' }); JARVIS_INTEL.renderCard('finanzas'); });
    expect(await kinds(page, 'finanzas')).toEqual(['gasto']);
    await irA(page, 'vida');
    expect(await kinds(page, 'vida')).toEqual([]);                        // racha 0, sin metas, sin hábitos, sin tareas
    await page.evaluate(() => { S.goals = { '2026-12-10': [{ id: 'q', text: 'x', done: false }] }; JARVIS_INTEL.renderCard('vida'); });
    expect(await kinds(page, 'vida')).toEqual(['metas']);
    expect(await main(tl(page, 'vida', 'metas'))).toEqual({ n: '0', u: '/1 hechas' });
  });

  test('una racha vieja (último día cumplido anteayer o antes) ya no es racha: el tile se oculta', async ({ cmPage: page }) => {
    await sembrarHoy(page);
    await page.evaluate(() => { S.streak = { count: 5, lastDate: '2026-12-07' }; JARVIS_INTEL.renderCard('vida'); });
    await irA(page, 'vida');
    expect(await kinds(page, 'vida')).toEqual(['obj', 'metas', 'habitos', 'tareas']);
  });
});

test.describe('Análisis · «Hoy»: pantallas y movimiento', () => {
  test('a 1280 px los 5 tiles de Vida van en una sola fila, sin desborde', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await sembrarHoy(page);
    await irA(page, 'vida');
    await page.waitForTimeout(1200);
    const tops = await card(page, 'vida').locator('.ic-hoy .ins > .tile').evaluateAll(els => els.map(e => Math.round(e.getBoundingClientRect().top)));
    expect(tops).toHaveLength(5);
    expect(new Set(tops).size).toBe(1);
    expect(await card(page, 'vida').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  });

  test('a 390 px: «Objetivos» a lo ancho, el resto de a pares, sin scroll horizontal en ninguna tarjeta', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await sembrarHoy(page);
    for (const sec of Object.keys(ORDEN)) {
      await irA(page, sec);
      await page.waitForTimeout(1600);
      const r = await card(page, sec).evaluate(el => {
        const c = el.getBoundingClientRect(), ts = [...el.querySelectorAll('.ic-hoy .ins > .tile')].map(t => t.getBoundingClientRect());
        const fuera = [...el.querySelectorAll('.ic-hoy *')].filter(n => n.getBoundingClientRect().right > c.right + 1 && getComputedStyle(n).position !== 'fixed').length;
        return { ancho: el.scrollWidth <= el.clientWidth + 1, doc: document.documentElement.scrollWidth <= innerWidth + 1, fuera, w: ts.map(t => Math.round(t.width)), top: ts.map(t => Math.round(t.top)) };
      });
      expect(r.ancho, sec).toBe(true); expect(r.doc, sec).toBe(true); expect(r.fuera, sec).toBe(0);
      if (r.w.length >= 3) {
        expect(r.w[0], sec).toBeGreaterThan(r.w[1] * 1.8);               // el primero ocupa las dos columnas
        expect(r.top[1], sec).toBe(r.top[2]);                             // y desde el segundo, de a pares
      }
    }
  });

  test('con movimiento: las barras, anillos y LED entran animados y terminan en su estado final; los números cuentan desde bajo', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await sembrarHoy(page);
    await minimoDe(page, '#intel-body-vida .ins > .tile[data-k="tareas"] .t-main .cu');
    await irA(page, 'vida');
    const c = card(page, 'vida');
    const anim = await c.evaluate(el => ['.pace u', 'svg circle.fg', '.leds i.on', '.pips i', '.stk i'].map(q => getComputedStyle(el.querySelector('.ic-hoy ' + q)).animationName));
    anim.forEach(a => expect(a).not.toBe('none'));
    await expect.poll(() => c.evaluate(el => {
      const els = [...el.querySelectorAll('.ic-hoy .pace u, .ic-hoy .leds i, .ic-hoy .pips i, .ic-hoy .stk i, .ic-hoy svg circle.fg, .ic-hoy .chip')];
      return els.filter(n => !n.matches('.leds i.now') && +getComputedStyle(n).opacity < 0.99).length + els.filter(n => !(n instanceof SVGElement) && /^matrix\(0, 0, 0, 1|^matrix\(1, 0, 0, 0|scale\(0/.test(getComputedStyle(n).transform)).length;
    }), { timeout: 6000, message: 'todo lo animado queda en su estado final' }).toBe(0);
    // la cuenta (1.ª vez): el número de «Tareas pendientes» pasó por un valor más bajo que el final
    expect(await page.evaluate(() => window.__min)).toBeLessThan(pendientes(reparto(ARBOL.vida)));
    await expect(tl(page, 'vida', 'tareas').locator('.t-main .cu')).toHaveText(String(pendientes(reparto(ARBOL.vida))), { timeout: 5000 });
  });

  test('sin IntersectionObserver el valor final YA está en la marca (nada queda en 0)', async ({ cmPage: page }) => {
    await page.evaluate(() => { window.IntersectionObserver = undefined; });
    await sembrarHoy(page);
    await irA(page, 'vida');
    await page.waitForTimeout(1500);
    expect(await main(tl(page, 'vida', 'metas'))).toEqual({ n: '1', u: '/4 hechas' });
    expect(await main(tl(page, 'vida', 'tareas'))).toEqual({ n: String(pendientes(reparto(ARBOL.vida))), u: 'en Vida' });
  });

  test('con prefers-reduced-motion: valores finales de una vez y ninguna animación en los tiles', async ({ cmPage: page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await sembrarHoy(page);
    const secs = { vida: ['.pace u', 'svg circle.fg', 'svg circle.sp', '.leds i.on', '.leds i.now', '.pips i', '.stk i'], finanzas: ['.gauge u'], salud: ['.vbars i', '.gauge u'], conocimiento: ['.vbars i.now', '.segs i.on', '.segs i.hd'] };
    for (const [sec, qs] of Object.entries(secs)) {
      await irA(page, sec);
      const r = await card(page, sec).evaluate((el, qs) => qs.map(q => { const n = el.querySelector('.ic-hoy ' + q); return n ? getComputedStyle(n).animationName : 'FALTA ' + q; }), qs);
      expect(r, sec).toEqual(qs.map(() => 'none'));
      const t = await card(page, sec).evaluate(el => [...el.querySelectorAll('.ic-hoy .tile')].map(n => [getComputedStyle(n, '::before').animationName, getComputedStyle(n, '::after').animationName]).flat());
      expect(t.every(a => a === 'none'), sec).toBe(true);
    }
    await irA(page, 'vida');
    expect(await main(tl(page, 'vida', 'tareas'))).toEqual({ n: String(pendientes(reparto(ARBOL.vida))), u: 'en Vida' });   // sin cuenta animada: ya está
    await irA(page, 'conocimiento');
    expect(await main(tl(page, 'conocimiento', 'estudio'))).toEqual({ n: hmMain(minDe(D(10), D(10))), u: '· 4 sesiones' });
  });

  test('Finanzas conserva su panel sobrio: los tiles de «Hoy» usan el radio de Finanzas; el resto, el de las demás', async ({ cmPage: page }) => {
    await sembrarHoy(page);
    await irA(page, 'finanzas');
    expect(await tl(page, 'finanzas', 'gasto').evaluate(el => getComputedStyle(el).borderTopLeftRadius)).toBe('4px');
    await irA(page, 'vida');
    expect(await tl(page, 'vida', 'obj').evaluate(el => getComputedStyle(el).borderTopLeftRadius)).toBe('8px');
  });
});

// ════════════════════════════════════════════════════════════════════════════════════════════════════
// AN-FIX · hallazgos del verificador. Todo INVENTADO; cada esperado se calcula ACÁ, sin llamar a la app.
// ════════════════════════════════════════════════════════════════════════════════════════════════════
const f2 = n => `2026-02-${String(n).padStart(2, '0')}`;
const hoyEn = (page, hoy, vida) => page.evaluate(({ hoy, vida }) => { window.getActiveDate = () => hoy; S.habitTrackers.vida = vida; JARVIS_INTEL.renderCard('vida'); }, { hoy, vida });

test.describe('Análisis · un hábito nuevo no tiene «mes pasado»', () => {
  // hoy = 14/2/2026. El hábito «nuevo» empezó el 8/2: sin registros antes, en ningún mes.
  const NUEVO = { id: 'hn', name: 'Hábito nuevo', emoji: '🆕', days: Object.fromEntries(Array.from({ length: 7 }, (_, i) => [f2(8 + i), 'done'])) };
  // el veterano tiene enero (1–14: 7 hechos + 1 medio, 1 descanso → 13 días contados) y febrero 1–13 (11 de 13; hoy sin marcar no cuenta)
  const VET = { id: 'hv', name: 'Veterano', emoji: '🏅', days: { ...dias('2026-01', 'd,d,x,x,d,p,r,x,d,d,x,d,x,d'), ...dias('2026-02', 'd,d,d,x,d,d,d,d,x,d,d,d,d') } };
  const VET_CUR = Math.round(11 / 13 * 100), VET_PREV = Math.round(7.5 / 13 * 100);

  test('sin datos del mes pasado: «mes pasado —», chip «sin datos», fila fina sin celdas inventadas y fuera del promedio', async ({ cmPage: page }) => {
    await sembrar(page);
    await irA(page, 'vida');
    await hoyEn(page, f2(14), [NUEVO, VET]);
    const n = tile(page, 'vida', 'Hábito nuevo'), v = tile(page, 'vida', 'Veterano');
    // el nuevo: 7 de 7 días desde que empezó (no 7 de 14 contando días anteriores a existir)
    await expect(n.locator('.pc .cu')).toHaveText('100');
    expect(await txt(n.locator('.hb-x'))).toBe('7× · antes —');
    expect(await txt(n.locator('.dl .chip'))).toBe('sin datos');
    expect(await txt(n.locator('.dl .vs'))).toBe('mes pasado —');
    expect(await txt(n.locator('.ghost em'))).toContain('sin datos');
    await expect(n.locator('.ghost i')).toHaveCount(14);
    await expect(n.locator('.ghost i.x')).toHaveCount(0);               // ningún «sin hacer» inventado antes de empezar
    await expect(n.locator('.ghost i.d, .ghost i.p')).toHaveCount(0);
    await expect(n.locator('.ghost i.r')).toHaveCount(14);              // ALTA-1: todo el mes pasado es anterior al hábito → se pinta como descanso
    await expect(n.locator('.strip i.x')).toHaveCount(0);               // tampoco en el mes en curso, antes del 8
    await expect(n.locator('.strip i.r')).toHaveCount(7);               // 1–7 feb: antes de empezar = descanso (ALTA-1)
    await expect(n.locator('.strip i.d')).toHaveCount(7);               // 8–14 feb
    await expect(n.locator('.bul s')).toHaveCount(0);                   // sin marca de «mes pasado»
    expect(await n.getAttribute('aria-label')).toContain('mes pasado sin datos');
    // el veterano sigue con su cuenta de siempre
    await expect(v.locator('.pc .cu')).toHaveText(String(VET_CUR));
    expect(await txt(v.locator('.dl .chip'))).toBe(`▲ +${VET_CUR - VET_PREV} pts`);
    expect(await txt(v.locator('.dl .vs'))).toBe(`mes pasado ${VET_PREV}%`);
    // promedio del mes pasado: SOLO el veterano (el nuevo no entra, ni como 0)
    const avgC = Math.round((100 + VET_CUR) / 2);
    expect(await txt(card(page, 'vida').locator('.ic-habs .bh-r'))).toContain(`Promedio ${avgC}% ▲ +${avgC - VET_PREV} pts`);
    // ningún hábito con datos del mes pasado → el chip del promedio es «sin datos»
    await hoyEn(page, f2(14), [NUEVO]);
    expect(await txt(card(page, 'vida').locator('.ic-habs .bh-r'))).toContain('Promedio 100% sin datos');
  });

  test('un hábito que ya existía el mes pasado pero no marcó nada ese mes SÍ cuenta 0% (real), con sus días sin hacer', async ({ cmPage: page }) => {
    await sembrar(page);
    await irA(page, 'vida');
    const EXISTIA = { id: 'he', name: 'Existía', emoji: '📆', days: { '2025-12-20': 'done', ...dias('2026-02', 'd,d,d') } };   // su primer registro es de diciembre
    await hoyEn(page, f2(14), [EXISTIA]);
    const t = tile(page, 'vida', 'Existía'), cur = Math.round(3 / 13 * 100);   // feb 1–13: 3 hechos de 13 (hoy sin marcar no cuenta)
    await expect(t.locator('.pc .cu')).toHaveText(String(cur));
    expect(await txt(t.locator('.dl .vs'))).toBe('mes pasado 0%');
    expect(await txt(t.locator('.dl .chip'))).toBe(`▲ +${cur} pts`);
    await expect(t.locator('.ghost i.x')).toHaveCount(14);               // enero 1–14: todos sin hacer, y son reales
    expect(await txt(card(page, 'vida').locator('.ic-habs .bh-r'))).toContain(`Promedio ${cur}% ▲ +${cur} pts`);
  });

  test('si el hábito empezó a mitad del mes pasado, solo cuentan los días desde su primer registro', async ({ cmPage: page }) => {
    await sembrar(page);
    await irA(page, 'vida');
    const MEDIO = { id: 'hmid', name: 'A mitad', emoji: '🌓', days: { ...Object.fromEntries(['10', '11', '13', '14'].map(d => ['2026-01-' + d, 'done'])), '2026-01-12': 'missed', ...dias('2026-02', 'd,d,d,d,d,d,d,d,d,d,d,d,d') } };
    await hoyEn(page, f2(14), [MEDIO]);
    const t = tile(page, 'vida', 'A mitad'), prev = Math.round(4 / 5 * 100);   // 10–14 ene: 4 de 5
    expect(await txt(t.locator('.dl .vs'))).toBe(`mes pasado ${prev}%`);
    expect(await txt(t.locator('.dl .chip'))).toBe(`▲ +${100 - prev} pts`);
    await expect(t.locator('.ghost i')).toHaveCount(14);
    await expect(t.locator('.ghost i.x')).toHaveCount(1);                 // solo el 12/1; del 1 al 9 no había hábito
    await expect(t.locator('.ghost i.d')).toHaveCount(4);
    await expect(t.locator('.ghost i.r')).toHaveCount(9);                 // del 1 al 9 de enero: antes de empezar = descanso (ALTA-1)
  });
});

test.describe('Análisis · Gasto del mes solo suma pesos (como finanzas.js)', () => {
  test('un gasto en USD no se suma como pesos, ni en el mes actual ni en los previos', async ({ cmPage: page }) => {
    await sembrar(page);
    const g = (id, date, amount, currency) => ({ id, type: 'expense', amount, currency, category: 'food', date });
    const TX = [g('a', '2026-12-02', 70000, 'ARS'), g('u', '2026-12-09', 1000, 'USD'), g('n', '2026-11-03', 60000, 'ARS'), g('nu', '2026-11-03', 500, 'USD'),
      g('o', '2026-10-09', 100000, 'ARS'), g('s', '2026-09-10', 140000, 'ARS'), g('au', '2026-08-04', 800, 'USD')];   // agosto: solo dólares → no es un mes previo con gasto en pesos
    await page.evaluate(t => { S.transactions = t; JARVIS_INTEL.renderCard('finanzas'); }, TX);
    await irA(page, 'finanzas');
    const prom = (60000 + 100000 + 140000) / 3, dif = Math.round((70000 - prom) / prom * 100);
    const t = tl(page, 'finanzas', 'gasto');
    expect(await estable(t.locator('.t-main b'))).toBe(pesos(70000));
    expect(await txt(t.locator('.chip'))).toBe(`▼ ${-dif}% abajo`);
    expect(await txt(t.locator('.t-sub'))).toBe(`Tu promedio a esta altura: ${pesos(prom)}`);
  });
});

test.describe('Análisis · la cuenta animada no parpadea al repintar', () => {
  // muestrea el número del % de «Madrugar» a cada cuadro tras repintar (el primer muestreo es síncrono: lo que se pinta al repintar)
  const repintarYMuestrear = (page, dias) => page.evaluate(async d => {
    const get = () => [...document.querySelectorAll('#intel-body-vida button.hb')].find(b => /Madrugar/.test(b.textContent)).querySelector('.pc .cu').textContent;
    if (d) S.habitTrackers.vida.find(h => h.id === 'hm').days = d;
    document.getElementById('intel-body-vida').removeAttribute('data-sig'); JARVIS_INTEL.renderCard('vida');
    const m = [get()]; const t0 = performance.now();
    while (performance.now() - t0 < 1500) { await new Promise(r => requestAnimationFrame(r)); m.push(get()); }
    return m;
  }, dias);

  test('repintar con el MISMO valor no anima: el número se queda en su valor final todos los cuadros', async ({ cmPage: page }) => {
    await sembrar(page);
    await irA(page, 'vida');
    await tile(page, 'vida', 'Madrugar').scrollIntoViewIfNeeded();   // la cuenta solo corre con la tarjeta a la vista
    await expect(tile(page, 'vida', 'Madrugar').locator('.pc .cu')).toHaveText('83', { timeout: 5000 });
    await page.waitForTimeout(1200);   // que termine la 1.ª cuenta
    const m = await repintarYMuestrear(page, null);
    expect(m.length).toBeGreaterThan(20);
    expect([...new Set(m)]).toEqual(['83']);
  });

  test('un valor que cambia cuenta desde el valor anterior hasta el nuevo, nunca desde 0 ni pasando por el final de golpe', async ({ cmPage: page }) => {
    await sembrar(page);
    await page.evaluate(d => { S.habitTrackers.vida.find(h => h.id === 'hm').days = d; JARVIS_INTEL.renderCard('vida'); }, dias('2026-12', 'x,x,x,x,x,x,x,x,x,d'));   // 1 de 10 = 10%
    await irA(page, 'vida');
    await tile(page, 'vida', 'Madrugar').scrollIntoViewIfNeeded();   // la cuenta solo corre con la tarjeta a la vista
    await expect(tile(page, 'vida', 'Madrugar').locator('.pc .cu')).toHaveText('10', { timeout: 5000 });
    await page.waitForTimeout(1200);
    const m = (await repintarYMuestrear(page, dias('2026-12', 'd,d,d,d,d,d,d,d,d,d'))).map(Number);   // 10 de 10 = 100%
    expect(m[0]).toBe(10);                                     // lo primero que se pinta es el valor anterior (ni el final ni 0)
    expect(Math.min(...m)).toBe(10);
    expect(m.every((v, i) => i === 0 || v >= m[i - 1])).toBe(true);   // sube sin retrocesos
    expect(m[m.length - 1]).toBe(100);                          // y termina en el valor correcto
  });
});

test.describe('Análisis · tocar un hábito: la tarjeta del calendario queda a la vista', () => {
  test('a 390 px, con el calendario fuera de pantalla, el clic lo trae al viewport y deja seleccionado el hábito tocado', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await sembrar(page);
    await irA(page, 'vida');
    await page.evaluate(() => { _habitActiveId.vida = 'hm'; _habitView.vida = 'year'; renderHabitsCard('vida'); });
    const rect = () => page.evaluate(() => { const r = document.getElementById('vida-habits-wrap').getBoundingClientRect(); return { top: r.top, bottom: r.bottom, vh: innerHeight }; });
    const t = tile(page, 'vida', 'Oración');
    await t.scrollIntoViewIfNeeded();
    const antes = await rect();
    expect(antes.top, 'el calendario arranca fuera de pantalla (debajo)').toBeGreaterThan(antes.vh);
    await t.click();
    await expect(page.locator('#vida-habits-wrap .habit-tab-btn.active')).toHaveAttribute('data-id', 'ho');
    await expect.poll(async () => { const r = await rect(); return r.top >= -2 && r.top < r.vh * 0.6 && r.bottom > 0; }, { timeout: 5000 }).toBe(true);
  });
});

test.describe('Análisis · «Próximo final» con plan de estudio', () => {
  test('el chip y la barra de segmentos salen de las horas del plan: al día, justo en el límite (0,5 h) y atrasado', async ({ cmPage: page }) => {
    const SES_B = [[D(3), 180, 1], [D(6), 150, 1], [D(9), 120, 1], [D(10), 60, 1], [D(1), 30, 0]];   // la última es de otra materia: no cuenta
    const EST = (180 + 150 + 120 + 60) / 60, SUG = 30;                                                  // 8,5 h estudiadas de 30 sugeridas
    const lit = Math.round(EST / SUG * 20);                                                             // 6 de 20 segmentos
    const casos = [
      { bloques: [[D(2), 120], [D(3), 120], [D(9), 60], [D(10), 60]], esp: (120 + 120 + 60) / 60 },       // lo de hoy no cuenta: debería llevar 5 h → vas 3,5 h adelantado
      { bloques: [[D(2), 180], [D(3), 180], [D(9), 180]], esp: 9 },                                       // 9 − 8,5 = 0,5 exacto: no es atraso
      { bloques: [[D(2), 180], [D(3), 180], [D(9), 180], [D(8), 5]], esp: 9 + 5 / 60 },                    // 0,583 h: pasa a atrasado
    ];
    for (const c of casos) {
      await sembrarHoy(page, { ses: SES_B, bloques: c.bloques });
      await irA(page, 'conocimiento');
      const f = tl(page, 'conocimiento', 'final');
      const atraso = c.esp - EST;
      expect(await txt(f.locator('.chip')), 'esp ' + c.esp).toBe(atraso > 0.5 ? `▼ ${fh(atraso)} h atrás` : '✓ Al día');
      expect(await txt(f.locator('.t-sub'))).toBe(`Vie 18/12 · ${fh(EST)} de ${SUG} h del plan`);
      await expect(f.locator('.segs i')).toHaveCount(20);
      await expect(f.locator('.segs i.on')).toHaveCount(lit - 1);
      await expect(f.locator('.segs i.hd')).toHaveCount(1);
      expect(parseFloat(await f.locator('.segs s').evaluate(e => e.style.left))).toBeCloseTo(c.esp / SUG * 100, 2);
      expect(await txt(f.locator('.segs-k'))).toContain(`deberías: ${fh(c.esp)} h`);
      expect(await txt(f.locator('.segs-k'))).toContain(`${SUG} h`);
    }
  });
});

// ════════════════════════════════════════════════════════════════════════════════════════════════════
// AN-FIX2 · el hábito empieza el día que se CREÓ (el id de uid() lleva la hora de alta), no el de su 1.er registro; el insight de gasto solo suma pesos.
// ════════════════════════════════════════════════════════════════════════════════════════════════════
// uid() de app.js = Date.now().toString(36) + 4 caracteres al azar → el id lleva su alta. Acá se arma igual, a las 10:00 locales del día dado.
const idAlta = (y, m, d) => new Date(y, m - 1, d, 10, 0).getTime().toString(36) + 'k3x9';
const marcas = (mes, desde, hasta, v = 'done') => Object.fromEntries(Array.from({ length: hasta - desde + 1 }, (_, i) => [`${mes}-${String(desde + i).padStart(2, '0')}`, v]));

test.describe('Análisis · el hábito cuenta desde su alta, no desde su primer registro', () => {
  test('creado el 1/2 y marcado recién desde el 8: % sobre los días 1 a 14 (7 de 14 = 50%), no 100%', async ({ cmPage: page }) => {
    await sembrar(page);
    await irA(page, 'vida');
    const ALTA = { id: idAlta(2026, 2, 1), name: 'Alta el 1', emoji: '🗓️', days: marcas('2026-02', 8, 14) };
    await hoyEn(page, f2(14), [ALTA]);
    const t = tile(page, 'vida', 'Alta el 1');
    await expect(t.locator('.pc .cu')).toHaveText('50');
    expect(await txt(t.locator('.hb-x'))).toBe('7× · antes —');
    await expect(t.locator('.strip i.x')).toHaveCount(7);        // 1–7 feb: ya existía y no lo hizo → sin hacer (real)
    await expect(t.locator('.strip i.r')).toHaveCount(0);        // ningún día «antes de empezar» (descanso, ALTA-1)
    expect(await txt(t.locator('.dl .chip'))).toBe('sin datos'); // enero: el hábito todavía no existía
    expect(await txt(t.locator('.dl .vs'))).toBe('mes pasado —');
    await expect(t.locator('.ghost i.r')).toHaveCount(14);
  });

  test('si hay un registro ANTERIOR al alta, manda el más temprano (los datos dicen otra cosa)', async ({ cmPage: page }) => {
    await sembrar(page);
    await irA(page, 'vida');
    const dias14 = { ...marcas('2026-02', 5, 5), ...marcas('2026-02', 8, 14) };   // alta el 10/2, pero hay un registro el 5/2
    const H = { id: idAlta(2026, 2, 10), name: 'Registro previo', emoji: '⏪', days: dias14 };
    await hoyEn(page, f2(14), [H]);
    const t = tile(page, 'vida', 'Registro previo');
    await expect(t.locator('.pc .cu')).toHaveText(String(Math.round(8 / 10 * 100)));   // días 5 a 14 (10 días), 8 hechos
    await expect(t.locator('.strip i.r')).toHaveCount(4);                                 // 1–4 feb: antes de empezar = descanso (ALTA-1)
  });

  test('ids fijos de la app (habit-estudio…) o sin hora legible caen al primer registro, como antes', async ({ cmPage: page }) => {
    await sembrar(page);
    await irA(page, 'vida');
    const dias7 = marcas('2026-02', 8, 14);
    const FIJO = { id: 'habit-estudio', name: 'Id fijo', emoji: '📅', days: dias7 };
    const RARO = { id: 'zzzzzzzzzzzz', name: 'Id ilegible', emoji: '❔', days: dias7 };   // 12 caracteres pero una fecha imposible (año ~ 5000)
    await hoyEn(page, f2(14), [FIJO, RARO]);
    for (const n of ['Id fijo', 'Id ilegible']) {
      const t = tile(page, 'vida', n);
      await expect(t.locator('.pc .cu'), n).toHaveText('100');
      await expect(t.locator('.strip i.r'), n).toHaveCount(7);
    }
  });
});

test.describe('Análisis · el insight de gasto de Finanzas solo suma pesos', () => {
  test('un gasto en USD no entra ni en el mes actual ni en los previos (texto y cifras)', async ({ cmPage: page }) => {
    await sembrar(page);
    const g = (id, date, amount, currency) => ({ id, type: 'expense', amount, currency, category: 'food', date });
    const TX = [g('a', '2026-12-02', 120000, 'ARS'), g('u', '2026-12-05', 5000, 'USD'),
      g('n', '2026-11-03', 60000, 'ARS'), g('nu', '2026-11-04', 1000, 'USD'), g('o', '2026-10-09', 60000, 'ARS'), g('s', '2026-09-10', 60000, 'ARS')];
    await page.evaluate(t => { S.transactions = t; }, TX);
    const r = await page.evaluate(() => JARVIS_INTEL.insights('finanzas').map(x => x.html.replace(/<[^>]+>/g, '')));
    const linea = r.find(x => /Gasto del mes/.test(x));
    expect(linea, JSON.stringify(r)).toBeTruthy();
    expect(linea).toMatch(/Gasto del mes 100% sobre tu promedio/);                 // 120.000 contra 60.000 (con el USD sería 125.000 contra 60.333 → 107%)
    expect(linea.replace(/\D/g, '')).toBe('100' + '120000' + '60000');
  });
});

// Capturas (solo si INTEL_SHOTS está definida): 5 secciones × 1280/390 + dos a mitad de animación.
test.describe('Análisis · capturas', () => {
  test.skip(!SHOTS, 'solo con INTEL_SHOTS');
  for (const w of [1280, 390]) {
    test('capturas a ' + w, async ({ cmPage: page }) => {
      test.setTimeout(120000);
      await page.setViewportSize({ width: w, height: w === 390 ? 844 : 900 });
      await sembrarHoy(page);
      for (const sec of ['vida', 'finanzas', 'salud', 'conocimiento', 'ia']) {
        await irA(page, sec);
        await page.waitForTimeout(2800);
        await card(page, sec).screenshot({ path: path.join(SHOTS, `app2-${sec}-${w}.png`) });
      }
      for (const sec of ['vida', 'conocimiento']) {
        await irA(page, sec);
        await page.evaluate(s => { document.getElementById('intel-body-' + s).removeAttribute('data-sig'); JARVIS_INTEL.renderCard(s); }, sec);
        await page.waitForTimeout(420);
        await card(page, sec).screenshot({ path: path.join(SHOTS, `anim2-${sec}-${w}.png`) });
      }
    });
    test('capturas AN-FIX: hábito nuevo + veterano + uno que ya existía, a ' + w, async ({ cmPage: page }) => {
      await page.setViewportSize({ width: w, height: w === 390 ? 844 : 900 });
      await sembrar(page);
      await irA(page, 'vida');
      const nuevo = { id: 'hn', name: 'Hábito nuevo', emoji: '🆕', days: Object.fromEntries(Array.from({ length: 7 }, (_, i) => [f2(8 + i), 'done'])) };
      const vet = { id: 'hv', name: 'Veterano', emoji: '🏅', days: { ...dias('2026-01', 'd,d,x,x,d,p,r,x,d,d,x,d,x,d'), ...dias('2026-02', 'd,d,d,x,d,d,d,d,x,d,d,d,d') } };
      const exi = { id: 'he', name: 'Existía', emoji: '📆', days: { '2025-12-20': 'done', ...dias('2026-02', 'd,d,d') } };
      await hoyEn(page, f2(14), [nuevo, vet, exi]);
      await page.waitForTimeout(2800);
      await card(page, 'vida').locator('.ic-habs').screenshot({ path: path.join(SHOTS, `fix-nuevo-${w}.png`) });
    });
  }
});
