// Fallas menores de sincronización entre dos equipos. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');

const HOY = '2026-12-03', MAN = '2026-12-04';

test.beforeEach(async ({ cmPage: page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium-desktop', 'una sola vez alcanza');
  await page.clock.setFixedTime(new Date(2026, 11, 3, 23, 41));
  await page.evaluate(() => {
    const clon = (o) => JSON.parse(JSON.stringify(o));
    const toasts = [];
    window.saveState = () => {}; window.confirm = () => true; window.showToast = (m) => toasts.push(String(m));
    window.T = {
      toasts, clon,
      // Dos equipos que parten de lo mismo y combinan sin haberse visto.
      dos(a, b) {
        const base = clon(S), equipo = (f) => { S = clon(base); f(); return clon(S); };
        const x = equipo(a), y = equipo(b);
        return { base, x, y, xy: clon(_mergeStates(clon(base), clon(x), clon(y))), yx: clon(_mergeStates(clon(base), clon(y), clon(x))) };
      },
      // Llega lo del otro equipo con la ventana abierta acá.
      remoto(cambio) { const base = clon(S), otro = clon(S); (0, eval)('(' + cambio + ')')(otro); S = clon(_mergeStates(base, clon(S), otro)); },
    };
  });
});
test.afterEach(async ({ consoleErrors }) => { expect(consoleErrors).toEqual([]); });

// ── T34: cierre del día hecho en los dos equipos ──
// Lo mismo que hace Foco.guardarDia: DEBO → metas de mañana + registro del día.
const PREPARAR_CIERRE = () => {
  S.goals = {}; S.foco = { dias: {}, pantalla: {}, chequeos: [], config: { horas: [] } };
  window.cierre = (textos, hora = '', previos = []) => {
    const debo = foSincronizarDebo(S, '2026-12-04', textos.map((t) => (typeof t === 'string' ? { texto: t, hora, goalId: '' } : t)), previos, uid);
    foGuardarDia(S.foco, '2026-12-03', 4, 4, '', { debo });
    return debo;
  };
};

test('T34: la misma DEBO cerrada en los dos equipos queda una sola vez', async ({ cmPage: page }) => {
  await page.evaluate(PREPARAR_CIERRE);
  const r = await page.evaluate(() => {
    const m = T.dos(() => cierre(['Entregar informe', 'Gym'], '08:30'), () => cierre(['Entregar informe', 'gym']));
    const ver = (s) => ({ metas: s.goals['2026-12-04'].map((g) => g.text.toLowerCase()).sort(), ids: new Set(s.goals['2026-12-04'].map((g) => g.id)).size });
    S = T.clon(m.xy);
    return { xy: ver(m.xy), yx: ver(m.yx), otraVez: ver(_mergeStates(T.clon(m.base), T.clon(m.xy), T.clon(m.y))), ventana: _foCampos('2026-12-03').debo.map((x) => x.texto.toLowerCase()).sort() };
  });
  const una = { metas: ['entregar informe', 'gym'], ids: 2 };
  expect(r.xy).toEqual(una);
  expect(r.yx).toEqual(una);
  expect(r.otraVez).toEqual(una);
  expect(r.ventana, 'la ventana del cierre tampoco repite renglones').toEqual(['', 'entregar informe', 'gym']);
});

test('T34: registros viejos con id al azar se reconocen y una meta renombrada no comparte id con otra', async ({ cmPage: page }) => {
  await page.evaluate(PREPARAR_CIERRE);
  const r = await page.evaluate(() => {
    S.goals['2026-12-04'] = [{ id: 'abc123', text: 'Entregar informe', done: false, priority: 'high', q: 'ui', time: null, debo: true }];
    const m = T.dos(() => cierre(['Entregar informe']), () => cierre(['entregar informe']));
    const viejos = m.xy.goals['2026-12-04'].map((g) => g.id);
    // Se cierra con «Gym», se corrige a «Correr» (misma meta) y después se vuelve a anotar «Gym».
    S.goals = {};
    const [a] = cierre(['Gym']);
    const [b] = cierre([{ texto: 'Correr', hora: '', goalId: a.goalId }], '', [a]);
    cierre([{ texto: 'Correr', hora: '', goalId: b.goalId }, 'Gym'], '', [b]);
    const metas = S.goals['2026-12-04'];
    // Movida a otro día y anotada de nuevo: tampoco repite el id.
    S.goals['2026-12-05'] = metas.splice(0);
    cierre(['Gym']);
    const todas = Object.values(S.goals).flat();
    return { viejos, textos: metas.length ? S.goals['2026-12-05'].map((g) => g.text).sort() : [], ids: new Set(todas.map((g) => g.id)).size, total: todas.length };
  });
  expect(r.viejos).toEqual(['abc123']);
  expect(r.textos).toEqual(['Correr', 'Gym']);
  expect(r.ids).toBe(r.total);
});

// ── T35: «Editar alimento» abierto mientras llega un cambio del otro equipo ──
const PREPARAR_ALIMENTO = async (page) => {
  await page.evaluate(() => {
    S.comidas = { alimentos: [{ id: 'a1', nombre: 'Avena', unidad: 'g', sana: true, comidas: ['desayuno'] }], registro: {} };
    comAbrirAlimento('a1');
  });
  await expect(page.locator('#modal-comida-alimento')).toHaveClass(/open/);
};
const alimentos = (page) => page.evaluate(() => T.clon(S.comidas.alimentos));

test('T35: guardar escribe solo lo cambiado en la ventana', async ({ cmPage: page }) => {
  await PREPARAR_ALIMENTO(page);
  await page.locator('#comAlimComidas .com-chip[data-v="cena"]').click();
  await page.evaluate(() => T.remoto((s) => Object.assign(s.comidas.alimentos[0], { nombre: 'Avena integral', unidad: 'u', sana: false, comidas: ['desayuno', 'merienda'] })));
  await page.evaluate(() => comGuardarAlimento());
  const [a] = await alimentos(page);
  expect({ ...a, comidas: [...a.comidas].sort() }).toEqual({ id: 'a1', nombre: 'Avena integral', unidad: 'u', sana: false, comidas: ['cena', 'desayuno', 'merienda'] });
  await expect(page.locator('#modal-comida-alimento')).not.toHaveClass(/open/);
});

test('T35: si se borró en el otro equipo, avisa y la ventana queda abierta', async ({ cmPage: page }) => {
  await PREPARAR_ALIMENTO(page);
  await page.locator('#comAlimNombre').fill('Avena fina');
  await page.evaluate(() => T.remoto((s) => { s.comidas.alimentos = []; }));
  await page.evaluate(() => comGuardarAlimento());
  expect(await alimentos(page)).toEqual([]);
  expect(await page.evaluate(() => T.toasts)).toContain('Este alimento se borró en el otro equipo');
  await expect(page.locator('#modal-comida-alimento')).toHaveClass(/open/);
  await expect(page.locator('#comAlimNombre')).toHaveValue('Avena fina');
});

// ── T38: peso cargado por voz en los dos equipos el mismo día ──
test('T38: el peso dictado en los dos equipos deja un solo registro del día', async ({ cmPage: page }) => {
  const r = await page.evaluate(() => {
    const dia = (s) => s.bodyWeight.filter((e) => e.date === getActiveDate()).map((e) => [e.id, e.value]);
    const decir = (v) => () => JARVIS_BRAIN.execute('log_bodyweight', { value: v });
    S.bodyWeight = [];
    const hoy = getActiveDate();   // _today() de JARVIS
    const nuevo = T.dos(decir(80), decir(81));
    S.bodyWeight = [{ id: 'viejo1', date: hoy, value: 79, unit: 'kg' }];
    const viejo = T.dos(decir(80), decir(81));
    return { nuevo: [dia(nuevo.xy), dia(nuevo.yx)].map((l) => l.length), viejo: [dia(viejo.xy), dia(viejo.yx)].map((l) => l.map((e) => e[0])) };
  });
  expect(r.nuevo).toEqual([1, 1]);
  expect(r.viejo, 'el registro viejo con id al azar sigue siendo el del día').toEqual([['viejo1'], ['viejo1']]);
});

