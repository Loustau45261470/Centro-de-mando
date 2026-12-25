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


// ── T34b: corregir el renglón en el cierre no puede dejar la meta con el id del texto viejo ──
// Cierra con la primera DEBO y después corrige ese renglón (como la ventana: conserva el goalId y manda el cierre anterior).
const PREPARAR_CORRECCION = () => {
  window.corregir = (antes, ...textos) => textos.reduce((prev, t) => cierre([{ texto: t, hora: '', goalId: prev[0].goalId }], '', prev), antes);
  window.textosDe = (s) => (s.goals['2026-12-04'] || []).map((g) => g.text + (g.done ? ' (hecha)' : '')).sort();
};
const CASOS = [
  ['uno corrige, el otro cierra con el original', 'Pagar alquiler', ['Llamar al contador'], [], ['Llamar al contador', 'Pagar alquiler'], ['Llamar al contador']],
  ['los dos corrigen distinto', 'Gym', ['Correr'], ['Nadar'], ['Correr', 'Nadar'], ['Correr', 'Nadar']],
];
for (const [nombre, original, deA, deB, sinBase, conBase] of CASOS) {
  test(`T34b: ${nombre}`, async ({ cmPage: page }) => {
    await page.evaluate(PREPARAR_CIERRE); await page.evaluate(PREPARAR_CORRECCION);
    const r = await page.evaluate(({ original, deA, deB }) => {
      const ver = (m) => ({ xy: textosDe(m.xy), yx: textosDe(m.yx), otraVez: textosDe(_mergeStates(T.clon(m.base), T.clon(m.xy), T.clon(m.y))) });
      // Sin sincronizar: cada uno cierra por primera vez.
      const sin = ver(T.dos(() => corregir(cierre([original]), ...deA), () => corregir(cierre([original]), ...deB)));
      // La DEBO original ya estaba en los dos.
      S.goals = {}; const ya = cierre([original]);
      const con = ver(T.dos(() => corregir(ya, ...deA), () => corregir(ya, original, ...deB)));
      return { sin, con };
    }, { original, deA, deB });
    expect(r.sin).toEqual({ xy: sinBase, yx: sinBase, otraVez: sinBase });
    expect(r.con).toEqual({ xy: conBase, yx: conBase, otraVez: conBase });
  });
}

test('T34b: uno le cambia el texto y el otro la completa sin verlo: no se pierde nada', async ({ cmPage: page }) => {
  await page.evaluate(PREPARAR_CIERRE); await page.evaluate(PREPARAR_CORRECCION);
  const r = await page.evaluate(() => {
    const ya = cierre(['Pagar alquiler']);
    const m = T.dos(() => corregir(ya, 'Llamar al contador'), () => { S.goals['2026-12-04'][0].done = true; });
    return { xy: textosDe(m.xy), yx: textosDe(m.yx), otraVez: textosDe(_mergeStates(T.clon(m.base), T.clon(m.xy), T.clon(m.y))) };
  });
  const quedan = ['Llamar al contador', 'Pagar alquiler (hecha)'];
  expect(r).toEqual({ xy: quedan, yx: quedan, otraVez: quedan });
});

test('T34b: la meta renombrada conserva lugar y datos, la vieja es una baja real y las mayúsculas no la duplican', async ({ cmPage: page }) => {
  await page.evaluate(PREPARAR_CIERRE); await page.evaluate(PREPARAR_CORRECCION);
  const r = await page.evaluate(() => {
    S.goals['2026-12-04'] = [{ id: 'x1', text: 'Antes', done: false }];
    const a = cierre(['Gym']);
    S.goals['2026-12-04'].push({ id: 'x2', text: 'Después', done: false });
    Object.assign(S.goals['2026-12-04'][1], { done: true, priority: 'low', q: 'nn', nota: 'algo' });
    const igual = corregir(a, '  GYM ');
    const mismoId = igual[0].goalId === a[0].goalId;
    const nube = T.clon(S); _bajasRetomar();
    const b = corregir(igual, 'Correr'); _bajasAnotar();
    const metas = S.goals['2026-12-04'], g = metas[1];
    return { mismoId, orden: metas.map((m) => m.text), meta: [g.done, g.priority, g.q, g.nota, g.debo], idNuevo: g.id !== a[0].goalId && b[0].goalId === g.id,
      red: _redDeBajas(nube, S, 'prueba'), registro: S.foco.dias['2026-12-03'].debo.map((x) => x.goalId === g.id),
      vuelta: corregir(b, 'Gym')[0].goalId === a[0].goalId };
  });
  expect(r).toEqual({ mismoId: true, orden: ['Antes', 'Correr', 'Después'], meta: [true, 'low', 'nn', 'algo', true], idNuevo: true, red: null, registro: [true], vuelta: true });
});

test('T34b: desde la ventana del cierre, corregir un renglón cambia el id y el registro apunta a la meta nueva', async ({ cmPage: page }) => {
  await page.evaluate(PREPARAR_CIERRE);
  const cerrar = async (texto) => {
    await page.evaluate(() => Foco.abrirCierre());
    await expect(page.locator('#ov-foco-cierre.show #fo-cierre-host')).toBeVisible();
    await page.locator('#ov-foco-cierre .cd-st[data-n="3"]').click();
    await page.locator('.cd-dt[data-i="0"]').fill(texto);
    await page.locator('#ov-foco-cierre .cd-st[data-n="4"]').click();
    for (const f of ['atencion', 'energia']) await page.locator(`#ov-foco-cierre .cd-n[data-f="${f}"][data-n="3"]`).click();
    await page.locator('#ov-foco-cierre .cd-go.p').click();
    await page.evaluate(() => CMOverlay.close('ov-foco-cierre'));
    await expect(page.locator('#ov-foco-cierre.show')).toHaveCount(0);
    return page.evaluate(() => ({ metas: S.goals['2026-12-04'].map((g) => [g.text, g.id]), registro: S.foco.dias['2026-12-03'].debo.map((x) => x.goalId) }));
  };
  const a = await cerrar('Pagar alquiler');
  await page.evaluate(() => { _foDraft = null; });
  const b = await cerrar('Llamar al contador');
  expect(b.metas.map((m) => m[0])).toEqual(['Llamar al contador']);
  expect(b.metas[0][1]).not.toBe(a.metas[0][1]);
  expect(b.registro).toEqual([b.metas[0][1]]);
});

test('T34b: dos renglones con la misma meta y distinto texto se ven los dos y ninguno se pisa', async ({ cmPage: page }) => {
  await page.evaluate(PREPARAR_CIERRE);
  const r = await page.evaluate(() => {
    // Meta vieja (id al azar) que cada equipo cambió distinto: el registro combinado trae las dos versiones con el mismo goalId.
    S.goals['2026-12-04'] = [{ id: 'abc123', text: 'Correr', done: false, debo: true }];
    foGuardarDia(S.foco, '2026-12-03', 4, 4, '', { debo: [{ texto: 'Correr', hora: '', goalId: 'abc123' }, { texto: 'Nadar', hora: '', goalId: 'abc123' }] });
    const ventana = _foCampos('2026-12-03').debo;
    cierre(ventana.filter((x) => x.texto), '', ventana);
    return { ventana: ventana.map((x) => x.texto), metas: S.goals['2026-12-04'].map((g) => g.text), distintas: new Set(S.foco.dias['2026-12-03'].debo.map((x) => x.goalId)).size };
  });
  expect(r).toEqual({ ventana: ['Correr', 'Nadar', ''], metas: ['Correr', 'Nadar'], distintas: 2 });
});

// ── T38b: peso en unidades distintas ──
test('T38b: con el peso de hoy ya cargado en kg, dictar en libras no mezcla el número de uno con la unidad del otro', async ({ cmPage: page }) => {
  const r = await page.evaluate(() => {
    const dia = (s) => s.bodyWeight.filter((e) => e.date === getActiveDate()).map((e) => [e.value, e.unit]);
    const decir = (value, unit) => () => JARVIS_BRAIN.execute('log_bodyweight', { value, unit });
    S.bodyWeight = [{ id: 'viejo1', date: getActiveDate(), value: 80, unit: 'kg' }];
    const m = T.dos(decir(176, 'lb'), decir(81, 'kg'));
    const dicho = JARVIS_BRAIN.auditLog().some((e) => e.desc === 'Registró peso: 176lb');
    S.bodyWeight = [{ id: 'viejo2', date: getActiveDate(), value: 176, unit: 'lb' }];
    const n = T.dos(decir(81, 'kg'), decir(180, 'lb'));
    return { x: dia(m.x), xy: dia(m.xy), yx: dia(m.yx), dicho, lx: dia(n.x), lxy: dia(n.xy), lyx: dia(n.yx) };
  });
  expect(r).toEqual({ x: [[79.8, 'kg']], xy: [[81, 'kg']], yx: [[79.8, 'kg']], dicho: true, lx: [[178.6, 'lb']], lxy: [[180, 'lb']], lyx: [[178.6, 'lb']] });
});
